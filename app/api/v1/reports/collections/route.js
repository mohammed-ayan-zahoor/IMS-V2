import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import Fee from "@/models/Fee";
import mongoose from "mongoose";
import User from "@/models/User";
import "@/models/User";
import "@/models/Batch";

export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || !['admin', 'super_admin'].includes(session.user.role)) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        await connectDB();

        // Get pagination & search params from query string
        const { searchParams } = new URL(req.url);
        const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
        const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '100')));
        const skip = (page - 1) * limit;
        const search = (searchParams.get('search') || '').trim();

        const instituteId = session.user.institute?.id;
        if (!instituteId && session.user.role !== 'super_admin') {
            return NextResponse.json({ error: "Institute context missing" }, { status: 400 });
        }

        const instituteObjId = instituteId ? new mongoose.Types.ObjectId(instituteId) : null;

        // Create query with proper ObjectId casting for aggregation if instituteId exists
        const matchQuery = {
            deletedAt: null,
            ...(instituteObjId ? { institute: instituteObjId } : {})
        };

        let postUnwindSearchMatch = null;
        if (search.length >= 2) {
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const matchedUsers = await User.find({
                ...(instituteObjId ? { institute: instituteObjId } : {}),
                deletedAt: null,
                role: 'student',
                $or: [
                    { enrollmentNumber: { $regex: escaped, $options: 'i' } },
                    { 'profile.firstName': { $regex: escaped, $options: 'i' } },
                    { 'profile.lastName': { $regex: escaped, $options: 'i' } }
                ]
            }).select('_id').limit(50).lean();
            const matchedIds = matchedUsers.map(u => u._id);

            const searchOr = [
                { 'installments.receiptNumber': { $regex: escaped, $options: 'i' } },
                { 'installments.transactionId': { $regex: escaped, $options: 'i' } },
                ...(matchedIds.length > 0 ? [{ student: { $in: matchedIds } }] : [])
            ];
            // Filter Fee docs BEFORE $unwind using indexed fields
            matchQuery.$or = searchOr;
            postUnwindSearchMatch = { $or: searchOr };
        }

        // Aggregation pipeline: filter Fee docs -> unwind -> match paid -> facet
        const pipeline = [
            { $match: matchQuery },
            { $unwind: "$installments" },
            { $match: { "installments.status": "paid", ...(postUnwindSearchMatch || {}) } },
            {
                $facet: {
                    results: [
                        { $sort: { "installments.paidDate": -1 } },
                        { $skip: skip },
                        { $limit: limit }
                    ],
                    total: [
                        { $count: "total" }
                    ]
                }
            }
        ];

        const [aggregatedData] = await Fee.aggregate(pipeline);
        const results = aggregatedData.results || [];
        const total = aggregatedData.total[0]?.total || 0;

        // Populate student and batch on the flattened results
        const populatedResults = await Fee.populate(results, [
            { path: 'student', select: 'fullName email enrollmentNumber profile' },
            { path: 'batch', select: 'name' }
        ]);

        const collections = populatedResults.map(item => ({
            _id: item.installments._id,
            feeId: item._id,
            student: item.student,
            batch: item.batch,
            amount: item.installments.amount,
            paidDate: item.installments.paidDate,
            method: item.installments.paymentMethod,
            receiptNumber: item.installments.receiptNumber || null,
            transactionId: item.installments.transactionId || null,
            collectedBy: item.installments.collectedBy || "System/Unknown",
            notes: item.installments.notes
        }));

        return NextResponse.json({
            collections,
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error("Collections report error:", error);
        return NextResponse.json({ error: "Failed to fetch collections" }, { status: 500 });
    }
}
