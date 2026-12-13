import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import Exam from '@/models/Exam';
import Batch from '@/models/Batch';
import '@/models/Course'; // Ensure Course schema is registered for population
import ExamSubmission from '@/models/ExamSubmission';
import OfflineExamResult from '@/models/OfflineExamResult';
import '@/models/OfflineExam';
import '@/models/Subject';

export const dynamic = 'force-dynamic';

export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);

        if (!session || session.user.role !== 'student') {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        await connectDB();

        // 1. Find batches student is enrolled in
        const batches = await Batch.find({
            enrolledStudents: {
                $elemMatch: {
                    student: session.user.id,
                    status: 'active'
                }
            },
            deletedAt: null
        }).select('_id course'); // Select course ID as well

        const batchIds = batches.map(b => b._id);
        const courseIds = [...new Set(batches.map(b => b.course.toString()))]; // Extract unique course IDs

        // 2. Find exams for these batches and courses
        // A robust filter ensures the exam belongs to the student's course AND at least one of their batches.
        const exams = await Exam.find({
            course: { $in: courseIds },
            batches: { $in: batchIds },
            status: 'published',
            deletedAt: null
        })
            .populate('course')
            .populate('subject', 'name code')
            .populate('batches')
            .sort({ scheduledAt: -1 })
            .lean();

        // 3. Batch Fetch Submissions (N+1 Optimization)
        const examIds = exams.map(e => e._id);
        const allSubmissions = await ExamSubmission.find({
            student: session.user.id,
            exam: { $in: examIds }
        }).select('status score percentage submittedAt startedAt createdAt attemptNumber exam').lean();

        // Group submissions by exam ID for O(1) lookup
        const submissionsByExam = allSubmissions.reduce((acc, sub) => {
            const examId = sub.exam.toString();
            if (!acc[examId]) acc[examId] = [];
            acc[examId].push(sub);
            return acc;
        }, {});

        // 4. Process exams
        const examsWithStatus = exams.map((exam) => {
            const submissions = submissionsByExam[exam._id.toString()] || [];

            const now = new Date();
            // Use schedule.startTime if available, else legacy scheduledAt
            const startTime = (exam.schedule && exam.schedule.startTime)
                ? new Date(exam.schedule.startTime)
                : new Date(exam.scheduledAt);

            // Effective end time (Fix for Bug #3 and user-reported issue)
            const endTime = (exam.schedule && exam.schedule.endTime)
                ? new Date(exam.schedule.endTime)
                : null; // Don't fall back to duration; duration is for attempts, not the window!
            // Analyze submissions
            const activeSubmission = submissions.find(s => s.status === 'in_progress');
            const attemptsUsed = submissions.filter(s => s.status !== 'in_progress').length;

            // Find best and latest result (Fix for Bug #2)
            const completedSubmissions = submissions
                .filter(s => s.status !== 'in_progress' && s.submittedAt && s.score !== undefined);

            // Sort by submittedAt descending
            completedSubmissions.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

            const latestSubmission = completedSubmissions[0] || null;

            const bestSubmission = completedSubmissions.length > 0
                ? completedSubmissions.reduce((prev, current) => (prev.score > current.score) ? prev : current)
                : null;

            // Validating Max Attempts (Fix for Bug #1)
            const rawMaxAttempts = Number(exam.maxAttempts);
            // If NaN, default to 1. If 0, it means unlimited.
            const maxAttempts = Number.isNaN(rawMaxAttempts) ? 1 : rawMaxAttempts;
            const isUnlimited = maxAttempts === 0;

            let status = 'available';

            if (activeSubmission) {
                // Check if this specific attempt has exceeded its duration
                const durationMinutes = exam.duration || 60;
                const submissionStartTime = new Date(activeSubmission.startedAt || activeSubmission.createdAt);

                // Safety: if startedAt is missing, fallback to logic that keeps it active or handles error
                if (!isNaN(submissionStartTime.getTime())) {
                    const submissionEndTime = new Date(submissionStartTime.getTime() + durationMinutes * 60000);

                    // Buffer of 1 minute to allow auto-submit latency
                    if (now > new Date(submissionEndTime.getTime() + 60000)) {
                        status = 'submitted'; // Timed out
                    } else {
                        status = 'in_progress';
                    }
                } else {
                    status = 'in_progress'; // Fallback
                }
            } else if (!isUnlimited && attemptsUsed >= maxAttempts) {
                status = 'submitted'; // All attempts exhausted
            } else {
                // Eligibility exists, check time window
                if (now < startTime) {
                    status = 'upcoming';
                } else if (endTime && now > endTime) {
                    // If attempts were made, it's submitted/done. If 0 attempts and valid time passed, it's missed.
                    status = attemptsUsed > 0 ? 'submitted' : 'missed';
                } else {
                    status = 'available';
                }
            }

            return {
                ...exam,
                submissionStatus: status,
                attemptsUsed: attemptsUsed + (status === 'submitted' && activeSubmission ? 1 : 0),
                maxAttempts: isUnlimited ? 'Unlimited' : maxAttempts,
                bestResult: bestSubmission ? {
                    score: bestSubmission.score,
                    percentage: bestSubmission.percentage,
                    status: bestSubmission.status,
                    _id: bestSubmission._id
                } : null,
                submission: latestSubmission ? {
                    _id: latestSubmission._id,
                    status: latestSubmission.status,
                    score: latestSubmission.score
                } : (status === 'submitted' && activeSubmission ? {
                    _id: activeSubmission._id,
                    status: 'submitted', // Fake it for UI
                    score: 0 // Default score for timeout
                } : null)
            };
        });

        // 5. Published Offline Exam Results for this student
        const rawOfflineResults = await OfflineExamResult.find({
            student: session.user.id,
            deletedAt: null
        })
            .populate({
                path: 'exam',
                select: 'title examType status subjects course session createdAt',
                populate: [
                    { path: 'course', select: 'name code' },
                    { path: 'session', select: 'name' }
                ]
            })
            .populate('marks.subject', 'name code')
            .sort({ updatedAt: -1 })
            .lean();

        const offlineResults = rawOfflineResults
            .filter(r => r.exam && r.exam.status === 'published')
            .map(r => {
                const subMaxMap = new Map(
                    (r.exam.subjects || []).map(s => [String(s.subject), { maxMarks: s.maxMarks, passingMarks: s.passingMarks }])
                );
                return {
                    _id: r._id,
                    examTitle: r.exam.title,
                    examType: r.exam.examType,
                    courseName: r.exam.course?.name || '',
                    sessionName: r.exam.session?.name || '',
                    totalObtainedMarks: r.totalObtainedMarks,
                    totalMaxMarks: r.totalMaxMarks,
                    percentage: r.percentage,
                    overallGrade: r.overallGrade,
                    overallResult: r.overallResult,
                    teacherRemarks: r.teacherRemarks || '',
                    marks: (r.marks || []).map(m => {
                        const cfg = subMaxMap.get(String(m.subject?._id || m.subject)) || {};
                        return {
                            subjectName: m.subject?.name || 'Subject',
                            obtainedMarks: m.obtainedMarks,
                            maxMarks: cfg.maxMarks ?? null,
                            isAbsent: m.isAbsent,
                            isNotAppeared: m.isNotAppeared
                        };
                    })
                };
            });

        return Response.json({ exams: examsWithStatus, offlineResults });

    } catch (error) {
        console.error('Error fetching student exams:', error);
        return Response.json(
            { error: 'Failed to fetch exams' },
            { status: 500 }
        );
    }
}
