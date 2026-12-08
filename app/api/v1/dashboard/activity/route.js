import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import AuditLog from "@/models/AuditLog";
import User from "@/models/User";
import { getInstituteScope } from "@/middleware/instituteScope";

export async function GET(req) {
    try {
        await connectDB();
        const scope = await getInstituteScope(req);

        if (!scope) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const isAdminOrSuperAdmin = scope.isSuperAdmin || ['admin', 'super_admin'].includes(scope.user?.role);
        if (!isAdminOrSuperAdmin) {
            return NextResponse.json({ activityFeed: [] });
        }

        const { searchParams } = new URL(req.url);
        const targetInstParam = searchParams.get("instituteId");

        const isGlobalView = scope.isSuperAdmin && (targetInstParam === "all" || !targetInstParam);

        const query = isGlobalView ? {} : { institute: scope.instituteId };

        const logs = await AuditLog.find(query)
            .sort({ createdAt: -1 })
            .limit(40)
            .populate('actor', 'profile.firstName profile.lastName')
            .lean();

        const extractDetail = (details) => {
            if (!details || typeof details !== 'object') return '';
            const parts = [];
            if (details.amount != null && !Number.isNaN(Number(details.amount))) {
                parts.push(`₹${Number(details.amount).toLocaleString('en-IN')}`);
            }
            const name = details.studentName || details.name || details.courseName || details.batchName || details.title;
            if (name) parts.push(String(name));
            if (details.month) parts.push(String(details.month));
            return parts.join(' · ');
        };

        // Collapse consecutive identical (actor + action + detail) into single grouped events
        const events = [];
        for (const log of logs) {
            const actor = log.actor?.profile?.firstName || 'Staff';
            const type = log.action || 'system_activity';
            const detail = extractDetail(log.details);
            const prev = events[events.length - 1];

            if (prev && prev.type === type && prev.actor === actor && prev.detail === detail) {
                prev.count += 1;
            } else {
                events.push({
                    id: log._id.toString(),
                    type,
                    detail,
                    actor,
                    count: 1,
                    at: log.createdAt
                });
            }
        }

        return NextResponse.json({ activityFeed: logs, events });

    } catch (error) {
        console.error("Dashboard Activity Error:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
