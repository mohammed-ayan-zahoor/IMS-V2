import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { SCHOOL_PARENT_LOGIN_INSTITUTE_CODES } from '@/lib/schoolParentLogin';
import Institute from '@/models/Institute';
import User from '@/models/User';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    try {
        const body = await request.json();
        const username = body?.username?.trim().toUpperCase();
        if (!username || !/^\d{10}[A-Z]$/.test(username)) {
            return NextResponse.json({ institutes: [] });
        }

        await connectDB();
        const institutes = await Institute.find({
            code: { $in: SCHOOL_PARENT_LOGIN_INSTITUTE_CODES },
            isActive: true,
            status: 'active',
            'settings.parentMobileLoginEnabled': true
        }).select('_id name code branding.logo').lean();

        if (!institutes.length) return NextResponse.json({ institutes: [] });

        const matches = await User.find({
            schoolLoginInstitute: { $in: institutes.map((institute) => institute._id) },
            schoolLoginUsername: username,
            role: 'student',
            deletedAt: null
        }).select('schoolLoginInstitute').limit(4).lean();
        const matchingInstituteIds = new Set(matches.map((user) => String(user.schoolLoginInstitute)));
        const result = institutes
            .filter((institute) => matchingInstituteIds.has(String(institute._id)))
            .map((institute) => ({
                name: institute.name,
                code: institute.code,
                logo: institute.branding?.logo || null
            }));

        return NextResponse.json({ institutes: result });
    } catch (error) {
        console.error('Parent login institute lookup error:', error);
        return NextResponse.json({ institutes: [] }, { status: 200 });
    }
}
