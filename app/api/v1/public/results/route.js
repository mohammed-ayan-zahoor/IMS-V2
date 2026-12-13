import { connectDB } from "@/lib/mongodb";
import Institute from "@/models/Institute";
import WebsiteConfig from "@/models/WebsiteConfig";
import User from "@/models/User";
import Membership from "@/models/Membership";
import Session from "@/models/Session";
import OfflineExam from "@/models/OfflineExam";
import OfflineExamResult from "@/models/OfflineExamResult";
import "@/models/Course";
import "@/models/Batch";
import "@/models/Subject";

// In-memory rate limiting map for results lookup (IP/Identifier => { attempts, lockedUntil })
const rateLimitMap = new Map();

function checkRateLimit(key) {
    const now = Date.now();
    const record = rateLimitMap.get(key);

    if (record) {
        if (record.lockedUntil && now < record.lockedUntil) {
            const minutesLeft = Math.ceil((record.lockedUntil - now) / 60000);
            return { locked: true, minutesLeft };
        }
        if (record.lockedUntil && now >= record.lockedUntil) {
            rateLimitMap.delete(key);
        }
    }
    return { locked: false };
}

function recordFailedAttempt(key) {
    const now = Date.now();
    const record = rateLimitMap.get(key) || { attempts: 0, firstAttemptAt: now };

    record.attempts += 1;
    if (record.attempts >= 5) {
        record.lockedUntil = now + 10 * 60 * 1000; // Lock for 10 minutes
    }
    rateLimitMap.set(key, record);
}

function resetAttempts(key) {
    rateLimitMap.delete(key);
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDateOnly(value) {
    const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const [, year, month, day] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return null;
    return value;
}

function dateInTimezone(value, timeZone) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(date);
    const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
    return `${fields.year}-${fields.month}-${fields.day}`;
}

function dateInTimezoneOrUtc(value, timeZone) {
    try {
        return dateInTimezone(value, timeZone);
    } catch (_) {
        return dateInTimezone(value, 'UTC');
    }
}

export async function POST(req) {
    try {
        const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'anonymous';
        const rateCheck = checkRateLimit(ip);

        if (rateCheck.locked) {
            return Response.json(
                { 
                    error: `Too many attempts. Try again in ${rateCheck.minutesLeft} minute${rateCheck.minutesLeft > 1 ? 's' : ''}, or contact your school's exam cell.` 
                },
                { status: 429 }
            );
        }

        await connectDB();
        const { instituteCode, enrollmentNumber, dateOfBirth } = await req.json();

        if (!instituteCode || !enrollmentNumber || !dateOfBirth) {
            return Response.json(
                { error: "Please enter your student ID and complete Date of Birth." },
                { status: 400 }
            );
        }

        // 1. Resolve Institute
        let institute = await Institute.findOne({
            code: { $regex: new RegExp(`^${instituteCode.trim()}$`, 'i') }
        }).select('name type branding address contactPhone contactEmail code settings.timezone');

        let config = null;
        if (institute) {
            config = await WebsiteConfig.findOne({ instituteId: institute._id });
        } else {
            config = await WebsiteConfig.findOne({ 
                subdomain: { $regex: new RegExp(`^${instituteCode.trim()}$`, 'i') } 
            });
            if (config) {
                institute = await Institute.findById(config.instituteId).select('name type branding address contactPhone contactEmail code settings.timezone');
            }
        }

        if (!institute) {
            return Response.json({ error: "Institution not found." }, { status: 404 });
        }

        // 2. Identify Active Session
        let activeSession = await Session.findOne({
            instituteId: institute._id,
            isActive: true,
            deletedAt: null
        });

        // Fallback to latest session if none is explicitly marked active
        if (!activeSession) {
            activeSession = await Session.findOne({
                instituteId: institute._id,
                deletedAt: null
            }).sort({ createdAt: -1 });
        }

        if (!activeSession) {
            return Response.json({
                success: true,
                student: null,
                session: null,
                institute: {
                    name: institute.name,
                    code: institute.code,
                    logo: institute.branding?.logo || null,
                    address: institute.address || null,
                    phone: institute.contactPhone || null,
                    email: institute.contactEmail || null,
                },
                results: [],
                message: "No active academic session found for this institution."
            });
        }

        // 3. Find Student by Enrollment Number
        const cleanEnrollment = enrollmentNumber.trim();
        const exactStudentId = new RegExp(`^${escapeRegex(cleanEnrollment)}$`, 'i');
        const instituteStudentIds = await Membership.distinct('user', {
            institute: institute._id,
            role: 'student',
            isActive: true
        });
        const students = await User.find({
            role: 'student',
            deletedAt: null,
            $and: [
                { $or: [{ institute: institute._id }, { _id: { $in: instituteStudentIds } }] },
                { $or: [{ enrollmentNumber: exactStudentId }, { grNumber: exactStudentId }] }
            ]
        }).select('profile enrollmentNumber grNumber').limit(10).lean();

        const notFoundError = "We couldn't match that student ID and date of birth. Check the enrollment number or GR number and date on your student card.";

        if (!students.length) {
            recordFailedAttempt(ip);
            return Response.json({ error: notFoundError }, { status: 404 });
        }

        // Compare date-only values in the institute's local timezone. DOBs imported
        // as local midnight can serialize to the previous UTC calendar date.
        const inputDobStr = parseDateOnly(dateOfBirth);
        const configuredTimeZone = institute.settings?.timezone;
        const timeZone = configuredTimeZone && configuredTimeZone !== 'UTC'
            ? configuredTimeZone
            : 'Asia/Kolkata';
        const matchingStudents = students.filter((student) => {
            if (!student.profile?.dateOfBirth || !inputDobStr) return false;
            return dateInTimezoneOrUtc(student.profile.dateOfBirth, timeZone) === inputDobStr;
        });

        if (matchingStudents.length !== 1) {
            recordFailedAttempt(ip);
            return Response.json({ error: notFoundError }, { status: 404 });
        }
        const student = matchingStudents[0];
        const studentDobStr = dateInTimezoneOrUtc(student.profile.dateOfBirth, timeZone) || inputDobStr;

        // Success: Reset rate limit counter for this IP
        resetAttempts(ip);

        // 5. Query Published Offline Exams for Active Session (excluding hidden)
        const hiddenExams = (config?.resultsPage?.hiddenExams || []).map(id => String(id));

        const publishedExams = await OfflineExam.find({
            institute: institute._id,
            session: activeSession._id,
            status: 'published',
            _id: { $nin: hiddenExams },
            deletedAt: null
        }).populate('course', 'name code').populate('subjects.subject', 'name code');

        const examIds = publishedExams.map(e => e._id);

        if (examIds.length === 0) {
            return Response.json({
                success: true,
                student: {
                    name: `${student.profile.firstName || ''} ${student.profile.lastName || ''}`.trim() || 'Student',
                    enrollmentNumber: student.enrollmentNumber,
                    avatar: student.profile.avatar || null
                },
                session: {
                    name: activeSession.sessionName || 'Current Session'
                },
                institute: {
                    name: institute.name,
                    code: institute.code,
                    logo: institute.branding?.logo || null,
                    address: institute.address || null,
                    phone: institute.contactPhone || null,
                    email: institute.contactEmail || null,
                },
                results: [],
                message: "No published exam results are available for the current session."
            });
        }

        // 6. Find Results for this Student
        const results = await OfflineExamResult.find({
            student: student._id,
            exam: { $in: examIds },
            deletedAt: null
        })
        .populate({
            path: 'exam',
            populate: [
                { path: 'course', select: 'name code' },
                { path: 'subjects.subject', select: 'name code' }
            ]
        })
        .populate('batch', 'name')
        .populate('marks.subject', 'name code');

        // 7. Format clean result items
        const formattedResults = results.map(r => {
            const exam = r.exam || {};
            const course = exam.course || {};
            const batch = r.batch || {};

            // Map subject marks with max/passing marks from exam schema
            const subjectMap = new Map();
            if (Array.isArray(exam.subjects)) {
                exam.subjects.forEach(s => {
                    const subId = String(s.subject?._id || s.subject);
                    subjectMap.set(subId, {
                        maxMarks: s.maxMarks,
                        passingMarks: s.passingMarks,
                        examDate: s.examDate
                    });
                });
            }

            const subjectMarks = (r.marks || []).map(m => {
                const subId = String(m.subject?._id || m.subject);
                const meta = subjectMap.get(subId) || {};
                return {
                    subjectName: m.subject?.name || 'Subject',
                    subjectCode: m.subject?.code || '',
                    maxMarks: meta.maxMarks ?? null,
                    passingMarks: meta.passingMarks ?? null,
                    obtainedMarks: m.obtainedMarks,
                    isAbsent: m.isAbsent,
                    isNotAppeared: m.isNotAppeared,
                    graceMarks: m.graceMarks || 0,
                    remarks: m.remarks || ''
                };
            });

            return {
                id: r._id,
                examTitle: exam.title || 'Examination',
                examType: exam.examType || 'custom',
                courseName: course.name || 'General',
                batchName: batch.name || 'Standard',
                sessionName: activeSession.sessionName,
                marks: subjectMarks,
                coScholasticRatings: r.coScholasticRatings || [],
                totalObtainedMarks: r.totalObtainedMarks,
                totalMaxMarks: r.totalMaxMarks,
                percentage: r.percentage,
                overallGrade: r.overallGrade || '-',
                gradePoint: r.gradePoint || null,
                rank: r.rank || null,
                overallResult: r.overallResult || 'pass',
                isReExam: r.isReExam || false,
                teacherRemarks: r.teacherRemarks || '',
                publishedAt: r.updatedAt
            };
        });

        return Response.json({
            success: true,
            student: {
                name: `${student.profile.firstName || ''} ${student.profile.lastName || ''}`.trim() || 'Student',
                enrollmentNumber: student.enrollmentNumber,
                avatar: student.profile.avatar || null,
                dateOfBirth: studentDobStr
            },
            session: {
                name: activeSession.sessionName || 'Current Session'
            },
            institute: {
                name: institute.name,
                code: institute.code,
                logo: institute.branding?.logo || null,
                address: institute.address || null,
                phone: institute.contactPhone || null,
                email: institute.contactEmail || null,
            },
            results: formattedResults
        });

    } catch (error) {
        console.error("[Public Results Lookup Error]:", error);
        return Response.json(
            { error: "An unexpected error occurred while fetching results. Please try again later." },
            { status: 500 }
        );
    }
}
