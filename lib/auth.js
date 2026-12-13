import CredentialsProvider from "next-auth/providers/credentials";

import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import Institute from "@/models/Institute";
import Membership from "@/models/Membership";
import bcrypt from "bcryptjs";
import AuditLog from "@/models/AuditLog";
import { isSchoolParentLoginEnabled, SCHOOL_PARENT_LOGIN_INSTITUTE_CODES } from "@/lib/schoolParentLogin";

export const authOptions = {
    providers: [
        CredentialsProvider({
            name: "Credentials",
            credentials: {
                email: { label: "Email or username", type: "text" },
                password: { label: "Password", type: "password" },
                instituteCode: { label: "Institute Code", type: "text" }
            },
            async authorize(credentials) {
                if (process.env.NODE_ENV === 'development') {
                    console.log("=> Auth: Start authorize", { hasCode: !!credentials?.instituteCode });
                }

                const loginIdentifier = credentials?.email?.trim() || '';
                const email = loginIdentifier.toLowerCase();
                const password = credentials?.password || '';
                const isSchoolParentUsername = /^\d{10}[A-Z]$/i.test(loginIdentifier);

                if (!loginIdentifier || !password) {
                    return null;
                }

                try {
                    await connectDB();

                    // School-specific phone+child-letter login is enabled per institute by the guarded migration.
                    let user = null;
                    let loginInstitute = null;
                    if (SCHOOL_PARENT_LOGIN_INSTITUTE_CODES.includes(credentials.instituteCode?.toUpperCase())) {
                        loginInstitute = await Institute.findOne({ code: credentials.instituteCode.toUpperCase(), isActive: true, status: 'active' })
                            .select('_id code settings.parentMobileLoginEnabled');
                    }
                    if (isSchoolParentLoginEnabled(loginInstitute)) {
                        user = await User.findOne({
                            schoolLoginInstitute: loginInstitute._id,
                            schoolLoginUsername: loginIdentifier.toUpperCase(),
                            role: 'student',
                            deletedAt: null
                        }).select('+passwordHash');
                    }
                    // Parents may not know their institute code. Resolve a phone+
                    // child-letter username only across the three enabled schools.
                    if (!user && !credentials.instituteCode && isSchoolParentUsername) {
                        const enabledInstitutes = await Institute.find({
                            code: { $in: SCHOOL_PARENT_LOGIN_INSTITUTE_CODES },
                            isActive: true,
                            status: 'active',
                            'settings.parentMobileLoginEnabled': true
                        }).select('_id code').lean();
                        if (enabledInstitutes.length) {
                            const candidates = await User.find({
                                schoolLoginInstitute: { $in: enabledInstitutes.map((institute) => institute._id) },
                                schoolLoginUsername: loginIdentifier.toUpperCase(),
                                role: 'student',
                                deletedAt: null
                            }).select('+passwordHash').limit(2);
                            // Ambiguous usernames fail closed instead of selecting
                            // an account at the wrong institute.
                            if (candidates.length === 1) {
                                user = candidates[0];
                                loginInstitute = enabledInstitutes.find((institute) =>
                                    String(institute._id) === String(user.schoolLoginInstitute)
                                ) || null;
                            }
                        }
                    }
                    // Preserve the existing email login path for every other institute and existing school accounts.
                    if (!user) {
                        user = await User.findOne({ email, deletedAt: null }).select('+passwordHash');
                    }

                    if (!user) {
                        const disabledUser = await User.findOne({ email: email }).select("deletedAt");
                        if (disabledUser?.deletedAt) {
                            throw new Error("Your account has been disabled");
                        }
                    }

                    if (user && user.allowLogin === false) {
                        throw new Error("This profile is for payroll records only and does not have login access.");
                    }

                    // 2. Prevent Timing Attack: Always compare password
                    const dummyHash = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
                    const targetHash = user?.passwordHash || dummyHash;
                    const isValid = await bcrypt.compare(password, targetHash);

                    if (!user || !isValid) {
                        return null;
                    }

                    // 3. Find All Memberships for this user
                    // Populate institute details for the session
                    const memberships = await Membership.find({
                        user: user._id,
                        isActive: true
                    }).populate({
                        path: 'institute',
                        select: 'name code branding status isActive subscription type settings.features settings.structure settings.studentPaywall contactPhone supportPhone settings.supportPhone'
                    });

                    let activeMembership = null;

                    const requestedInstituteCode = credentials.instituteCode?.toUpperCase() || loginInstitute?.code;
                    if (requestedInstituteCode) {
                        const targetCode = requestedInstituteCode;
                        activeMembership = memberships.find(m => m.institute && m.institute.code === targetCode);

                        // If specifically requested a code but have no membership, fail
                        if (!activeMembership && user.role !== 'super_admin') return null;
                    }

                    // If NO specific code or requested code not in memberships (fallback for super admin)
                    if (!activeMembership) {
                        if (user.role === 'super_admin') {
                            // Super Admin can land without a specific institute or on any active one
                            const activeInst = memberships[0]?.institute || await Institute.findOne({ status: 'active', isActive: true });
                            activeMembership = { institute: activeInst, role: 'super_admin' };
                        } else {
                            // Regular User: Land on first membership or fail
                            activeMembership = memberships[0];
                        }
                    }

                    if (!activeMembership && user.role !== 'super_admin') {
                        return null; // No accessible institutes
                    }

                    const activeInstitute = activeMembership?.institute;

                    // 4. Validate active institute status
                    if (activeInstitute) {
                        if (activeInstitute.status !== 'active' || !activeInstitute.isActive) return null;
                        // check subscription expired check if using the model method or checking manually
                        // activeInstitute is a mongoose object from populate
                        if (activeInstitute.subscription?.endDate && new Date() > activeInstitute.subscription.endDate) return null;
                    }

                    // 3. Validate Context (Removed redundant tenant mismatch check, handled by membership search)

                    // 5. Audit Log (Successful Auth - only recorded for admin & super_admin roles)
                    const effectiveRole = activeMembership?.role || user.role;
                    const isAdminOrSuperAdmin = ['admin', 'super_admin'].includes(user.role) || ['admin', 'super_admin'].includes(activeMembership?.role);

                    if (isAdminOrSuperAdmin) {
                        try {
                            await AuditLog.create({
                                action: 'user.login',
                                actor: user._id,
                                target: {
                                    resourceString: 'Auth'
                                },
                                institute: activeInstitute?._id,
                                status: 'success',
                                details: {
                                    method: 'credentials',
                                    actorSnapshot: {
                                        name: `${user.profile?.firstName || ''} ${user.profile?.lastName || ''}`.trim(),
                                        role: effectiveRole,
                                        ip: 'unknown'
                                    }
                                }
                            });
                        } catch (auditErr) {
                            console.error("=> Auth: Failed to create audit log:", auditErr);
                            // Do not fail request
                        }
                    }

                    // 5. Update Last Login (Async/Safe)
                    try {
                        await User.findByIdAndUpdate(user._id, { lastLogin: new Date() });
                    } catch (err) {
                        console.error("=> Auth: Failed to update lastLogin:", err.message);
                    }

                    const userObject = {
                        id: user._id.toString(),
                        email: user.email,
                        role: activeMembership?.role || user.role,
                        name: `${user.profile?.firstName || ""} ${user.profile?.lastName || ""}`.trim(),
                        avatar: user.profile?.avatar || null,
                        profile: {
                            avatar: user.profile?.avatar || null,
                            firstName: user.profile?.firstName || "",
                            lastName: user.profile?.lastName || "",
                            bio: user.profile?.bio || "",
                            phone: user.profile?.phone || "",
                            gender: user.profile?.gender || "",
                            dateOfBirth: user.profile?.dateOfBirth || null,
                            bloodGroup: user.profile?.bloodGroup || "",
                            address: user.profile?.address || {},
                            fatherName: user.fatherName || "",
                            motherName: user.motherName || "",
                            grNumber: user.grNumber || "",
                            socialLinks: user.profile?.socialLinks || {}
                        },
                        enrollmentNumber: user.enrollmentNumber || null,
                        activeSession: user.activeSession || null,
                        permissions: user.permissions || [],
                        assignments: {
                            batches: (user.assignments?.batches || []).map(id => id.toString()),
                            courses: (user.assignments?.courses || []).map(id => id.toString())
                        },
                        institute: activeInstitute ? {
                            id: activeInstitute._id.toString(),
                            name: activeInstitute.name,
                            code: activeInstitute.code,
                            logo: activeInstitute.branding?.logo || null,
                            type: activeInstitute.type,
                            structure: activeInstitute.settings?.structure || 'SEMESTER_BASED',
                            features: activeInstitute.settings?.features || {},
                            studentPaywall: activeInstitute.settings?.studentPaywall || null,
                            contactPhone: activeInstitute.contactPhone || "",
                            supportPhone: activeInstitute.supportPhone || activeInstitute.settings?.supportPhone || activeInstitute.contactPhone || ""
                        } : null,
                        needsSubscriptionPayment: (() => {
                            const effectiveRole = activeMembership?.role || user.role;
                            if (effectiveRole !== 'student') return false;
                            const paywall = activeInstitute?.settings?.studentPaywall;
                            if (!paywall?.enabled) return false;
                            const sub = user.accessSubscription;
                            if (sub?.status === 'EXEMPTED') return false;
                            const isCurrentlyActive = sub?.status === 'ACTIVE' && sub?.expiresAt && new Date(sub.expiresAt) > new Date();
                            return !isCurrentlyActive;
                        })(),
                        accessSubscription: user.accessSubscription ? {
                            status: user.accessSubscription.status || 'UNPAID',
                            expiresAt: user.accessSubscription.expiresAt || null,
                            paidAt: user.accessSubscription.paidAt || null
                        } : null,
                        availableInstitutes: [],
                        isMasterAdmin: activeMembership?.isMasterAdmin || false
                    };

                    return userObject;

                } catch (error) {
                    console.error("=> Auth: FATAL ERROR in authorize:", error);
                    return null;
                }
            },
        }),
    ],
    debug: process.env.NODE_ENV === 'development',
    callbacks: {
        async redirect({ url, baseUrl }) {
            // Allows relative callback URLs to stay on current origin & protocol
            if (url.startsWith("/")) return url;
            // Allows callback URLs on the same origin
            try {
                if (new URL(url).origin === baseUrl) return url;
            } catch (_) {}
            return "/login";
        },
        async jwt({ token, user, trigger, session }) {
            if (process.env.NODE_ENV === 'development') {
                console.log("=> Auth JWT Call:", { trigger, hasUser: !!user, hasTokenInst: !!token.institute });
            }

            if (user) {
                token.role = user.role;
                token.id = user.id;
                token.name = user.name || `${user.profile?.firstName || ''} ${user.profile?.lastName || ''}`.trim() || 'Student';
                token.institute = user.institute;
                token.availableInstitutes = user.availableInstitutes;
                token.picture = user.avatar || user.profile?.avatar || null;
                token.profile = user.profile;
                token.enrollmentNumber = user.enrollmentNumber;
                token.activeSession = user.activeSession;
                token.permissions = user.permissions;
                token.assignments = user.assignments;
                token.isMasterAdmin = user.isMasterAdmin ?? false;
                token.needsSubscriptionPayment = user.needsSubscriptionPayment ?? false;
                token.accessSubscription = user.accessSubscription || null;
            }

            // ponytail: real-time cycle expiration check ONLY if institute has student paywall enabled
            const isPaywallInstitute = Boolean(token.institute?.studentPaywall?.enabled);
            if (token.role === 'student' && isPaywallInstitute && !token.needsSubscriptionPayment && token.accessSubscription?.expiresAt) {
                if (new Date(token.accessSubscription.expiresAt) <= new Date()) {
                    token.needsSubscriptionPayment = true;
                }
            }

            // Refresh student paywall state on update trigger (e.g. after Razorpay payment verification)
            if (trigger === "update" && token.role === 'student') {
                try {
                    await connectDB();
                    const freshStudent = await User.findById(token.id).select('accessSubscription institute');
                    if (freshStudent) {
                        const freshInst = await Institute.findById(freshStudent.institute).select('settings.studentPaywall');
                        const paywall = freshInst?.settings?.studentPaywall;
                        const sub = freshStudent.accessSubscription;
                        const isExempted = sub?.status === 'EXEMPTED';
                        const isCurrentlyActive = sub?.status === 'ACTIVE' && sub?.expiresAt && new Date(sub.expiresAt) > new Date();
                        token.needsSubscriptionPayment = Boolean(paywall?.enabled && !isExempted && !isCurrentlyActive);
                        token.accessSubscription = sub ? {
                            status: sub.status || 'UNPAID',
                            expiresAt: sub.expiresAt || null,
                            paidAt: sub.paidAt || null
                        } : null;
                    }
                } catch (dbErr) {
                    console.error("=> Student subscription refresh error:", dbErr);
                }
            }

            // Handle manual session update (Switch Institute)
            if (trigger === "update" && session?.activeInstitute) {
                if (process.env.NODE_ENV === 'development') {
                    console.log("=> Auth JWT Update Triggered:", { targetId: session.activeInstitute.id });
                }

                const targetInstId = session.activeInstitute.id;

                if (token.role === 'super_admin') {
                    // Super Admin can switch anywhere
                    token.institute = session.activeInstitute;
                    const VALID_ROLES = ['super_admin', 'admin', 'teacher', 'student', 'member'];
                    if (session.activeRole && VALID_ROLES.includes(session.activeRole)) {
                        token.role = session.activeRole;
                    }
                } else {
                    // Verify membership directly in DB
                    try {
                        await connectDB();
                        const verifiedMembership = await Membership.findOne({
                            user: token.id,
                            institute: targetInstId,
                            isActive: true
                        });
                        if (verifiedMembership) {
                            token.institute = session.activeInstitute;
                            token.role = verifiedMembership.role; // Use role from the verified membership
                            token.isMasterAdmin = verifiedMembership.isMasterAdmin ?? false;
                        }
                    } catch (dbErr) {
                        console.error("=> Auth JWT Switch Error:", dbErr);
                    }
                }
            }
            return token;
        },
        async session({ session, token }) {
            if (token) {
                session.user.role = token.role;
                session.user.id = token.id;
                session.user.name = token.name || session.user.name || `${token.profile?.firstName || ''} ${token.profile?.lastName || ''}`.trim();
                session.user.institute = token.institute;
                session.user.instituteId = token.institute?.id || token.institute?._id || (typeof token.institute === 'string' ? token.institute : null);
                session.user.availableInstitutes = token.availableInstitutes;
                session.user.image = token.picture;
                session.user.profile = token.profile;
                session.user.enrollmentNumber = token.enrollmentNumber;
                session.user.activeSession = token.activeSession;
                session.user.permissions = token.permissions;
                session.user.assignments = token.assignments || { batches: [], courses: [] };
                session.user.isMasterAdmin = token.isMasterAdmin ?? false;
                session.user.needsSubscriptionPayment = token.needsSubscriptionPayment ?? false;
                session.user.accessSubscription = token.accessSubscription || null;
            }
            return session;
        },
    },
    pages: {
        signIn: "/login",
        error: "/login",
    },
    session: {
        strategy: "jwt",
        maxAge: 30 * 24 * 60 * 60, // 30 days
    },
    secret: process.env.NEXTAUTH_SECRET,
};
