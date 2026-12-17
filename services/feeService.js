import mongoose from 'mongoose';
import Fee from '@/models/Fee';
import Institute from '@/models/Institute';
import Batch from '@/models/Batch';
import User from '@/models/User';
import Collector from '@/models/Collector';
import Counter from '@/models/Counter';
import { createAuditLog } from './auditService';
import { connectDB } from '@/lib/mongodb';
import HostelAllotment from '@/models/HostelAllotment';
import { clearDashboardCache } from '@/lib/dashboardCache';

// Ensure we have the model
const FeeDb = Fee;

const generateReceiptNumber = async (instituteId, paidDate) => {
    const d = paidDate ? new Date(paidDate) : new Date();
    const year = isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
    const counter = await Counter.findByIdAndUpdate(
        `receipt_${instituteId}_${year}`,
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
    );
    return `REC-${year}-${String(counter.seq).padStart(4, '0')}`;
};

// Helper to safely get student name
const getStudentName = (student) => {
    if (!student) return 'Unknown Student';
    if (student.profile && (student.profile.firstName || student.profile.lastName)) {
        return `${student.profile.firstName || ''} ${student.profile.lastName || ''}`.trim();
    }
    return student.displayName || student.email || 'Unknown Student';
};

// Helper to attach hostel info to a list of fee records
const attachHostelInfo = async (feesList, instituteId) => {
    if (!feesList || feesList.length === 0 || !instituteId) return feesList;
    try {
        const studentIds = feesList
            .map(f => f.student?._id || f.student)
            .filter(Boolean);
        
        if (studentIds.length === 0) return feesList;

        const inst = await Institute.findById(instituteId).select('settings.features.bundleHostelInBaseFee settings.features.combinedCourseFees').lean();
        const isCombinedFeeMode = !!(inst?.settings?.features?.bundleHostelInBaseFee || inst?.settings?.features?.combinedCourseFees);

        const allotments = await HostelAllotment.find({
            institute: instituteId,
            student: { $in: studentIds },
            status: 'active',
            deletedAt: null
        }).select('student room block balanceAmount feeStatus').lean();

        const hostelMap = {};
        allotments.forEach(a => {
            hostelMap[a.student.toString()] = {
                balanceAmount: a.balanceAmount,
                feeStatus: a.feeStatus,
                isCombined: isCombinedFeeMode
            };
        });

        feesList.forEach(fee => {
            const studentId = fee.student?._id ? fee.student._id.toString() : fee.student?.toString();
            if (studentId && hostelMap[studentId]) {
                if (fee.student && typeof fee.student === 'object') {
                    if (typeof fee.student.toObject === 'function') {
                        fee.student = fee.student.toObject();
                    }
                    fee.student.hostelInfo = hostelMap[studentId];
                }
            }
        });
    } catch (err) {
        console.error("Failed to attach hostel info to fees:", err);
    }
    return feesList;
};

// Helper to validate dates
const parseValidDate = (dateString) => {
    if (!dateString) return null;
    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
        throw new Error(`Invalid date format provided: ${dateString}`);
    }
    return date;
};

/**
 * Resolve a payment date (or date-only YYYY-MM-DD from <input type="date">) without defaulting to 00:00 UTC (05:30 IST).
 */
export const resolvePaymentDate = (dateInput) => {
    const now = new Date();
    if (!dateInput) return now;
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
        const cleanDate = dateInput.trim();
        const ist = new Date(now.getTime() + 330 * 60_000);
        if (cleanDate === ist.toISOString().slice(0, 10)) {
            return now;
        }
        return new Date(`${cleanDate}T${ist.toISOString().slice(11, 19)}+05:30`);
    }
    const parsed = new Date(dateInput);
    return isNaN(parsed.getTime()) ? now : parsed;
};

// Helper to map a fee document to the unified result shape
const mapFeeToResult = (fee) => ({
    _id: fee._id,
    student: fee.student,
    batch: fee.batch,
    totalAmount: fee.totalAmount || 0,
    discount: fee.discount || { amount: 0 },
    extraCharges: fee.extraCharges || { amount: 0 },
    components: fee.components || [],
    session: fee.session,
    paidAmount: fee.paidAmount || 0,
    balanceAmount: fee.balanceAmount || 0,
    percentagePaid: calculatePercentage(fee.paidAmount || 0, fee.totalAmount || 0),
    hasFeeRecord: true,
    installments: fee.installments || [],
    status: fee.status
});

// Helper to apply percentage filter (< threshold)
const applyPercentageFilter = (results, percentage) => {
    if (!percentage || isNaN(percentage)) return results;
    const threshold = parseFloat(percentage);
    return results.filter(r => r.percentagePaid < threshold);
};

// Helper to safely calculate percentage
const calculatePercentage = (paid, total) => {
    if (!total || total <= 0) return 0;
    return (paid / total) * 100;
};

export class FeeService {
    static async createFeeStructure(data, actorId) {
        await connectDB();
        const { student, batch, totalAmount, installments, discount } = data;

        const User = (await import("@/models/User")).default;
        const Institute = (await import("@/models/Institute")).default;

        const instDoc = await Institute.findById(data.institute).select("settings.features");
        const isRteEnabled = !!instDoc?.settings?.features?.rteAndScholarship;

        let finalDiscount = discount || { amount: 0, reason: "" };

        if (isRteEnabled) {
            const studentDoc = await User.findById(student).select("rte scholarship");
            if (studentDoc) {
                if (studentDoc.rte?.isRte) {
                    finalDiscount = {
                        amount: totalAmount,
                        reason: "RTE Quota Waiver (100%)",
                        appliedBy: actorId,
                        appliedAt: new Date()
                    };
                } else if (studentDoc.scholarship?.hasScholarship) {
                    let scholarshipDiscount = 0;
                    if (studentDoc.scholarship.scholarshipType === 'percentage') {
                        scholarshipDiscount = (totalAmount * studentDoc.scholarship.scholarshipAmount) / 100;
                    } else {
                        scholarshipDiscount = studentDoc.scholarship.scholarshipAmount;
                    }
                    scholarshipDiscount = Math.min(scholarshipDiscount, totalAmount);
                    if (scholarshipDiscount > (discount?.amount || 0)) {
                        finalDiscount = {
                            amount: scholarshipDiscount,
                            reason: `Scholarship: ${studentDoc.scholarship.scholarshipName || "Approved Scheme"}`,
                            appliedBy: actorId,
                            appliedAt: new Date()
                        };
                    }
                }
            }
        }

        const finalExpected = totalAmount - (finalDiscount?.amount || 0);

        // Adjust installments to match the final expected amount
        let finalInstallments = installments;
        if (finalExpected <= 0.01) {
            finalInstallments = installments.map(i => ({
                ...i,
                amount: 0,
                status: 'waived'
            }));
        } else {
            const originalExpected = totalAmount - (discount?.amount || 0);
            if (originalExpected !== finalExpected && originalExpected > 0) {
                const ratio = finalExpected / originalExpected;
                finalInstallments = installments.map(i => ({
                    ...i,
                    amount: parseFloat((i.amount * ratio).toFixed(2)),
                    status: 'pending'
                }));
                // Adjust rounding on the last installment
                const installmentSum = finalInstallments.reduce((sum, i) => sum + i.amount, 0);
                const roundingDiff = finalExpected - installmentSum;
                if (roundingDiff !== 0) {
                    finalInstallments[finalInstallments.length - 1].amount += roundingDiff;
                }
            } else {
                finalInstallments = installments.map(i => ({
                    ...i,
                    status: 'pending'
                }));
            }
        }

        // Validation: Installments must match total
        const installmentSum = finalInstallments.reduce((sum, i) => sum + i.amount, 0);

        // Allow 1.0 difference for float logic, though pre-save is stricter
        if (Math.abs(installmentSum - finalExpected) > 1.0) {
            throw new Error(`Installment sum (${installmentSum}) does not match total payable (${finalExpected})`);
        }

        if (!data.institute) throw new Error("Institute context missing"); // Validate here if not checked before

        const batchDoc = await Batch.findById(batch).select('session');
        const session = batchDoc?.session;

        const fee = await FeeDb.create({
            student,
            batch,
            session,
            totalAmount,
            components: data.components || [],
            installments: finalInstallments,
            discount: finalDiscount.amount > 0 ? finalDiscount : undefined,
            status: finalExpected <= 0.01 ? 'paid' : 'not_started',
            institute: data.institute
        });

        await createAuditLog({
            actor: actorId,
            action: 'fee.create',
            resource: { type: 'Fee', id: fee._id },
            institute: data.institute,
            details: { student, batch, totalAmount }
        });

        return fee;
    }

    // Create fee from a preset with auto-generated installments
    static async createFeeFromPreset(data, actorId) {
        await connectDB();
        const { student, batch, preset, institute, session, numInstallments = 3 } = data;

        if (!preset) {
            throw new Error("Fee preset is required");
        }

        if (!batch || !student || !institute) {
            throw new Error("Student, batch, and institute are required");
        }

        const User = (await import("@/models/User")).default;
        const Institute = (await import("@/models/Institute")).default;

        // Fetch institute to check if features.rteAndScholarship is enabled
        const instDoc = await Institute.findById(institute).select("settings.features");
        const isRteEnabled = !!instDoc?.settings?.features?.rteAndScholarship;

        const totalAmount = preset.amount;
        let discount = { amount: 0, reason: "" };

        if (isRteEnabled) {
            const studentDoc = await User.findById(student).select("rte scholarship");
            if (studentDoc) {
                if (studentDoc.rte?.isRte) {
                    discount = {
                        amount: totalAmount,
                        reason: "RTE Quota Waiver (100%)",
                        appliedBy: actorId,
                        appliedAt: new Date()
                    };
                } else if (studentDoc.scholarship?.hasScholarship) {
                    let scholarshipDiscount = 0;
                    if (studentDoc.scholarship.scholarshipType === 'percentage') {
                        scholarshipDiscount = (totalAmount * studentDoc.scholarship.scholarshipAmount) / 100;
                    } else {
                        scholarshipDiscount = studentDoc.scholarship.scholarshipAmount;
                    }
                    scholarshipDiscount = Math.min(scholarshipDiscount, totalAmount);
                    discount = {
                        amount: scholarshipDiscount,
                        reason: `Scholarship: ${studentDoc.scholarship.scholarshipName || "Approved Scheme"}`,
                        appliedBy: actorId,
                        appliedAt: new Date()
                    };
                }
            }
        }

        const finalPayable = totalAmount - discount.amount;
        const installmentAmount = finalPayable / numInstallments;
        const today = new Date();
        const installments = [];

        // Create installments with due dates spread out
        for (let i = 0; i < numInstallments; i++) {
            const dueDate = new Date(today);
            dueDate.setMonth(dueDate.getMonth() + (i + 1)); // Due next month, then +2, +3, etc.
            
            installments.push({
                amount: parseFloat(installmentAmount.toFixed(2)),
                dueDate: dueDate,
                status: finalPayable <= 0.01 ? 'waived' : 'pending'
            });
        }

        // Adjust last installment to account for rounding
        if (finalPayable > 0) {
            const totalFromInstallments = installments.reduce((sum, i) => sum + i.amount, 0);
            const roundingDiff = finalPayable - totalFromInstallments;
            if (roundingDiff !== 0) {
                installments[installments.length - 1].amount += roundingDiff;
            }
        }

        const fee = await FeeDb.create({
            student,
            batch,
            totalAmount,
            installments,
            status: finalPayable <= 0.01 ? 'paid' : 'not_started',
            institute,
            session,
            feePreset: preset._id,
            discount: discount.amount > 0 ? discount : undefined
        });

        await createAuditLog({
            actor: actorId,
            action: 'fee.create',
            resource: { type: 'Fee', id: fee._id },
            institute: institute,
            details: { 
                student, 
                batch, 
                totalAmount,
                fromPreset: preset._id,
                reason: 'Auto-created from promotion'
            }
        });

        return fee;
    }

    // Create an arrear fee carried forward from a previous unpaid fee
    static async createCarryForwardFee(data, actorId) {
        await connectDB();
        const { student, batch, previousFee, institute, session } = data;

        if (!previousFee) {
            throw new Error("Previous fee is required to carry forward");
        }

        if (!batch || !student || !institute || !session) {
            throw new Error("Student, batch, institute, and session are required");
        }

        const carryAmount = previousFee.balanceAmount;
        if (carryAmount <= 0) {
            throw new Error("Previous fee has no unpaid balance to carry forward");
        }

        // Create a single installment for the arrear amount due immediately
        const installments = [{
            amount: parseFloat(carryAmount.toFixed(2)),
            dueDate: new Date(), // due immediately
            status: 'pending',
            notes: `Arrear carryforward of unpaid balance from previous session`
        }];

        const fee = await FeeDb.create({
            student,
            batch,
            totalAmount: carryAmount,
            installments,
            status: 'not_started',
            institute,
            session,
            feePreset: null, // Custom/Arrear fee
            carryForward: {
                isCarriedForward: true,
                fromFee: previousFee._id,
                fromSession: previousFee.session,
                fromBatch: previousFee.batch,
                note: `Unpaid balance of ₹${carryAmount.toLocaleString()} carried forward`
            }
        });

        // Cancel and discount the old fee record to resolve its balance
        const originalStatus = previousFee.status;
        
        // Convert any overdue installments to pending so they can be discounted/cleared by the pre-save hook
        if (previousFee.installments && previousFee.installments.length > 0) {
            previousFee.installments.forEach(inst => {
                if (inst.status === 'overdue') {
                    inst.status = 'pending';
                }
            });
        }

        // Apply a discount equal to the carryAmount to bring balance to 0
        previousFee.discount = {
            amount: (previousFee.discount?.amount || 0) + carryAmount,
            reason: `Carried forward to batch ${batch}`,
            appliedBy: actorId,
            appliedAt: new Date()
        };

        previousFee.status = 'cancelled';
        await previousFee.save();

        await createAuditLog({
            actor: actorId,
            action: 'fee.carry_forward',
            resource: { type: 'Fee', id: fee._id },
            institute: institute,
            details: {
                student,
                batch,
                totalAmount: carryAmount,
                fromFee: previousFee._id,
                fromBatch: previousFee.batch,
                originalStatus,
                reason: 'Arrear carryforward'
            }
        });

        return fee;
    }

    static async getFees(filters = {}) {
        await connectDB();
        const {
            page = 1,
            limit = 50,
            search = "",
            batch,
            status,
            student,
            institute,
            session,
            includeCancelled,
            discountOnly,
            semester
        } = filters;

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const query = { deletedAt: null };

        if (batch) query.batch = batch;
        if (status) query.status = status;
        if (student) query.student = student;
        if (institute) query.institute = institute;
        if (discountOnly) query['discount.amount'] = { $gt: 0 };

        // Session filtering
        if (session) {
            const batchQuery = { institute, session, deletedAt: null };
            const batchesInSession = await Batch.find(batchQuery).select('_id');
            const batchIds = batchesInSession.map(b => b._id);
            
            if (batch) {
                if (!batchIds.map(id => id.toString()).includes(batch.toString())) return { fees: [], total: 0 };
                query.batch = batch;
            } else {
                query.batch = { $in: batchIds };
            }
        }

        if (!includeCancelled && !status) {
            query.status = { $ne: 'cancelled' };
        }

        // Search Logic
        let populateOptions = {
            path: 'student',
            select: 'profile.firstName profile.lastName enrollmentNumber'
        };

        if (search) {
            const searchRegex = new RegExp(search, 'i');
            // We need to find student IDs that match the search first
            const students = await User.find({
                role: 'student',
                $or: [
                    { 'profile.firstName': searchRegex },
                    { 'profile.lastName': searchRegex },
                    { enrollmentNumber: searchRegex }
                ]
            }).select('_id');
            query.student = { $in: students.map(s => s._id) };
        }

        const total = await FeeDb.countDocuments(query);
        const fees = await FeeDb.find(query)
            .populate(populateOptions)
            .populate({ path: 'batch', select: 'name semester course', populate: { path: 'course', select: 'name code' } })
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(parseInt(limit));

        // If no filters are applied, we should still ideally show students without records
        // but for the main "unfiltered" view, we'll keep it as "Records Only" for performance 
        // unless includeAll is true. However, to help the user, I'll make getFeesWithStudents the default 
        // if institute is present.
        
        // Natural Sort for Sections (1A, 1B, 2A, 10A...)
        fees.sort((a, b) => {
            const batchA = a.batch?.name || "";
            const batchB = b.batch?.name || "";
            const nameCompare = batchA.localeCompare(batchB, undefined, { numeric: true, sensitivity: 'base' });
            
            if (nameCompare !== 0) return nameCompare;
            
            // If same batch, sort by student name
            const studentA = a.student?.profile?.firstName || "";
            const studentB = b.student?.profile?.firstName || "";
            return studentA.localeCompare(studentB);
        });

        await attachHostelInfo(fees, institute);
        return { fees, total, page: parseInt(page), totalPages: Math.ceil(total / limit) };
    }

    static async getFeeStats(filters = {}) {
        await connectDB();
        
        // RECONCILIATION: Ensure all paidAmount fields are in sync before calculating stats
        // This prevents discrepancies between Fee Ledger and Collection History
        await this.reconcilePaidAmounts(filters);
        
        const query = { deletedAt: null };
        if (filters.institute) query.institute = new mongoose.Types.ObjectId(filters.institute);
        if (filters.discountOnly) query['discount.amount'] = { $gt: 0 };
        
        // If a session is explicitly provided, filter by it.
        // Fall back to matching batches belonging to this session for robust support of manual fee profiles
        if (filters.session) {
            const batchQuery = { session: filters.session, deletedAt: null };
            if (filters.institute) batchQuery.institute = filters.institute;
            const batchIds = await Batch.find(batchQuery).distinct('_id');
            
            query.$or = [
                { session: new mongoose.Types.ObjectId(filters.session) },
                { batch: { $in: batchIds } }
            ];
        }
        
        if (filters.batch) query.batch = new mongoose.Types.ObjectId(filters.batch);
        if (filters.semester && !filters.batch) {
            const semNum = parseInt(filters.semester, 10);
            if (!isNaN(semNum)) {
                const semLookup = {
                    deletedAt: null,
                    semester: semNum,
                    ...(filters.course ? { $or: [{ course: filters.course }, { courseBundle: filters.course }] } : {})
                };
                if (filters.institute) semLookup.institute = filters.institute;
                const semBatchIds = await Batch.find(semLookup).distinct('_id');
                query.batch = { $in: semBatchIds };
            }
        }
        if (filters.course) {
            const batchLookup = { 
                $or: [{ course: filters.course }, { courseBundle: filters.course }], 
                deletedAt: null 
            };
            if (filters.institute) batchLookup.institute = filters.institute;
            const batchIds = await Batch.find(batchLookup).distinct('_id');
            query.batch = { $in: batchIds };
        }

        const stats = await FeeDb.aggregate([
            { $match: query },
            {
                $project: {
                    base: { $ifNull: ["$totalAmount", 0] },
                    discount: { 
                        $cond: [
                            { $isNumber: "$discount" }, 
                            "$discount", 
                            { $ifNull: ["$discount.amount", 0] }
                        ] 
                    },
                    extra: { 
                        $cond: [
                            { $isNumber: "$extraCharges" }, 
                            "$extraCharges", 
                            { $ifNull: ["$extraCharges.amount", 0] }
                        ] 
                    },
                    paid: { $ifNull: ["$paidAmount", 0] }
                }
            },
            {
                $group: {
                    _id: null,
                    totalGross: { $sum: "$base" }, // First tile: Raw Base Fee
                    totalDiscount: { $sum: "$discount" },
                    extraCharges: { $sum: "$extra" },
                    totalCollected: { $sum: "$paid" },
                    // Final tile: (Base + Extra) - (Discount + Paid)
                    totalPending: { 
                        $sum: { 
                            $subtract: [
                                { $add: ["$base", "$extra"] }, 
                                { $add: ["$discount", "$paid"] }
                            ] 
                        } 
                    }
                }
            }
        ]);

        return stats[0] || {
            totalGross: 0,
            totalDiscount: 0,
            extraCharges: 0,
            totalCollected: 0,
            totalPending: 0
        };
    }

    // RECONCILIATION METHOD: Fix stale paidAmount fields
    static async reconcilePaidAmounts(filters = {}) {
        await connectDB();
        
        const query = { deletedAt: null };
        if (filters.institute) query.institute = new mongoose.Types.ObjectId(filters.institute);
        if (filters.discountOnly) query['discount.amount'] = { $gt: 0 };
        
        if (filters.session) {
            const batchQuery = { session: filters.session, deletedAt: null };
            if (filters.institute) batchQuery.institute = filters.institute;
            const batchIds = await Batch.find(batchQuery).distinct('_id');
            
            query.$or = [
                { session: new mongoose.Types.ObjectId(filters.session) },
                { batch: { $in: batchIds } }
            ];
        }
        
        if (filters.batch) query.batch = new mongoose.Types.ObjectId(filters.batch);
        
        if (filters.course) {
            const batchLookup = { 
                $or: [{ course: filters.course }, { courseBundle: filters.course }], 
                deletedAt: null 
            };
            if (filters.institute) batchLookup.institute = filters.institute;
            const batchIds = await Batch.find(batchLookup).distinct('_id');
            query.batch = { $in: batchIds };
        }

        // Find all fees
        const fees = await FeeDb.find(query);
        
        let reconciled = 0;
        for (const fee of fees) {
            // Calculate correct paidAmount from installments
            const correctPaidAmount = (fee.installments || [])
                .filter(i => i.status === 'paid')
                .reduce((sum, i) => sum + i.amount, 0);
            
            // If it doesn't match the cached value, fix it
            if (Math.abs((fee.paidAmount || 0) - correctPaidAmount) > 0.01) {
                fee.paidAmount = correctPaidAmount;
                await fee.save();
                reconciled++;
            }
        }
        
        if (reconciled > 0) {
            console.log(`[Fee Reconciliation] Fixed ${reconciled} records with stale paidAmount values`);
        }
        
        return reconciled;
    }

    static async getFeesWithStudents(filters = {}) {
        await connectDB();
        const {
            page = 1,
            limit = 50,
            batch,
            institute,
            includeCancelled,
            course,
            session,
            discountOnly,
            semester
        } = filters;

        const skip = (parseInt(page) - 1) * parseInt(limit);

        // 1. Fetch fee documents
        const feeQuery = { deletedAt: null };
        if (batch) feeQuery.batch = batch;
        if (institute) feeQuery.institute = institute;
        if (!includeCancelled) feeQuery.status = { $ne: 'cancelled' };
        if (discountOnly) feeQuery['discount.amount'] = { $gt: 0 };
        if (semester) {
            const semNum = parseInt(semester, 10);
            if (!isNaN(semNum)) {
                const semBatchQuery = { deletedAt: null, semester: semNum };
                if (institute) semBatchQuery.institute = institute;
                if (course) semBatchQuery.$or = [{ course }, { courseBundle: course }];
                const semBatchIds = await Batch.find(semBatchQuery).distinct('_id');
                feeQuery.batch = { $in: semBatchIds };
            }
        }

        if (session) {
            const batchQuery = { session, deletedAt: null };
            if (institute) batchQuery.institute = institute;
            const batchIds = await Batch.find(batchQuery).distinct('_id');
            
            feeQuery.$or = [
                { session: new mongoose.Types.ObjectId(session) },
                { batch: { $in: batchIds } }
            ];
        }

        const fees = await FeeDb.find(feeQuery)
            .populate('student', 'profile.firstName profile.lastName enrollmentNumber')
            .populate({ path: 'batch', select: 'name semester course', populate: { path: 'course', select: 'name code' } })
            .sort({ createdAt: -1 });

        // 2. If no course/batch filter, return fees as-is (existing behavior)
        if (!filters.course && !filters.batch) {
            const mapped = fees.map(fee => mapFeeToResult(fee));
            return applyPercentageFilter(mapped, filters.percentage);
        }

        // 3. Find batches matching the course/institute/session filter
        const batchQuery = { deletedAt: null };
        if (filters.course) {
            batchQuery.$or = [
                { course: filters.course },
                { courseBundle: filters.course }
            ];
        }
        if (filters.batch) batchQuery._id = filters.batch;
        if (filters.semester) {
            const semNum = parseInt(filters.semester, 10);
            if (!isNaN(semNum)) batchQuery.semester = semNum;
        }
        if (filters.institute) batchQuery.institute = filters.institute;
        if (filters.session) batchQuery.session = filters.session;

        const batches = await Batch.find(batchQuery)
            .select('enrolledStudents name course courseBundle')
            .populate('course', 'fees.amount')
            .populate('courseBundle', 'bundlePrice');

        // 4. Collect all active enrolled student IDs across matching batches
        const studentBatchMap = {}; // studentId -> { batchId, batchName }
        for (const batch of batches) {
            for (const enrollment of (batch.enrolledStudents || [])) {
                if (enrollment.status === 'active') {
                    const sid = enrollment.student.toString();
                    studentBatchMap[sid] = {
                        batchId: batch._id,
                        batchName: batch.name,
                        batchFee: batch.course?.fees?.amount || batch.courseBundle?.bundlePrice || 0
                    };
                }
            }
        }

        // 5. Build a set of student IDs that already have fee records
        const studentsWithFees = new Set(fees.map(f => f.student?._id?.toString()).filter(Boolean));

        // 6. Map existing fee records
        const results = fees.map(fee => mapFeeToResult(fee));

        // 7. Add students without fee records
        const studentIdsWithoutFees = discountOnly 
            ? [] 
            : Object.keys(studentBatchMap).filter(sid => !studentsWithFees.has(sid));

        if (studentIdsWithoutFees.length > 0) {
            const students = await User.find({
                _id: { $in: studentIdsWithoutFees },
                role: 'student',
                deletedAt: null
            }).select('profile.firstName profile.lastName enrollmentNumber');

            for (const student of students) {
                const sid = student._id.toString();
                const info = studentBatchMap[sid];
                results.push({
                    _id: null,
                    student: {
                        _id: student._id,
                        profile: student.profile,
                        enrollmentNumber: student.enrollmentNumber
                    },
                    batch: {
                        _id: info.batchId,
                        name: info.batchName
                    },
                    totalAmount: info.batchFee || 0,
                    paidAmount: 0,
                    balanceAmount: info.batchFee || 0,
                    percentagePaid: 0,
                    hasFeeRecord: false,
                    installments: [],
                    status: 'not_started'
                });
            }
        }

        // 8. Attach hostel info
        await attachHostelInfo(results, institute);

        // 9. Apply percentage filter
        const finalResults = applyPercentageFilter(results, filters.percentage);
        
        // 9. Natural Sort for Sections (1A, 1B, 2A, 10A...)
        finalResults.sort((a, b) => {
            const batchA = a.batch?.name || "";
            const batchB = b.batch?.name || "";
            const nameCompare = batchA.localeCompare(batchB, undefined, { numeric: true, sensitivity: 'base' });
            
            if (nameCompare !== 0) return nameCompare;
            
            // If same batch, sort by student name
            const studentA = a.student?.profile?.firstName || "";
            const studentB = b.student?.profile?.firstName || "";
            return studentA.localeCompare(studentB);
        });

        // 10. Manual Pagination for this combined result
        const paginated = finalResults.slice(skip, skip + parseInt(limit));
        
        return { 
            fees: paginated, 
            total: finalResults.length, 
            page: parseInt(page), 
            totalPages: Math.ceil(finalResults.length / limit) 
        };
    }

    static async recordPayment(feeId, installmentId, paymentDetails, actorId) {
        await connectDB();
        const fee = await FeeDb.findById(feeId).populate('student').populate({
            path: 'batch',
            populate: { path: 'course' }
        });
        if (!fee) throw new Error("Fee record not found");

        // Self-heal: If fee was created with ₹0 (e.g. before course fee was configured)
        // and course fee is now configured, auto-synchronize totalAmount so payment succeeds.
        const currentCourseFee = fee.batch?.course?.fees?.amount;
        const paidCount = (fee.installments || []).filter(i => i.status === 'paid').length;
        if ((!fee.totalAmount || fee.totalAmount <= 0) && currentCourseFee > 0 && paidCount === 0) {
            console.log(`[FeeService] Self-healing zero fee for student ${fee.student?._id} to course fee: ₹${currentCourseFee}`);
            fee.totalAmount = currentCourseFee;
            fee.markModified('totalAmount');
        }

        let savedAmount = 0;
        let details = {};

        // 1. Direct Installment Payment
        if (installmentId) {
            let installment = fee.installments.id(installmentId);
            if (!installment) {
                installment = fee.installments.find(i => String(i._id) === String(installmentId));
            }
            // Fallback for edge cases or ephemeral client IDs: match pending installment by amount or next pending
            if (!installment && fee.installments && fee.installments.length > 0) {
                installment = fee.installments.find(i =>
                    (i.status === 'pending' || i.status === 'overdue') &&
                    Math.abs(i.amount - (parseFloat(paymentDetails.amount) || 0)) < 0.01
                ) || fee.installments.find(i => i.status === 'pending' || i.status === 'overdue');
            }

            if (!installment) throw new Error("Installment not found");
            if (installment.status === 'paid') throw new Error("Installment is already paid");

            const paidAt = resolvePaymentDate(paymentDetails.date);
            const receiptNumber = await generateReceiptNumber(fee.institute, paidAt);

            installment.status = 'paid';
            installment.paidDate = paidAt;
            installment.paymentMethod = paymentDetails.method;
            installment.transactionId = paymentDetails.transactionId;
            installment.receiptNumber = receiptNumber;
            installment.collectedBy = paymentDetails.collectedBy;
            installment.notes = paymentDetails.notes;

            if (paymentDetails.penaltyPaid !== undefined) {
                installment.penaltyPaid = parseFloat(paymentDetails.penaltyPaid) || 0;
                installment.penaltyStatus = installment.penaltyPaid > 0 ? 'paid' : 'none';
            }

            // If nextDueDate is provided, update the next pending installment's due date
            if (paymentDetails.nextDueDate) {
                const nextPending = fee.installments.find(i => String(i._id) !== String(installment._id) && (i.status === 'pending' || i.status === 'overdue'));
                if (nextPending) {
                    nextPending.dueDate = parseValidDate(paymentDetails.nextDueDate);
                }
            }

            // CRITICAL: Mark installments as modified to trigger pre-save hook recalculation
            fee.markModified('installments');

            savedAmount = installment.amount;
            details = {
                name: getStudentName(fee.student),
                installmentId: installment._id?.toString() || installmentId,
                receiptNumber,
                amount: savedAmount
            };
        }
        // 2. Ad-hoc Payment (Waterfall or New)
        else {
            const amountToPay = parseFloat(paymentDetails.amount);
            if (isNaN(amountToPay) || amountToPay <= 0) throw new Error("Invalid payment amount");

            savedAmount = amountToPay;

            // Simple logic for now: 
            // If No Installments -> Create Paid Installment + Recurring Pending if needed?
            // BUT Fee model enforces installSum == total.
            // Best approach: "Pay" implies fulfilling an obligation.

            // If we have 0 installments (Initial state):
            if (!fee.installments || fee.installments.length === 0) {
                const paidAt = resolvePaymentDate(paymentDetails.date);
                const receiptNumber = await generateReceiptNumber(fee.institute, paidAt);

                // Create one PAID installment for this amount
                fee.installments.push({
                    amount: amountToPay,
                    dueDate: paidAt,
                    status: 'paid',
                    paidDate: paidAt,
                    paymentMethod: paymentDetails.method,
                    transactionId: paymentDetails.transactionId,
                    receiptNumber,
                    collectedBy: paymentDetails.collectedBy,
                    notes: paymentDetails.notes
                });

                // And if there is remaining balance, create a pending installment for it?
                // Fee validation requires sum to match Total.
                // So yes, we MUST create the balance installment.
                const balance = fee.totalAmount - (fee.discount?.amount || 0) - amountToPay;
                if (balance > 0.1) {
                    fee.installments.push({
                        amount: balance,
                        dueDate: parseValidDate(paymentDetails.nextDueDate) || new Date(new Date().setMonth(new Date().getMonth() + 1)), // Use provided nextDueDate or Default 1 month later
                        status: 'pending'
                    });
                }
                // CRITICAL: Mark installments as modified to trigger pre-save hook recalculation
                fee.markModified('installments');
                details = {
                    name: getStudentName(fee.student),
                    type: 'ad-hoc',
                    receiptNumber,
                    amount: amountToPay,
                    balanceCreated: balance
                };
            }
            // If we HAVE installments -> Waterfall
            else {
                let remaining = amountToPay;
                const pendingInstallments = fee.installments.filter(i => i.status !== 'paid');

                if (pendingInstallments.length === 0) throw new Error("No pending installments to pay");

                const totalPending = pendingInstallments.reduce((sum, i) => sum + (i.amount || 0), 0);
                if (amountToPay > totalPending + 0.01) {
                    throw new Error(`Payment amount (₹${amountToPay.toLocaleString()}) exceeds the total outstanding balance of the fee (₹${totalPending.toLocaleString()}).`);
                }

                const paidAt = resolvePaymentDate(paymentDetails.date);
                const receiptNumber = await generateReceiptNumber(fee.institute, paidAt);

                // Apply a complete Waterfall Payment Algorithm across pending installments
                for (let i = 0; i < pendingInstallments.length; i++) {
                    if (remaining <= 0.01) break;
                    
                    const current = pendingInstallments[i];
                    
                    if (remaining >= current.amount - 0.01) {
                        // The remaining amount covers this entire installment (or extremely close to it)
                        const paidAmount = current.amount;
                        current.status = 'paid';
                        current.paidDate = paidAt;
                        current.paymentMethod = paymentDetails.method;
                        current.transactionId = paymentDetails.transactionId;
                        current.receiptNumber = receiptNumber;
                        current.collectedBy = paymentDetails.collectedBy;
                        current.notes = paymentDetails.notes;
                        
                        remaining -= paidAmount;
                    } else {
                        // Partial payment of this installment
                        // Split current into Paid (remaining) + Pending (current - remaining)
                        const originalAmount = current.amount;
                        const paidPart = Math.round(remaining * 100) / 100;
                        const balancePart = Math.round((originalAmount - remaining) * 100) / 100;
                        
                        // Update current to be the Balance (Pending)
                        current.amount = balancePart;
                        const nextDate = parseValidDate(paymentDetails.nextDueDate);
                        if (nextDate) {
                            current.dueDate = nextDate;
                        }
                        
                        // Insert new Paid installment BEFORE current
                        const idx = fee.installments.indexOf(current);
                        const newPaidInstallment = {
                            amount: paidPart,
                            dueDate: current.dueDate,
                            status: 'paid',
                            paidDate: paidAt,
                            paymentMethod: paymentDetails.method,
                            transactionId: paymentDetails.transactionId,
                            receiptNumber,
                            collectedBy: paymentDetails.collectedBy,
                            notes: paymentDetails.notes
                        };
                        
                        fee.installments.splice(idx, 0, newPaidInstallment);
                        remaining = 0;
                    }
                }
                
                // If there's still a remainder (overpaying the entire fee balance)
                if (remaining > 0.01) {
                    throw new Error(`Payment amount (₹${amountToPay.toLocaleString()}) exceeds the total outstanding balance of the fee (₹${(amountToPay - remaining).toLocaleString()}).`);
                }
                
                fee.markModified('installments');
                details = {
                    name: getStudentName(fee.student),
                    type: 'waterfall',
                    receiptNumber,
                    amount: amountToPay
                };
            }
        }

        // Save triggers the pre-save hook to recalculate totals/status
        try {
            await fee.save();
        } catch (saveErr) {
            if (saveErr.name === 'VersionError') {
                console.warn(`[FeeService] VersionError for fee ${feeId}. Checking if payment was already recorded concurrently...`);
                const freshFee = await FeeDb.findById(feeId).populate('student');
                if (freshFee) {
                    if (installmentId) {
                        const freshInst = freshFee.installments?.id?.(installmentId) || 
                                          freshFee.installments?.find(i => String(i._id) === String(installmentId));
                        if (freshInst && freshInst.status === 'paid') {
                            return freshFee;
                        }
                    } else {
                        const recentlyPaid = freshFee.installments?.some(i => 
                            i.status === 'paid' && 
                            Math.abs(i.amount - savedAmount) < 0.01 && 
                            i.paymentMethod === paymentDetails.method &&
                            (new Date() - new Date(i.paidDate)) < 15000
                        );
                        if (recentlyPaid) {
                            return freshFee;
                        }
                    }
                }
            }
            throw saveErr;
        }

        // 4. Update Collector Balance (if Person)
        if (paymentDetails.collectedBy) {
            try {
                const collector = await Collector.findOne({ 
                    name: paymentDetails.collectedBy, 
                    institute: fee.institute 
                });
                
                if (collector) {
                    collector.currentBalance = (collector.currentBalance || 0) + savedAmount;
                    await collector.save();
                }
            } catch (collErr) {
                console.error("Failed to update collector balance:", collErr);
                // We don't throw here to avoid failing the payment recording 
                // if just the collector balance update fails.
            }
        }

        await createAuditLog({
            actor: actorId,
            action: 'fee.payment',
            resource: { type: 'Fee', id: fee._id },
            institute: fee.institute,
            details
        });

        return fee;
    }

    /**
     * Revert / delete an individual paid installment payment entry.
     * Restores installment status to 'pending' (or 'overdue' if past dueDate),
     * clears payment fields, adds audit note stamp, decreases Collector.currentBalance,
     * and triggers pre-save hook to recalculate paidAmount, balanceAmount, & fee.status.
     */
    static async revertPayment(feeId, installmentId, reason, actorId) {
        await connectDB();
        const fee = await FeeDb.findById(feeId).populate('student').populate('batch');
        if (!fee) throw new Error("Fee record not found");

        let installment = fee.installments.id(installmentId);
        if (!installment) {
            installment = fee.installments.find(i => String(i._id) === String(installmentId));
        }

        if (!installment) throw new Error("Installment entry not found");
        if (installment.status !== 'paid') throw new Error("Only paid installments can be deleted/reverted");

        const revertedAmount = installment.amount;
        const previousPaymentMethod = installment.paymentMethod;
        const previousTransactionId = installment.transactionId;
        const previousReceiptNumber = installment.receiptNumber;
        const collectedBy = installment.collectedBy;
        const penaltyReverted = installment.penaltyPaid || 0;
        const previousPaidDate = installment.paidDate;

        // 1. Revert installment state
        const isPastDue = new Date(installment.dueDate) < new Date();
        installment.status = isPastDue ? 'overdue' : 'pending';
        installment.paidDate = undefined;
        installment.paymentMethod = undefined;
        installment.transactionId = undefined;
        installment.receiptNumber = undefined;
        installment.collectedBy = undefined;

        // Stamp audit note so history is preserved
        const revertTimestamp = new Date().toLocaleDateString('en-IN', {
            day: '2-digit', month: 'short', year: 'numeric'
        });
        const receiptNote = previousReceiptNumber ? ` / Receipt ${previousReceiptNumber}` : '';
        const revertStamp = `[Payment of ₹${revertedAmount.toLocaleString('en-IN')}${receiptNote} reverted on ${revertTimestamp}${reason ? `: ${reason}` : ''}]`;
        installment.notes = installment.notes ? `${installment.notes} | ${revertStamp}` : revertStamp;

        if (penaltyReverted > 0) {
            installment.penaltyPaid = 0;
            installment.penaltyStatus = 'pending';
        }

        // CRITICAL: Mark installments as modified so pre-save hook recalculates paidAmount, balanceAmount, & fee.status
        fee.markModified('installments');

        await fee.save();

        // 2. Reverse collector balance if collected by a collector
        if (collectedBy) {
            try {
                const collector = await Collector.findOne({
                    institute: fee.institute,
                    $or: [
                        { name: collectedBy },
                        ...(mongoose.Types.ObjectId.isValid(collectedBy) ? [{ _id: collectedBy }] : [])
                    ]
                });
                if (collector) {
                    collector.currentBalance = Math.max(0, (collector.currentBalance || 0) - revertedAmount);
                    await collector.save();
                }
            } catch (collErr) {
                console.error("Failed to reverse collector balance on payment revert:", collErr);
            }
        }

        // 3. Clear dashboard cache
        if (fee.institute) {
            clearDashboardCache(fee.institute.toString());
        }

        // 4. Record Audit Log
        await createAuditLog({
            actor: actorId,
            action: 'fee.payment.delete',
            resource: { type: 'Fee', id: fee._id },
            institute: fee.institute,
            details: {
                installmentId: installment._id?.toString() || installmentId,
                amount: revertedAmount,
                paymentMethod: previousPaymentMethod,
                transactionId: previousTransactionId,
                receiptNumber: previousReceiptNumber,
                collectedBy,
                paidDate: previousPaidDate,
                reason: reason || 'Manual fee entry deletion',
                student: fee.student?._id,
                studentName: getStudentName(fee.student)
            }
        });

        return fee;
    }

    static async updateDiscount(feeId, discountData, actorId) {
        await connectDB();
        const fee = await FeeDb.findById(feeId).populate('student').populate('batch');
        if (!fee) throw new Error("Fee record not found");

        const oldDiscount = fee.discount?.amount || 0;
        const amountValue = typeof discountData === 'object' ? discountData.amount : discountData;
        const newDiscount = parseFloat(amountValue) || 0;

        if (newDiscount < 0) {
            throw new Error("Discount amount cannot be negative.");
        }
        if (newDiscount > fee.totalAmount) {
            throw new Error("Discount cannot exceed the total fee amount.");
        }

        const discountDiff = newDiscount - oldDiscount;
        fee.discount = {
            amount: newDiscount,
            reason: typeof discountData === 'object' ? discountData.reason : (fee.discount?.reason || 'General Discount'),
            appliedBy: actorId,
            appliedAt: new Date()
        };

        // If we have installments, we MUST adjust them to match the new total
        if (fee.installments && fee.installments.length > 0) {
            const pendingInstallments = fee.installments.filter(i => i.status !== 'paid');

            if (pendingInstallments.length > 0) {
                // Cascade discount difference across all pending installments (last-first)
                let remaining = discountDiff;
                for (let i = pendingInstallments.length - 1; i >= 0 && remaining > 0; i--) {
                    const inst = pendingInstallments[i];
                    const deduction = Math.min(inst.amount, remaining);
                    inst.amount = inst.amount - deduction;
                    remaining -= deduction;
                }

                if (remaining > 0.01) {
                    throw new Error("Discount exceeds remaining pending installments total.");
                }

                // Remove any installments that were reduced to zero
                for (const inst of pendingInstallments) {
                    if (inst.amount < 0.01) {
                        fee.installments.pull(inst._id);
                    }
                }
            } else if (discountDiff !== 0) {
                throw new Error("Cannot change discount on a fully paid fee record.");
            }
        }

        await fee.save();

        return fee;
    }

    static async addExtraCharges(feeId, chargesData, actorId) {
        await connectDB();
        const fee = await FeeDb.findById(feeId).populate('student').populate('batch');
        if (!fee) throw new Error("Fee record not found");

        const amountValue = typeof chargesData === 'object' ? chargesData.amount : chargesData;
        const chargeAmount = parseFloat(amountValue) || 0;

        if (chargeAmount < 0) {
            throw new Error("Extra charge amount cannot be negative.");
        }

        if (chargeAmount === 0) {
            throw new Error("Extra charge amount must be greater than zero.");
        }

        // Cannot add extra charges to a fully paid or cancelled fee
        if (fee.status === 'paid') {
            throw new Error("Cannot add extra charges to a fully paid fee. Please contact support if needed.");
        }

        if (fee.status === 'cancelled') {
            throw new Error("Cannot add extra charges to a cancelled fee.");
        }

        fee.extraCharges = {
            amount: chargeAmount,
            reason: typeof chargesData === 'object' ? chargesData.reason : 'Extra Charge',
            appliedBy: actorId,
            appliedAt: new Date()
        };

        // Calculate the new final amount
        const newFinalAmount = fee.totalAmount - (fee.discount?.amount || 0) + chargeAmount;

        // If we have installments, add the charge to the last pending installment
        if (fee.installments && fee.installments.length > 0) {
            const pendingInstallments = fee.installments.filter(i => i.status !== 'paid');

            if (pendingInstallments.length > 0) {
                // Add charge to the last pending installment
                const lastPending = pendingInstallments[pendingInstallments.length - 1];
                lastPending.amount = lastPending.amount + chargeAmount;
                // Mark the array as modified so Mongoose detects the change
                fee.markModified('installments');
            } else {
                // All installments are paid, create a new pending installment
                fee.installments.push({
                    amount: chargeAmount,
                    dueDate: new Date(new Date().setDate(new Date().getDate() + 7)), // Due in 7 days
                    status: 'pending'
                });
            }
        } else {
            // No installments yet, create first one with the new final amount
            fee.installments = [{
                amount: newFinalAmount,
                dueDate: new Date(new Date().setDate(new Date().getDate() + 7)), // Due in 7 days
                status: 'pending'
            }];
        }

        await fee.save();

        await createAuditLog({
            actor: actorId,
            action: 'fee.extra_charges',
            resource: { type: 'Fee', id: fee._id },
            institute: fee.institute,
            details: {
                student: fee.student?._id,
                amount: chargeAmount,
                reason: typeof chargesData === 'object' ? chargesData.reason : 'Extra Charge'
            }
        });

        return fee;
    }

    static async updateInstallments(feeId, newInstallments, actorId) {
        await connectDB();
        const fee = await FeeDb.findById(feeId).populate('student').populate('batch');
        if (!fee) throw new Error("Fee record not found");

        // Validate that the sum of new installments matches the expected total
        const expectedTotal = fee.totalAmount - (fee.discount?.amount || 0) + (fee.extraCharges?.amount || 0);
        const installmentsTotal = newInstallments.reduce((sum, i) => sum + parseFloat(i.amount), 0);
        
        const EPSILON = 0.01;
        if (Math.abs(installmentsTotal - expectedTotal) > EPSILON) {
            throw new Error(`Installments total (₹${installmentsTotal.toFixed(2)}) must equal expected total (₹${expectedTotal.toFixed(2)})`);
        }

        // Replace the installments array
        fee.installments = newInstallments.map(i => ({
            amount: parseFloat(i.amount),
            dueDate: new Date(i.dueDate),
            status: i.status || 'pending',
            paidDate: i.paidDate ? new Date(i.paidDate) : undefined,
            paymentMethod: i.paymentMethod,
            transactionId: i.transactionId,
            collectedBy: i.collectedBy,
            notes: i.notes
        }));

        fee.markModified('installments');
        await fee.save();

        await createAuditLog({
            actor: actorId,
            action: 'fee.update',
            resource: { type: 'Fee', id: feeId },
            institute: fee.institute,
            details: {
                field: 'installments',
                count: newInstallments.length,
                total: expectedTotal
            }
        });

        return fee;
    }

    static async cancelFee(feeId, actorId) {
        await connectDB();
        const fee = await FeeDb.findById(feeId).populate('student');
        if (!fee) throw new Error("Fee record not found");

        if (fee.status === 'cancelled') {
            throw new Error("Fee record is already cancelled");
        }

        const previousTotal = fee.totalAmount;
        const paid = fee.paidAmount || 0;

        // Pro-rate totalAmount to match what was actually paid
        fee.totalAmount = paid;
        fee.balanceAmount = 0;

        // Waive all non-paid installments
        if (fee.installments && fee.installments.length > 0) {
            for (const inst of fee.installments) {
                if (inst.status !== 'paid') {
                    inst.status = 'waived';
                    inst.amount = 0;
                }
            }
        }

        fee.status = 'cancelled';

        await fee.save();

        await createAuditLog({
            actor: actorId,
            action: 'fee.cancel',
            resource: { type: 'Fee', id: fee._id },
            institute: fee.institute,
            details: {
                student: fee.student?._id,
                previousTotal,
                paidAmount: paid,
                reason: 'Student discontinued / dropout'
            }
        });

        return fee;
    }

    /**
     * Calculate total pending fee dues across tuition and transport for an individual student.
     * Used for no-dues verification prior to LC / TC issuance.
     */
    static async getStudentPendingDues(studentId, instituteId) {
        await connectDB();
        const Fee = (await import("../models/Fee.js")).default;

        const fees = await Fee.find({
            student: studentId,
            institute: instituteId,
            status: { $nin: ["paid", "cancelled"] },
            deletedAt: null
        });

        let totalPending = 0;
        const feeBreakdown = [];

        for (const f of fees) {
            const pending = (f.totalAmount || 0) - (f.paidAmount || 0);
            if (pending > 0.01) {
                totalPending += pending;
                feeBreakdown.push({
                    id: f._id,
                    title: "Class / Course Fee",
                    total: f.totalAmount,
                    paid: f.paidAmount,
                    pending
                });
            }
        }

        try {
            const TransportFee = (await import("../models/TransportFee.js")).default;
            const transportFees = await TransportFee.find({
                student: studentId,
                institute: instituteId,
                status: { $nin: ["paid", "cancelled"] },
                deletedAt: null
            });

            for (const tf of transportFees) {
                const total = tf.totalAmount || tf.amount || 0;
                const paid = tf.paidAmount || 0;
                const pending = total - paid;
                if (pending > 0.01) {
                    totalPending += pending;
                    feeBreakdown.push({
                        id: tf._id,
                        title: "Transport Fee",
                        total,
                        paid,
                        pending
                    });
                }
            }
        } catch (e) {
            // Transport module optional
        }

        return {
            hasDues: totalPending > 0.01,
            totalPending: Math.round(totalPending * 100) / 100,
            feeBreakdown
        };
    }
}
