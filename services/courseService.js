import Course from '@/models/Course';
import Batch from '@/models/Batch';
import '@/models/Subject'; // Ensure Subject schema is registered for populate
import '@/models/CourseBundle'; // Ensure CourseBundle schema is registered for populate
import '@/models/Session'; // Ensure Session schema is registered for populate
import '@/models/User'; // Ensure User schema is registered for populate
import '@/models/Department'; // Ensure Department schema is registered for populate
import '@/models/Institute'; // Ensure Institute schema is registered for populate
import mongoose from 'mongoose';
import { createAuditLog } from './auditService';
import { connectDB } from '@/lib/mongodb';

function normalizeCourseFees(fees) {
    if (!fees || typeof fees !== 'object') return fees;
    const isItemized = fees.feeStructureMode === 'ITEMIZED';
    const components = isItemized && Array.isArray(fees.components)
        ? fees.components
            .filter((c) => c && typeof c.name === 'string' && c.name.trim())
            .map((c) => ({
                ...(c.feeHead ? { feeHead: c.feeHead } : {}),
                name: c.name.trim(),
                category: c.category || 'other',
                amount: Math.max(0, Number(c.amount) || 0),
                isOptional: Boolean(c.isOptional)
            }))
        : [];
    const componentsSum = components.reduce((sum, c) => sum + c.amount, 0);
    return {
        ...fees,
        feeStructureMode: isItemized ? 'ITEMIZED' : 'BUNDLED',
        amount: isItemized && componentsSum > 0 ? componentsSum : Math.max(0, Number(fees.amount) || 0),
        components
    };
}

// Simple In-Memory Mutex for Standalone Server (locks by Course ID)
const courseLocks = new Map();

function runSynchronized(courseId, action) {
    const key = String(courseId);
    const prev = courseLocks.get(key) || Promise.resolve();

    const next = prev
        .catch(() => { }) // Swallow previous operation errors
        .then(() => action())
        .finally(() => {
            // Cleanup chain if we are the last one
            if (courseLocks.get(key) === next) {
                courseLocks.delete(key);
            }
        });

    courseLocks.set(key, next);
    return next;
}
export class CourseService {
    static async createCourse(data, actorId) {
        await connectDB();
        const { institute } = data;
        if (!institute) throw new Error("Institute context missing");

        const Institute = (await import('@/models/Institute')).default;
        const instDoc = await Institute.findById(institute).select('type').lean();
        const isCollege = instDoc?.type === 'COLLEGE';

        // ponytail: Sanitize department - empty strings/none/falsy become null; non-college courses never have departments
        if (!isCollege || !data.department || data.department === 'none' || data.department === '') {
            data.department = null;
        }

        // ponytail: Non-college institutes do not use collegeConfig
        if (!isCollege) {
            delete data.collegeConfig;
        }

        // ponytail: auto-derive course duration in months from totalSemesters for college courses, or ensure numeric value
        if (isCollege && data.collegeConfig?.totalSemesters && (!data.duration || !data.duration.value)) {
            data.duration = {
                value: data.collegeConfig.totalSemesters * 6,
                unit: 'months'
            };
        } else if (data.duration) {
            data.duration = {
                value: Number(data.duration.value) || 12,
                unit: data.duration.unit || 'months'
            };
        }

        if (data.fees) {
            data.fees = normalizeCourseFees(data.fees);
        }

        let course;
        try {
            course = await Course.create({ ...data, createdBy: actorId });
        } catch (error) {
            // Self-healing check for Obsolete Global Index 'code_1'
            // We must be careful not to match the NEW compound index 'institute_1_code_1'
            const isObsoleteIndex = error.code === 11000 && error.message.includes('code_1') && !error.message.includes('institute_1');

            if (isObsoleteIndex) {
                console.warn("Detected obsolete 'code_1' index. Dropping it...");
                try {
                    await Course.collection.dropIndex('code_1');
                    // Retry creation
                    course = await Course.create({ ...data, createdBy: actorId });
                } catch (retryError) {
                    // If dropping failed or retry failed, it might be a real duplicate or ongoing issue
                    if (retryError.code === 27 || retryError.message?.includes('index not found')) {
                        // Index didn't exist, so it wasn't the obsolete one affecting us.
                        // This implies it's a real duplicate in the new scheme (or another index).
                        throw new Error("Course with this code already exists in this institute");
                    }
                    throw retryError;
                }
            } else if (error.code === 11000) {
                throw new Error("Course with this code already exists in this institute");
            } else {
                throw error;
            }
        }

        await createAuditLog({
            actor: actorId,
            action: 'course.create',
            resource: { type: 'Course', id: course._id },
            institute: institute,
            details: { name: course.name, code: course.code }
        });

        return course;
    }

    static async getCourses(filters = {}, instituteId) {
        // if (!instituteId) throw new Error("Institute context missing"); // Allow global view
        await connectDB();
        // Prevent filter injection by only allowing specific top-level fields
        const allowedFilters = ['name', 'code', 'duration.unit'];
        const safeFilters = {};
        Object.keys(filters).forEach(key => {
            if (allowedFilters.includes(key)) safeFilters[key] = filters[key];
        });

        const query = { deletedAt: null, ...safeFilters };
        if (instituteId) {
            try {
                query.institute = new mongoose.Types.ObjectId(instituteId);
            } catch (e) {
                query.institute = instituteId;
            }
        }

        // RBAC: Restricted view for instructors
        if (filters.instructorRoleContext) {
            const instructorId = filters.instructorRoleContext;
            const User = mongoose.models.User || mongoose.model('User');
            const instructor = await User.findById(instructorId).select('assignments');
            const assignedCourses = (instructor?.assignments?.courses || []).map(id => id.toString());
            const assignedBatches = (instructor?.assignments?.batches || []).map(id => id.toString());

            let allCourseIds = [...assignedCourses];
            const batchCourses = await Batch.find({
                $or: [
                    { _id: { $in: assignedBatches } },
                    { instructor: instructorId }
                ],
                deletedAt: null
            }).distinct('course');
            allCourseIds = [...new Set([...allCourseIds, ...batchCourses.filter(Boolean).map(id => id.toString())])];

            // Also check Timetable schedule assignments (crucial for school subject teachers)
            try {
                const Timetable = mongoose.models.Timetable || (await import('@/models/Timetable')).default;
                const timetableBatchIds = await Timetable.find({
                    'schedule.assignments.instructor': new mongoose.Types.ObjectId(instructorId),
                    deletedAt: null
                }).distinct('batch');
                if (timetableBatchIds.length > 0) {
                    const timetableCourses = await Batch.find({
                        _id: { $in: timetableBatchIds },
                        deletedAt: null
                    }).distinct('course');
                    allCourseIds = [...new Set([...allCourseIds, ...timetableCourses.filter(Boolean).map(id => id.toString())])];
                }
            } catch (ttErr) {
                console.error("[courseService] Timetable lookup error:", ttErr);
            }

            // Instructors should ONLY see their assigned courses/classes if explicit assignments exist;
            // Otherwise, fallback to showing institute courses so unassigned teachers are not blocked from giving homework.
            if (allCourseIds.length > 0) {
                query._id = { $in: allCourseIds.map(id => new mongoose.Types.ObjectId(id)) };
            }
        }

        return await Course.find(query)
            .populate({
                path: 'subjects',
                match: { deletedAt: null }
            })
            .populate('department', 'name code')
            .populate('createdBy', 'profile.firstName profile.lastName')
            .lean();
    }

    static async updateCourse(id, data, actorId, instituteId) {
        await connectDB();
        const allowedFields = ['code', 'name', 'duration', 'fees', 'description', 'subjects', 'department', 'collegeConfig'];
        const updateData = {};
        allowedFields.forEach(field => {
            if (data[field] !== undefined) {
                updateData[field] = data[field];
            }
        });

        const Institute = (await import('@/models/Institute')).default;
        const instDoc = await Institute.findById(instituteId).select('type').lean();
        const isCollege = instDoc?.type === 'COLLEGE';

        // ponytail: Sanitize department - empty strings/none/falsy become null; non-college courses never have departments
        if (updateData.department !== undefined) {
            if (!isCollege || !updateData.department || updateData.department === 'none' || updateData.department === '') {
                updateData.department = null;
            }
        }

        // ponytail: Non-college courses do not retain collegeConfig
        if (!isCollege) {
            delete updateData.collegeConfig;
        }

        // ponytail: auto-derive duration from collegeConfig totalSemesters if duration is not explicitly updated, or ensure numeric value
        if (isCollege && updateData.collegeConfig?.totalSemesters && !updateData.duration) {
            updateData.duration = {
                value: updateData.collegeConfig.totalSemesters * 6,
                unit: 'months'
            };
        } else if (updateData.duration?.value !== undefined) {
            updateData.duration = {
                value: Number(updateData.duration.value) || 12,
                unit: updateData.duration.unit || 'months'
            };
        }

        if (updateData.fees) {
            updateData.fees = normalizeCourseFees(updateData.fees);
        }

        if (Object.keys(updateData).length === 0) {
            throw new Error("No valid updatable fields provided");
        }

        console.log(`[UpdateCourse] Attempting update. ID: ${id}, Inst: ${instituteId}`);

        const course = await Course.findOneAndUpdate(
            { _id: id, institute: instituteId, deletedAt: null },
            { $set: updateData },
            { new: true, runValidators: true }
        ).lean();
        if (!course) {
            console.error(`[UpdateCourse] Failed. Course NOT found for ID: ${id} and Institute: ${instituteId}`);
            throw new Error("Course not found or access denied");
        }

        await createAuditLog({
            actor: actorId,
            action: 'course.update',
            resource: { type: 'Course', id: course._id },
            institute: instituteId,
            details: { name: course.name, changes: Object.keys(data) }
        });

        return course;
    }

    static async deleteCourse(id, actorId, instituteId) {
        // Use In-Memory Lock to serialize operations on this course
        // This prevents 'Batch.create' from running concurrently with the validation/deletion here
        return runSynchronized(id, async () => {
            await connectDB();

            // 1. Check for active batches
            const batchQuery = {
                course: id,
                deletedAt: null
            };
            if (instituteId) batchQuery.institute = instituteId;

            const activeBatchCount = await Batch.countDocuments(batchQuery);

            if (activeBatchCount > 0) {
                throw new Error("Cannot delete course. It has active batches associated with it.");
            }

            // 2. Soft Delete
            const courseQuery = { _id: id, deletedAt: null };
            if (instituteId) courseQuery.institute = instituteId;

            const course = await Course.findOneAndUpdate(
                courseQuery,
                { deletedAt: new Date() },
                { new: true }
            );

            if (!course) {
                throw new Error("Course not found or access denied");
            }

            // Audit Log
            await createAuditLog({
                actor: actorId,
                action: 'course.delete',
                resource: { type: 'Course', id: course._id },
                institute: instituteId,
                details: { name: course.name, code: course.code }
            });

            return true;
        });
    }
}

export class BatchService {
    static async createBatch(data, actorId) {
        const courseId = data.course || null;
        const courseBundleId = data.courseBundle || null;

        // Validate: exactly one of course or courseBundle must be provided
        if (!courseId && !courseBundleId) throw new Error("Either a Course or a Course Bundle is required.");
        if (courseId && courseBundleId) throw new Error("A batch cannot be linked to both a Course and a Course Bundle.");

        // Lock key: use whichever ID we have to prevent race conditions
        const lockKey = courseId || courseBundleId;

        return runSynchronized(lockKey, async () => {
            await connectDB();
            const { institute: instituteId } = data;
            if (!instituteId) throw new Error("Institute context missing");

            // 1. Get Institute Type
            const Institute = (await import('@/models/Institute')).default;
            const instDoc = await Institute.findById(instituteId).select('type').lean();
            const isVocational = instDoc?.type === 'VOCATIONAL';
            const isCollege = instDoc?.type === 'COLLEGE';

            // ponytail: sanitize course, courseBundle, session, and semester to prevent CastError
            data.course = courseId;
            data.courseBundle = courseBundleId;
            if (!data.session || data.session === 'all' || data.session === 'none' || data.session === '') {
                data.session = null;
            }

            // Auto-resolve active session for non-vocational if not explicitly passed
            if (!isVocational && !data.session) {
                const Session = (await import('@/models/Session')).default;
                const activeSession = await Session.findOne({
                    $or: [{ instituteId: instituteId }, { institute: instituteId }],
                    isActive: true,
                    deletedAt: null
                }).select('_id').lean();
                if (activeSession) {
                    data.session = activeSession._id;
                }
            }

            if (isCollege && data.semester !== undefined && data.semester !== null && data.semester !== '') {
                const sem = parseInt(data.semester, 10);
                data.semester = (!isNaN(sem) && sem >= 1 && sem <= 12) ? sem : null;
            } else {
                data.semester = null;
            }

            // 2. Uniqueness Validation
            const nameQuery = { institute: instituteId, name: data.name, deletedAt: null };

            if (courseBundleId) {
                // Bundle batches: unique per bundle
                nameQuery.courseBundle = courseBundleId;
            } else if (!isVocational) {
                // Schools & Colleges: scoped to Course + Session (+ Semester if present)
                nameQuery.course = courseId;
                if (data.session) {
                    nameQuery.session = data.session;
                } else {
                    nameQuery.$or = [{ session: null }, { session: { $exists: false } }];
                }
                if (data.semester) {
                    nameQuery.semester = data.semester;
                }
            }

            const existing = await Batch.findOne(nameQuery);
            if (existing) {
                const scope = courseBundleId ? "this bundle" : (isVocational ? "this institute" : "this course and session");
                throw new Error(`${isVocational ? 'Batch' : 'Section'} with name "${data.name}" already exists in ${scope}`);
            }

            if (courseBundleId) {
                // 3a. Validate courseBundle exists and belongs to this institute
                const CourseBundle = (await import('@/models/CourseBundle')).default;
                const bundle = await CourseBundle.findOne({ _id: courseBundleId, institute: instituteId, deletedAt: null });
                if (!bundle) throw new Error("Course Bundle not found or inactive");
            } else {
                // 3b. Re-validate course existence/active status INSIDE the lock
                const course = await Course.findOne({ _id: courseId, institute: instituteId, deletedAt: null });
                if (!course) throw new Error("Course not found or inactive");
            }

            const batch = await Batch.create({ ...data, createdBy: actorId });

            await createAuditLog({
                actor: actorId,
                action: 'batch.create',
                resource: { type: 'Batch', id: batch._id },
                institute: instituteId,
                details: { name: batch.name, type: courseBundleId ? 'bundle_batch' : 'course_batch' }
            });

            return batch;
        });
    }

    static async cloneBatches(sourceSessionId, targetSessionId, instituteId, actorId) {
        await connectDB();
        
        if (!sourceSessionId || !targetSessionId) {
            throw new Error("Both source and target session IDs are required.");
        }

        // Fetch all non-deleted batches from the source session
        const sourceBatches = await Batch.find({
            institute: instituteId,
            session: sourceSessionId,
            deletedAt: null
        }).lean();

        if (!sourceBatches.length) {
            throw new Error("No batches found in the source session to clone.");
        }

        // Check if batches already exist in the target session to prevent duplicate cloning
        const existingTargetBatches = await Batch.countDocuments({
            institute: instituteId,
            session: targetSessionId,
            deletedAt: null
        });

        if (existingTargetBatches > 0) {
            throw new Error("Target session already contains batches. Please clone into an empty session or delete existing batches first.");
        }

        const newBatchesData = sourceBatches.map(batch => ({
            institute: batch.institute,
            session: targetSessionId,
            name: batch.name,
            course: batch.course,
            capacity: batch.capacity,
            schedule: batch.schedule,
            instructor: batch.instructor, // PRESERVE instructor during clone
            enrolledStudents: [], // Start fresh
            createdBy: actorId
        }));

        const insertedBatches = await Batch.insertMany(newBatchesData);

        await createAuditLog({
            actor: actorId,
            action: 'batch.clone',
            resource: { type: 'Session', id: targetSessionId },
            institute: instituteId,
            details: { 
                sourceSessionId, 
                targetSessionId,
                clonedCount: insertedBatches.length
            }
        });

        return insertedBatches;
    }

    static async getBatches(filters = {}, instituteId) {
        await connectDB();

        // Auto-heal orphan batches missing academic session for already added classes
        if (instituteId) {
            try {
                const Session = (await import('@/models/Session')).default;
                const activeSession = await Session.findOne({
                    $or: [{ instituteId: instituteId }, { institute: instituteId }],
                    isActive: true,
                    deletedAt: null
                }).select('_id').lean();
                if (activeSession) {
                    await Batch.updateMany(
                        { institute: instituteId, $or: [{ session: null }, { session: { $exists: false } }], deletedAt: null },
                        { $set: { session: activeSession._id } }
                    );
                }
            } catch (healErr) {
                console.warn("[BATCH_HEAL] Failed to auto-heal orphan batch sessions:", healErr);
            }
        }

        const allowedFilters = ['course', 'courseBundle', 'instructor', 'enrolledStudents', 'session', 'semester'];
        const safeFilters = {};
        Object.keys(filters).forEach(key => {
            if (allowedFilters.includes(key)) safeFilters[key] = filters[key];
        });

        const query = { deletedAt: null };
        if (instituteId) {
            try {
                query.institute = new mongoose.Types.ObjectId(instituteId);
            } catch (e) {
                query.institute = instituteId;
            }
        }

        // Handle enrolledStudents filter - find batches where a specific student is enrolled
        if (safeFilters.enrolledStudents) {
            query['enrolledStudents.student'] = safeFilters.enrolledStudents;
        }

        // Build filter clauses using andClauses to prevent $or collisions
        const andClauses = [];

        if (safeFilters.course && !safeFilters.courseBundle) {
            andClauses.push({
                $or: [
                    { course: safeFilters.course },
                    { courseBundle: safeFilters.course }
                ]
            });
        }

        if (safeFilters.session && safeFilters.session !== 'all' && safeFilters.session !== '') {
            const sessionObjId = mongoose.Types.ObjectId.isValid(safeFilters.session)
                ? new mongoose.Types.ObjectId(safeFilters.session)
                : safeFilters.session;
            andClauses.push({ session: { $in: [safeFilters.session, sessionObjId] } });
        }

        if (safeFilters.courseBundle) {
            query.courseBundle = safeFilters.courseBundle;
        }

        if (safeFilters.instructor) {
            query.instructor = safeFilters.instructor;
        }

        if (safeFilters.semester !== undefined && safeFilters.semester !== null && safeFilters.semester !== '') {
            const semNum = parseInt(safeFilters.semester, 10);
            if (!isNaN(semNum)) {
                query.semester = semNum;
            }
        }

        // RBAC: Restricted view for instructors
        if (filters.instructorRoleContext) {
            const instructorId = filters.instructorRoleContext;
            const instructorObjId = mongoose.Types.ObjectId.isValid(instructorId)
                ? new mongoose.Types.ObjectId(instructorId)
                : instructorId;

            const User = mongoose.models.User || mongoose.model('User');
            const instructor = await User.findById(instructorId).select('assignments');
            const assignedBatches = (instructor?.assignments?.batches || []).map(b => b.toString());
            const assignedBatchObjIds = assignedBatches
                .filter(b => mongoose.Types.ObjectId.isValid(b))
                .map(b => new mongoose.Types.ObjectId(b));
            const allAssignedBatchIds = [...assignedBatches, ...assignedBatchObjIds];

            const assignedCourses = (instructor?.assignments?.courses || []).map(c => c.toString());

            // If instructor has specific batches assigned, check which courses those batches belong to
            let coursesWithExplicitBatches = new Set();
            if (allAssignedBatchIds.length > 0) {
                const explicitBatches = await Batch.find({ _id: { $in: allAssignedBatchIds } }).select('course courseBundle').lean();
                explicitBatches.forEach(b => {
                    if (b.course) coursesWithExplicitBatches.add(b.course.toString());
                    if (b.courseBundle) coursesWithExplicitBatches.add(b.courseBundle.toString());
                });
            }

            // Only treat assigned courses as granting access to all batches if no specific batches were chosen for that course
            const fullAccessCourses = assignedCourses.filter(c => !coursesWithExplicitBatches.has(c));
            const fullAccessCourseObjIds = fullAccessCourses
                .filter(c => mongoose.Types.ObjectId.isValid(c))
                .map(c => new mongoose.Types.ObjectId(c));
            const allFullAccessCourseIds = [...fullAccessCourses, ...fullAccessCourseObjIds];

            const instructorConditions = [
                { instructor: { $in: [instructorId, instructorObjId] } }
            ];

            if (allAssignedBatchIds.length > 0) {
                instructorConditions.push({ _id: { $in: allAssignedBatchIds } });
            }

            if (allFullAccessCourseIds.length > 0) {
                instructorConditions.push({ course: { $in: allFullAccessCourseIds } });
                instructorConditions.push({ courseBundle: { $in: allFullAccessCourseIds } });
            }

            andClauses.push({ $or: instructorConditions });
        }

        if (andClauses.length === 1) {
            if (andClauses[0].$or) {
                query.$or = andClauses[0].$or;
            } else {
                Object.assign(query, andClauses[0]);
            }
        } else if (andClauses.length > 1) {
            query.$and = andClauses;
        }

        const batches = await Batch.find(query)
            .populate({ path: 'course', populate: { path: 'subjects' } })
            .populate('courseBundle', 'title code bundlePrice courses')
            .populate('enrolledStudents.student', 'profile.firstName profile.lastName enrollmentNumber')
            .populate('instructor', 'profile.firstName profile.lastName')
            .populate('session', 'sessionName')
            .sort({ 'schedule.startDate': -1 });

        return batches.map(b => b.toObject({ virtuals: true }));
    }

    static async getBatchById(id, instituteId) {
        // if (!instituteId) throw new Error("Institute context missing");
        await connectDB();
        const query = { _id: id, deletedAt: null };
        if (instituteId) query.institute = instituteId;
        const batch = await Batch.findOne(query)
            .populate({ path: 'course', populate: { path: 'subjects' } })
            .populate('enrolledStudents.student', 'profile.firstName profile.lastName enrollmentNumber');

        if (!batch) return null;
        return batch.toObject({ virtuals: true });
    }
    static async updateBatch(id, data, actorId, actorInstituteId) {
        await connectDB();

        let instituteId = actorInstituteId;
        if (!instituteId) {
            const User = (await import('@/models/User')).default;
            const user = await User.findById(actorId).select('institute');
            if (!user) throw new Error("Actor not found");
            instituteId = user.institute;
        }

        const allowedFields = ['name', 'course', 'courseBundle', 'schedule', 'capacity', 'instructor', 'description', 'startDate', 'endDate', 'session', 'semester'];
        const sanitizedData = {};
        const updatesLog = [];

        Object.keys(data).forEach(key => {
            if (allowedFields.includes(key)) {
                if (key === 'schedule') {
                    // Process schedule first, top-level fields will override below
                    sanitizedData.schedule = { ...sanitizedData.schedule, ...data[key] };
                } else {
                    sanitizedData[key] = data[key];
                }
                updatesLog.push(key);
            }
        });

        // Apply top-level convenience fields after schedule, giving them precedence
        if (data.startDate !== undefined) sanitizedData.schedule = { ...sanitizedData.schedule, startDate: data.startDate };
        if (data.endDate !== undefined) sanitizedData.schedule = { ...sanitizedData.schedule, endDate: data.endDate };

        // ponytail: sanitize course, courseBundle, session, and semester to prevent CastError
        if (sanitizedData.course !== undefined) {
            sanitizedData.course = sanitizedData.course || null;
        }
        if (sanitizedData.courseBundle !== undefined) {
            sanitizedData.courseBundle = sanitizedData.courseBundle || null;
        }
        if (sanitizedData.session !== undefined) {
            if (!sanitizedData.session || sanitizedData.session === 'all' || sanitizedData.session === 'none' || sanitizedData.session === '') {
                sanitizedData.session = null;
            }
        }

        const Institute = (await import('@/models/Institute')).default;
        const instDoc = await Institute.findById(instituteId).select('type').lean();
        const isVocational = instDoc?.type === 'VOCATIONAL';
        const isCollege = instDoc?.type === 'COLLEGE';

        if (sanitizedData.semester !== undefined) {
            if (isCollege && sanitizedData.semester !== null && sanitizedData.semester !== '') {
                const sem = parseInt(sanitizedData.semester, 10);
                sanitizedData.semester = (!isNaN(sem) && sem >= 1 && sem <= 12) ? sem : null;
            } else {
                sanitizedData.semester = null;
            }
        }

        if (Object.keys(sanitizedData).length === 0) {
            throw new Error("No valid updatable fields provided");
        }

        const query = { _id: id, deletedAt: null };
        if (instituteId) query.institute = instituteId;

        // Fetch existing batch first for validation
        const existingBatch = await Batch.findOne(query).populate('course');
        if (!existingBatch) throw new Error("Batch not found or access denied");

        // 1. Uniqueness Validation for Name Change
        if (sanitizedData.name && sanitizedData.name !== existingBatch.name) {
            const nameQuery = {
                institute: instituteId,
                name: sanitizedData.name,
                deletedAt: null,
                _id: { $ne: id }
            };

            if (!isVocational) {
                nameQuery.course = sanitizedData.course || existingBatch.course?._id || existingBatch.course;
                const effectiveSession = sanitizedData.session !== undefined ? sanitizedData.session : (existingBatch.session?._id || existingBatch.session);
                if (effectiveSession) {
                    nameQuery.session = effectiveSession;
                } else {
                    nameQuery.$or = [{ session: null }, { session: { $exists: false } }];
                }
                const effectiveSemester = sanitizedData.semester !== undefined ? sanitizedData.semester : existingBatch.semester;
                if (effectiveSemester) {
                    nameQuery.semester = effectiveSemester;
                }
            }

            const duplicate = await Batch.findOne(nameQuery);
            if (duplicate) {
                const scope = isVocational ? "this institute" : "this course and session";
                throw new Error(`${isVocational ? 'Batch' : 'Section'} with name "${sanitizedData.name}" already exists in ${scope}`);
            }
        }

        if (sanitizedData.course) {
            // Validate Target Course
            const targetCourse = await Course.findOne({
                _id: sanitizedData.course,
                institute: existingBatch.institute, // Must match batch's institute
                deletedAt: null
            });

            if (!targetCourse) {
                throw new Error("Invalid Course: Target course does not exist or belongs to a different institute");
            }

            // Business Rule: Check for active active enrollments
            // User requested gating or "shift". Since we are allowing the shift, we validate integrity.
            // If the course changes, students in this batch implicitly "shift" to the new course.
            const hasActiveStudents = existingBatch.enrolledStudents?.some(s => s.status === 'active');
            if (hasActiveStudents) {
                // Audit the transfer event explicitly
                try {
                    await createAuditLog({
                        actor: actorId,
                        action: 'batch.course_transfer',
                        resource: { type: 'Batch', id: existingBatch._id },
                        institute: existingBatch.institute,
                        details: {
                            batchName: existingBatch.name,
                            previousCourse: existingBatch.course?.name || 'Unknown',
                            newCourse: targetCourse.name,
                            activeStudentsCount: existingBatch.activeEnrollmentCount,
                            note: "Implicit migration of active students to new course logic."
                        }
                    });
                } catch (logErr) {
                    console.error("Failed to log course transfer audit", logErr);
                }
            }
        }

        const batch = await Batch.findOneAndUpdate(
            query,
            { $set: sanitizedData },
            { new: true }
        );

        if (!batch) throw new Error("Batch not found or access denied");

        await createAuditLog({
            actor: actorId,
            action: 'batch.update',
            resource: { type: 'Batch', id: batch._id },
            institute: batch.institute,
            details: { updates: updatesLog }
        });

        return batch;
    }

    static async deleteBatch(id, actorId, instituteId) {
        await connectDB();
        const query = { _id: id, deletedAt: null };
        if (instituteId) query.institute = instituteId; // Restrict if institute provided

        const batch = await Batch.findOne(query);
        if (!batch) throw new Error("Batch not found");

        // Guard: prevent deleting batch if it has active enrolled students
        const activeStudentCount = (batch.enrolledStudents || []).filter(e => e.status === 'active').length;
        if (activeStudentCount > 0) {
            throw new Error(`Cannot delete this ${batch.semester ? "section" : "batch"}. It has ${activeStudentCount} active enrolled student${activeStudentCount > 1 ? 's' : ''}. Please unenroll or transfer them first.`);
        }

        batch.deletedAt = new Date();
        await batch.save();

        await createAuditLog({
            actor: actorId,
            action: 'batch.delete',
            resource: { type: 'Batch', id: batch._id },
            institute: instituteId,
            details: { name: batch.name }
        });

        return true;
    }
}
