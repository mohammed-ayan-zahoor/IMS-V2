"use client";

import { useState, useEffect, useRef, use, useCallback } from "react";
import { useRouter } from "next/navigation";
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths } from "date-fns";
import {
    User,
    Mail,
    Phone,
    MapPin,
    Calendar,
    BookOpen,
    CreditCard,
    ArrowLeft,
    Shield,
    CheckCircle,
    XCircle,
    Clock,
    AlertCircle,
    ChevronLeft,
    ChevronRight,
    Edit,
    Trash2,
    FileText,
    Percent,
    Tag,
    History,
    MessageSquare,
    Plus,
    Printer,
    MessageCircle,
    UserPlus,
    Lock,
    Eye,
    Download,
    UploadCloud,
    File,
    Bus,
    Route,
    Car,
    Hotel,
    BarChart2,
    Award,
    Camera,
    QrCode,
    GraduationCap,
    Layers,
    Building,
    MoreHorizontal,
    Hash,
    RotateCcw
} from "lucide-react";
import EnrollFaceModal from "@/components/users/EnrollFaceModal";
import IDCardQR from "@/components/users/IDCardQR";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Modal from "@/components/ui/Modal";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { useToast } from "@/contexts/ToastContext";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useAcademicSession } from "@/contexts/AcademicSessionContext";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";

export default function StudentDetailsPage({ params }) {
    const router = useRouter();
    const toast = useToast();
    const confirm = useConfirm();
    const { id } = use(params);
    const { data: session } = useSession();
    const { selectedSessionId, sessions } = useAcademicSession();
    const [studentData, setStudentData] = useState(null);
    const [liveInstitute, setLiveInstitute] = useState(null);

    useEffect(() => {
        fetch("/api/v1/institute")
            .then(res => res.json())
            .then(data => { if (data?.institute) setLiveInstitute(data.institute); })
            .catch(() => {});
    }, []);

    const activeInstituteType = liveInstitute?.type || studentData?.student?.institute?.type || session?.user?.institute?.type;
    const activeStructure = liveInstitute?.settings?.structure || studentData?.student?.institute?.settings?.structure || session?.user?.institute?.structure;
    const isClassBasedCollege = activeInstituteType === 'COLLEGE' && activeStructure === 'CLASS_BASED';
    const isVocational = activeInstituteType === 'VOCATIONAL';
    const isCollege = activeInstituteType === 'COLLEGE';
    const isSemesterCollege = isCollege && !isClassBasedCollege;
    const isSchool = activeInstituteType === 'SCHOOL' || (!isVocational && !isCollege && session?.user?.institute?.code === 'QUANTECH');
    const [isEnrollFaceOpen, setIsEnrollFaceOpen] = useState(false);
    const [isIDCardOpen, setIsIDCardOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState("profile");
    const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
    const actionMenuRef = useRef(null);

    useEffect(() => {
        function handleClickOutside(event) {
            if (actionMenuRef.current && !actionMenuRef.current.contains(event.target)) {
                setIsActionMenuOpen(false);
            }
        }
        if (isActionMenuOpen) {
            document.addEventListener("mousedown", handleClickOutside);
            return () => document.removeEventListener("mousedown", handleClickOutside);
        }
    }, [isActionMenuOpen]);

    const [transportRoutes, setTransportRoutes] = useState([]);
    const [transportVehicles, setTransportVehicles] = useState([]);
    const [transportPresets, setTransportPresets] = useState([]);
    const isTransportEnabled = session?.user?.institute?.type === 'SCHOOL' || session?.user?.institute?.features?.transport;
    const isHostelEnabled = session?.user?.institute?.features?.hostel;
    const isRteEnabled = !!session?.user?.institute?.features?.rteAndScholarship;
    const [curriculumSemTab, setCurriculumSemTab] = useState('CURRENT');


    // Enrollment Modal State
    const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
    const [courses, setCourses] = useState([]);
    const [courseBundles, setCourseBundles] = useState([]);
    const [selectedCourse, setSelectedCourse] = useState("");
    const [selectedBundle, setSelectedBundle] = useState("");
    const [courseBatches, setCourseBatches] = useState([]);
    const [selectedBatch, setSelectedBatch] = useState("");
    const [feePresets, setFeePresets] = useState([]);
    const [selectedPreset, setSelectedPreset] = useState("");

    // Payment Modal State
    const [isPayModalOpen, setIsPayModalOpen] = useState(false);
    const [selectedFee, setSelectedFee] = useState(null);
    const [paymentData, setPaymentData] = useState({
        amount: "",
        method: "cash",
        transactionId: "", // Renamed from reference
        notes: "",
        collectedBy: "",
        date: format(new Date(), "yyyy-MM-dd"),
        nextDueDate: "",
        installmentId: "" // Added installment selection
    });
    const [collectors, setCollectors] = useState([]);
    const [sendWhatsAppReceipt, setSendWhatsAppReceipt] = useState(true);

    // Installments Configuration State
    const [configureInstallments, setConfigureInstallments] = useState(false);
    const [numInstallments, setNumInstallments] = useState(3);
    const [installmentInterval, setInstallmentInterval] = useState("monthly");
    const [enrollmentInstallments, setEnrollmentInstallments] = useState([]);

    // Standalone Installments Modal State
    const [isInstallmentsModalOpen, setIsInstallmentsModalOpen] = useState(false);
    const [manageInstallmentsList, setManageInstallmentsList] = useState([]);
    const [isSavingInstallments, setIsSavingInstallments] = useState(false);

    // Timeline State
    const [timelineEvents, setTimelineEvents] = useState([]);
    const [timelineLoading, setTimelineLoading] = useState(false);
    const [isTimelineModalOpen, setIsTimelineModalOpen] = useState(false);
    const [editingTimelineEvent, setEditingTimelineEvent] = useState(null);
    const [timelineSubmitting, setTimelineSubmitting] = useState(false);
    const [timelineUploading, setTimelineUploading] = useState(false);
    const [timelineFormData, setTimelineFormData] = useState({
        title: "",
        description: "",
        category: "general",
        photoUrl: "",
        date: format(new Date(), "yyyy-MM-dd")
    });

    // Dynamic Equal Split Installments Generator
    const generateEqualInstallments = (totalAmount, count, interval) => {
        if (!totalAmount || count <= 0) return [];
        const baseAmount = Math.floor(totalAmount / count);
        const cents = totalAmount % count;
        const generated = [];
        const today = new Date();
        
        for (let i = 0; i < count; i++) {
            const dueDate = new Date(today);
            if (interval === 'monthly') {
                dueDate.setMonth(dueDate.getMonth() + (i + 1));
            } else if (interval === 'quarterly') {
                dueDate.setMonth(dueDate.getMonth() + (i + 1) * 3);
            } else {
                dueDate.setDate(dueDate.getDate() + (i + 1) * 15);
            }
            
            // Add cents to the first installment to avoid fractions
            const amount = i === 0 ? baseAmount + cents : baseAmount;
            
            generated.push({
                amount: amount.toString(),
                dueDate: format(dueDate, "yyyy-MM-dd")
            });
        }
        return generated;
    };

    // Calculate total enrollment fee amount dynamically
    const getEnrollmentTotalAmount = () => {
        if (selectedPreset) {
            const preset = feePresets.find(p => p._id === selectedPreset);
            if (preset) return preset.amount;
        }
        if (selectedBundle) {
            const bundle = courseBundles.find(b => b._id === selectedBundle);
            if (bundle) return bundle.bundlePrice || 0;
        }
        if (selectedCourse) {
            const course = courses.find(c => c._id === selectedCourse);
            if (course) return course.fees?.amount || 0;
        }
        return 0;
    };

    // Auto-generate installments when enrollment options or amounts change
    useEffect(() => {
        if (configureInstallments) {
            const total = getEnrollmentTotalAmount();
            const generated = generateEqualInstallments(total, numInstallments, installmentInterval);
            setEnrollmentInstallments(generated);
        } else {
            setEnrollmentInstallments([]);
        }
    }, [selectedPreset, selectedCourse, selectedBundle, configureInstallments, numInstallments, installmentInterval, courses, feePresets, courseBundles]);

    const handleEnrollmentInstallmentChange = (index, field, value) => {
        const updated = [...enrollmentInstallments];
        updated[index] = {
            ...updated[index],
            [field]: value
        };
        setEnrollmentInstallments(updated);
    };

    const handleManageInstallmentChange = (index, field, value) => {
        const updated = [...manageInstallmentsList];
        updated[index] = {
            ...updated[index],
            [field]: value
        };
        setManageInstallmentsList(updated);
    };

    const handleAddManageInstallment = () => {
        const today = new Date();
        const nextMonth = new Date(today);
        nextMonth.setMonth(today.getMonth() + 1);
        
        setManageInstallmentsList([
            ...manageInstallmentsList,
            {
                amount: 0,
                dueDate: format(nextMonth, "yyyy-MM-dd"),
                status: "pending"
            }
        ]);
    };

    const handleDeleteManageInstallment = (index) => {
        if (manageInstallmentsList[index].status === 'paid') {
            toast.error("Cannot delete a paid installment");
            return;
        }
        const updated = manageInstallmentsList.filter((_, i) => i !== index);
        setManageInstallmentsList(updated);
    };

    const handleGenerateManageInstallments = (count, interval) => {
        if (!selectedFee || count <= 0) return;
        
        // Keep paid installments
        const paidInsts = manageInstallmentsList.filter(i => i.status === 'paid');
        const paidSum = paidInsts.reduce((sum, i) => sum + i.amount, 0);
        
        // Remaining balance to split
        const finalExpected = selectedFee.totalAmount - (selectedFee.discount?.amount || 0) + (selectedFee.extraCharges?.amount || 0);
        const remaining = Math.max(0, finalExpected - paidSum);
        
        if (remaining <= 0) {
            toast.error("Fee is already fully paid by existing installments");
            return;
        }

        // Generate count equal splits
        const baseAmount = Math.floor(remaining / count);
        const cents = remaining % count;
        const generated = [];
        const today = new Date();

        for (let i = 0; i < count; i++) {
            const dueDate = new Date(today);
            if (interval === 'monthly') {
                dueDate.setMonth(dueDate.getMonth() + (i + 1));
            } else if (interval === 'quarterly') {
                dueDate.setMonth(dueDate.getMonth() + (i + 1) * 3);
            } else {
                dueDate.setDate(dueDate.getDate() + (i + 1) * 15);
            }
            
            const amount = i === 0 ? baseAmount + cents : baseAmount;
            generated.push({
                amount: amount,
                dueDate: format(dueDate, "yyyy-MM-dd"),
                status: "pending"
            });
        }

        // Combine paid + new pending
        setManageInstallmentsList([...paidInsts, ...generated]);
        toast.success(`Generated ${count} pending installments of ₹${baseAmount.toLocaleString()}!`);
    };

    const handleSaveInstallmentPlan = async (e) => {
        e.preventDefault();
        if (!selectedFee) return;

        const finalExpected = selectedFee.totalAmount - (selectedFee.discount?.amount || 0) + (selectedFee.extraCharges?.amount || 0);
        const currentSum = manageInstallmentsList.reduce((sum, inst) => sum + (parseFloat(inst.amount) || 0), 0);
        
        const EPSILON = 0.01;
        if (Math.abs(currentSum - finalExpected) > EPSILON) {
            toast.error(`Installments sum (₹${currentSum.toLocaleString()}) must equal expected total (₹${finalExpected.toLocaleString()})`);
            return;
        }

        try {
            setIsSavingInstallments(true);
            let feeId = selectedFee._id;

            // If this is an unbilled / imported student with no fee document yet, initialize it first
            if (feeId === "new") {
                const batchId = selectedFee.batch?._id || selectedFee.batch;
                if (!batchId) {
                    throw new Error("Batch information is missing to create fee record.");
                }

                const initRes = await fetch(`/api/v1/students/${id}/enroll`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ 
                        batchId,
                        customAmount: selectedFee.totalAmount
                    })
                });

                if (!initRes.ok) {
                    const err = await initRes.json();
                    throw new Error(err.error || "Failed to initialize fee record");
                }

                const initData = await initRes.json();
                feeId = initData.data?.fee?._id;

                if (!feeId) throw new Error("Fee record initialization failed to return ID");
            }

            const res = await fetch(`/api/v1/fees/${feeId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    installments: manageInstallmentsList.map(i => ({
                        amount: parseFloat(i.amount),
                        dueDate: i.dueDate,
                        status: i.status || 'pending',
                        paidDate: i.paidDate,
                        paymentMethod: i.paymentMethod,
                        transactionId: i.transactionId,
                        collectedBy: i.collectedBy,
                        notes: i.notes
                    }))
                })
            });

            if (res.ok) {
                setIsInstallmentsModalOpen(false);
                fetchStudentDetails();
                toast.success("Installment plan updated successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to update installment plan");
            }
        } catch (error) {
            toast.error("Failed to save installment plan");
        } finally {
            setIsSavingInstallments(false);
        }
    };

    const [isDeleting, setIsDeleting] = useState(false);
    const [isTogglingStatus, setIsTogglingStatus] = useState(false);
    const [deletingFeeId, setDeletingFeeId] = useState(null);
    const [isEnrolling, setIsEnrolling] = useState(false);
    const [isTransportPayment, setIsTransportPayment] = useState(false);
    const [isHostelPayment, setIsHostelPayment] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [formData, setFormData] = useState({
        guardianDetails: { name: "", relation: "", phone: "" },
        referredBy: "",
        rte: { isRte: false, rteDocumentUrl: "", rteDetails: "" },
        scholarship: { hasScholarship: false, scholarshipName: "", scholarshipAmount: 0, scholarshipType: "flat" },
        
        // Identity fields
        grNumber: "",
        studentIdUdise: "",
        aadharNumber: "",
        apaarId: "",
        penNumber: "",
        statsNo: "",

        // Parent fields
        fatherName: "",
        fatherPhone: "",
        fatherAadhar: "",
        motherName: "",
        motherPhone: "",
        motherAadhar: "",

        // Profile fields
        nationality: "Indian",
        motherTongue: "",
        religion: "",
        caste: "",
        subCaste: "",

        // Birth fields
        placeOfBirth: {
            city: "",
            taluka: "",
            district: "",
            state: "",
            country: "India"
        },

        // School history fields
        lastSchoolAttended: "",
        previousSchoolMarks: "",
        admissionDate: "",
        admissionStd: "",
        leavingDate: "",
        leavingReason: "",
        studyingSinceStandard: "",

        // Conduct fields
        progress: "Good",
        conduct: "Good",
        remarks: ""
    });

    // Issued Certificates State
    const [issuedCertificates, setIssuedCertificates] = useState([]);
    const [loadingCertificates, setLoadingCertificates] = useState(false);

    const fetchIssuedCertificates = useCallback(async () => {
        if (!id) return;
        try {
            setLoadingCertificates(true);
            const res = await fetch(`/api/v1/students/${id}/certificates`);
            if (res.ok) {
                const data = await res.json();
                setIssuedCertificates(data.certificates || []);
            }
        } catch (e) {
            console.error("Error fetching issued certificates:", e);
        } finally {
            setLoadingCertificates(false);
        }
    }, [id]);

    useEffect(() => {
        if (activeTab === "documents") {
            fetchIssuedCertificates();
        }
    }, [activeTab, fetchIssuedCertificates]);

    // Document Vault State
    const [isUploadingDoc, setIsUploadingDoc] = useState(false);
    const [uploadDocModalOpen, setUploadDocModalOpen] = useState(false);
    const [docFormData, setDocFormData] = useState({
        name: "",
        category: "Other",
        file: null,
        base64: ""
    });

    const handleDocFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (file.size > 10 * 1024 * 1024) { // 10MB limit for docs
            toast.error("File size must be less than 10MB");
            return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            setDocFormData({ ...docFormData, file, base64: reader.result });
        };
        reader.readAsDataURL(file);
    };

    const handleUploadDoc = async (e) => {
        e.preventDefault();
        if (!docFormData.base64) return toast.error("Please select a file");

        setIsUploadingDoc(true);
        try {
            const res = await fetch(`/api/v1/students/${id}/documents`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: docFormData.name || docFormData.file.name,
                    base64: docFormData.base64,
                    category: docFormData.category
                })
            });

            if (res.ok) {
                await fetchStudentDetails();
                setUploadDocModalOpen(false);
                setDocFormData({ name: "", category: "Other", file: null, base64: "" });
                toast.success("Document uploaded successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Upload failed");
            }
        } catch (error) {
            toast.error("An error occurred during upload");
        } finally {
            setIsUploadingDoc(false);
        }
    };

    const handleDeleteDoc = async (docId) => {
        if (await confirm({
            title: "Delete Document",
            message: "Are you sure you want to delete this document? This action cannot be undone.",
            confirmText: "Delete",
            variant: "danger"
        })) {
            try {
            const res = await fetch(`/api/v1/students/${id}/documents?docId=${docId}`, {
                method: "DELETE"
            });

            if (res.ok) {
                await fetchStudentDetails();
                toast.success("Document deleted");
            } else {
                const err = await res.json();
                toast.error(err.error || "Delete failed");
            }
        } catch (error) {
            toast.error("An error occurred");
        }
    }
};


    // Attendance State
    const [attendanceData, setAttendanceData] = useState([]);
    const [attendanceStats, setAttendanceStats] = useState(null);
    const [currentMonth, setCurrentMonth] = useState(new Date());
    const [followUps, setFollowUps] = useState([]);
    const [isFollowUpModalOpen, setIsFollowUpModalOpen] = useState(false);
    const [isSavingFollowUp, setIsSavingFollowUp] = useState(false);
    const [isResettingPassword, setIsResettingPassword] = useState(false);
    const [followUpFormData, setFollowUpFormData] = useState({
        method: "call",
        status: "pending",
        response: "",
        nextActionDate: ""
    });

    useEffect(() => {
        if (activeTab === "attendance") {
            fetchAttendance();
        } else if (activeTab === "follow-ups") {
            fetchFollowUps();
        } else if (activeTab === "timeline") {
            fetchTimeline();
        }
    }, [activeTab, currentMonth]);

    const fetchFollowUps = async () => {
        try {
            const sessionQuery = !isVocational && selectedSessionId ? `?session=${selectedSessionId}` : "";
            const res = await fetch(`/api/v1/students/${id}/follow-ups${sessionQuery}`);
            const data = await res.json();
            setFollowUps(data.followUps || []);
        } catch (error) {
            console.error("Failed to fetch follow-ups", error);
        }
    };

    const fetchTimeline = async () => {
        try {
            setTimelineLoading(true);
            const res = await fetch(`/api/v1/students/${id}/timeline`);
            if (res.ok) {
                const data = await res.json();
                setTimelineEvents(data.events || []);
            } else {
                toast.error("Failed to load timeline events");
            }
        } catch (error) {
            console.error("Failed to fetch timeline", error);
            toast.error("Failed to load timeline events");
        } finally {
            setTimelineLoading(false);
        }
    };

    const handleImageUploadTimeline = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            setTimelineUploading(true);
            const data = new FormData();
            data.append("file", file);
            data.append("fileType", "image");

            const res = await fetch("/api/v1/upload", {
                method: "POST",
                body: data
            });

            if (res.ok) {
                const result = await res.json();
                setTimelineFormData(prev => ({ ...prev, photoUrl: result.url }));
                toast.success("Image uploaded successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to upload image");
            }
        } catch (error) {
            console.error("Error uploading image:", error);
            toast.error("Image upload failed");
        } finally {
            setTimelineUploading(false);
        }
    };

    const handleApproveTimelineEvent = async (eventId) => {
        try {
            const res = await fetch(`/api/v1/students/${id}/timeline/${eventId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "approved" })
            });

            if (res.ok) {
                toast.success("Timeline event approved successfully!");
                fetchTimeline();
            } else {
                toast.error("Failed to approve timeline event");
            }
        } catch (error) {
            console.error("Error approving timeline event:", error);
            toast.error("Failed to approve timeline event");
        }
    };

    const handleDeleteTimelineEvent = async (eventId) => {
        if (!window.confirm("Are you sure you want to delete this timeline event?")) return;
        try {
            const res = await fetch(`/api/v1/students/${id}/timeline/${eventId}`, {
                method: "DELETE"
            });

            if (res.ok) {
                toast.success("Timeline event deleted successfully");
                fetchTimeline();
            } else {
                toast.error("Failed to delete timeline event");
            }
        } catch (error) {
            console.error("Error deleting timeline event:", error);
            toast.error("Failed to delete timeline event");
        }
    };

    const handleSubmitTimelineEvent = async (e) => {
        e.preventDefault();
        if (!timelineFormData.title || !timelineFormData.description) {
            toast.error("Title and Description are required");
            return;
        }

        try {
            setTimelineSubmitting(true);
            const url = editingTimelineEvent
                ? `/api/v1/students/${id}/timeline/${editingTimelineEvent._id}`
                : `/api/v1/students/${id}/timeline`;
            const method = editingTimelineEvent ? "PATCH" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(timelineFormData)
            });

            if (res.ok) {
                toast.success(editingTimelineEvent ? "Event updated successfully" : "Event logged successfully");
                setIsTimelineModalOpen(false);
                fetchTimeline();
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to save timeline event");
            }
        } catch (error) {
            console.error("Error submitting timeline event:", error);
            toast.error("Failed to save timeline event");
        } finally {
            setTimelineSubmitting(false);
        }
    };

    const handleAddFollowUp = async (e) => {
        e.preventDefault();
        try {
            setIsSavingFollowUp(true);
            const res = await fetch(`/api/v1/students/${id}/follow-ups`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...followUpFormData,
                    session: !isVocational ? selectedSessionId : null
                })
            });

            if (res.ok) {
                setIsFollowUpModalOpen(false);
                setFollowUpFormData({ method: "call", status: "pending", response: "", nextActionDate: "" });
                fetchFollowUps();
                toast.success("Follow-up logged successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to log follow-up");
            }
        } catch (error) {
            toast.error("An error occurred");
        } finally {
            setIsSavingFollowUp(false);
        }
    };
    useEffect(() => {
        if (activeTab === "attendance") {
            fetchAttendance();
        }
    }, [activeTab, currentMonth]);

    const fetchAttendance = async () => {
        try {
            const month = currentMonth.getMonth() + 1;
            const year = currentMonth.getFullYear();
            const sessionQuery = !isVocational && selectedSessionId ? `&session=${selectedSessionId}` : "";
            const res = await fetch(`/api/v1/attendance/students/${id}?month=${month}&year=${year}${sessionQuery}`);
            const data = await res.json();
            setAttendanceData(data.attendance || []);
            setAttendanceStats(data.stats || null);
        } catch (error) {
            console.error("Failed to fetch attendance", error);
        }
    };

    const handleMonthChange = (direction) => {
        setCurrentMonth(prev => {
            const newDate = new Date(prev);
            newDate.setMonth(prev.getMonth() + direction);
            return newDate;
        });
    };

    useEffect(() => {
        if (isEnrollModalOpen) {
            fetchCourses();
        } else if (isEditModalOpen && courses.length === 0) {
            fetchCourses();
        }
    }, [isEnrollModalOpen, isEditModalOpen]);

    useEffect(() => {
        if (selectedCourse) {
            fetchBatchesForCourse(selectedCourse);
            fetchPresetsForCourse(selectedCourse);
        } else {
            setCourseBatches([]);
            setFeePresets([]);
        }
        setSelectedPreset("");
    }, [selectedCourse]);

    const fetchPresetsForCourse = async (courseId) => {
        try {
            const res = await fetch(`/api/v1/fee-presets?courseId=${courseId}`);
            if (res.ok) {
                const data = await res.json();
                setFeePresets(data.presets || []);
            }
        } catch (error) {
            console.error("Failed to fetch presets", error);
        }
    };

    const fetchStudentDetails = async () => {
        try {
            setLoading(true);
            const res = await fetch(`/api/v1/students/${id}`);
            if (!res.ok) throw new Error("Failed to fetch student");
            const data = await res.json();
            setStudentData(data);

            // Populate form data for editing with normalized address
            if (data.student) {
                const defaultAddress = { street: "", city: "", state: "", pincode: "" };
                const primaryBatch = data.batches?.[0];
                const defaultBatchName = primaryBatch 
                    ? (primaryBatch.semester ? `Semester ${primaryBatch.semester} - ${primaryBatch.name}` : primaryBatch.name)
                    : "";
                const defaultCourseId = data.student.admissionStd || primaryBatch?.course?._id || primaryBatch?.course || "";

                setFormData({
                    email: data.student.email,
                    profile: {
                        ...data.student.profile,
                        dateOfBirth: data.student.profile?.dateOfBirth ? format(new Date(data.student.profile.dateOfBirth), "yyyy-MM-dd") : "",
                        address: { ...defaultAddress, ...(data.student.profile?.address || {}) },
                        avatar: data.student.profile?.avatar || ""
                    },
                    guardianDetails: data.student.guardianDetails || { name: "", relation: "", phone: "" },
                    referredBy: data.student.referredBy || "",
                    rte: data.student.rte || { isRte: false, rteDocumentUrl: "", rteDetails: "" },
                    scholarship: data.student.scholarship || { hasScholarship: false, scholarshipName: "", scholarshipAmount: 0, scholarshipType: "flat" },
                    
                    // Metadata fields
                    grNumber: data.student.grNumber || "",
                    studentIdUdise: data.student.studentIdUdise || "",
                    aadharNumber: data.student.aadharNumber || "",
                    apaarId: data.student.apaarId || "",
                    penNumber: data.student.penNumber || "",
                    statsNo: data.student.statsNo || "",
                    fatherName: data.student.fatherName || "",
                    fatherPhone: data.student.fatherPhone || "",
                    fatherAadhar: data.student.fatherAadhar || "",
                    motherName: data.student.motherName || "",
                    motherPhone: data.student.motherPhone || "",
                    motherAadhar: data.student.motherAadhar || "",
                    nationality: data.student.nationality || "Indian",
                    motherTongue: data.student.motherTongue || "",
                    religion: data.student.religion || "",
                    caste: data.student.caste || "",
                    subCaste: data.student.subCaste || "",
                    placeOfBirth: {
                        city: data.student.placeOfBirth?.city || "",
                        taluka: data.student.placeOfBirth?.taluka || "",
                        district: data.student.placeOfBirth?.district || "",
                        state: data.student.placeOfBirth?.state || "",
                        country: data.student.placeOfBirth?.country || "India"
                    },
                    lastSchoolAttended: data.student.lastSchoolAttended || "",
                    previousSchoolMarks: data.student.previousSchoolMarks || "",
                    admissionDate: data.student.admissionDate ? format(new Date(data.student.admissionDate), "yyyy-MM-dd") : "",
                    admissionStd: defaultCourseId,
                    leavingDate: data.student.leavingDate ? format(new Date(data.student.leavingDate), "yyyy-MM-dd") : "",
                    leavingReason: data.student.leavingReason || "",
                    studyingSinceStandard: data.student.studyingSinceStandard || defaultBatchName,
                    progress: data.student.progress || "Good",
                    conduct: data.student.conduct || "Good",
                    remarks: data.student.remarks || "",
                    transport: {
                        isAvailing: data.student.transport?.isAvailing || false,
                        route: data.student.transport?.route || "",
                        vehicle: data.student.transport?.vehicle || "",
                        pickupStop: data.student.transport?.pickupStop || "",
                        preset: data.student.transport?.preset || "",
                        maxCycles: data.student.transport?.maxCycles || "",
                        initializeForSession: false
                    }
                });
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStudentDetails();
        fetchCourses();
        if (isTransportEnabled) fetchTransportData();
        const controller = new AbortController();
        fetchCollectors(controller.signal);
        return () => controller.abort();
    }, [id, isTransportEnabled]);

    const fetchTransportData = async () => {
        try {
            const [rRes, vRes, pRes] = await Promise.all([
                fetch("/api/v1/transport/routes"),
                fetch("/api/v1/transport/vehicles"),
                fetch("/api/v1/transport/fee-presets")
            ]);
            const [rData, vData, pData] = await Promise.all([rRes.json(), vRes.json(), pRes.json()]);
            setTransportRoutes(rData.routes || []);
            setTransportVehicles(vData.vehicles || []);
            setTransportPresets(pData.presets || []);
        } catch (error) {
            console.error("Failed to fetch transport data:", error);
        }
    };

    const getStoredDefaultCollector = useCallback((collectorsList) => {
        if (!collectorsList || collectorsList.length === 0) return "";
        const instId = studentData?.student?.institute?._id || studentData?.student?.institute || session?.user?.institute?.id || session?.user?.institute?._id || "";
        const userId = session?.user?.id || "";
        if (instId && userId && typeof window !== "undefined") {
            try {
                const saved = localStorage.getItem(`ims_default_collector_${instId}_${userId}`);
                if (saved && collectorsList.some(c => c.name === saved)) {
                    return saved;
                }
            } catch (_) {}
        }
        const match = collectorsList.find(c => 
            (c.email && session?.user?.email && c.email.trim().toLowerCase() === session.user.email.trim().toLowerCase()) ||
            (c.name && session?.user?.name && c.name.trim().toLowerCase() === session.user.name.trim().toLowerCase())
        );
        return match?.name || "";
    }, [studentData?.student?.institute, session?.user?.institute?.id, session?.user?.institute?._id, session?.user?.id, session?.user?.email, session?.user?.name]);

    const handleCollectorChange = (collectorName) => {
        setPaymentData(prev => ({ ...prev, collectedBy: collectorName }));
        const instId = studentData?.student?.institute?._id || studentData?.student?.institute || session?.user?.institute?.id || session?.user?.institute?._id || "";
        const userId = session?.user?.id || "";
        if (collectorName && instId && userId && typeof window !== "undefined") {
            try {
                localStorage.setItem(`ims_default_collector_${instId}_${userId}`, collectorName);
            } catch (_) {}
        }
    };

    const fetchCollectors = async (signal) => {
        try {
            const res = await fetch("/api/v1/collectors", {
                signal: signal || AbortSignal.timeout(10000)
            });
            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                throw new Error(errorData.error || `Failed to fetch collectors (${res.status})`);
            }
            const data = await res.json();
            if (signal?.aborted) return;
            const fetchedCollectors = data.collectors || [];
            setCollectors(fetchedCollectors);

            // Auto-select logged-in user collector if not chosen yet
            setPaymentData(prev => {
                if (prev.collectedBy) return prev;
                return { ...prev, collectedBy: getStoredDefaultCollector(fetchedCollectors) };
            });
        } catch (error) {
            if (error.name === 'AbortError') return;
            console.error("Failed to fetch collectors", error);
            toast.error(error.message || "Failed to load fee collectors");
        }
    };

    const fetchCourses = async () => {
        try {
            const instId = studentData?.student?.institute?._id || studentData?.student?.institute || session?.user?.institute?.id || session?.user?.institute?._id || "";
            const instQuery = instId ? `?instituteId=${instId}` : "";

            const res = await fetch(`/api/v1/courses${instQuery}`);
            const data = await res.json();
            setCourses(data.courses || []);

            const currentInstType = studentData?.student?.institute?.type || session?.user?.institute?.type;
            const isCurrentSchool = currentInstType === 'SCHOOL' || (!currentInstType && session?.user?.institute?.code === 'QUANTECH');

            if (!isCurrentSchool) {
                const bRes = await fetch(`/api/v1/course-bundles${instQuery}`);
                if (bRes.ok) {
                    const bData = await bRes.json();
                    setCourseBundles(bData.bundles || []);
                }
            }
        } catch (error) {
            console.error("Failed to fetch courses or bundles", error);
        }
    };

    const fetchBatchesForCourse = async (courseId) => {
        try {
            const res = await fetch(`/api/v1/batches?courseId=${courseId}`);
            const data = await res.json();
            let fetchedBatches = data.batches || [];
            
            // For schools, only show batches in the active session (or legacy batches with no session)
            if (!isVocational && selectedSessionId) {
                fetchedBatches = fetchedBatches.filter(b => 
                    b.session?._id === selectedSessionId || 
                    b.session === selectedSessionId || 
                    !b.session
                );
            }
            
            setCourseBatches(fetchedBatches);
        } catch (error) {
            console.error("Failed to fetch batches", error);
        }
    };

    const fetchBatchesForBundle = async (bundleId) => {
        try {
            const res = await fetch(`/api/v1/batches?courseBundleId=${bundleId}`);
            const data = await res.json();
            setCourseBatches(data.batches || []);
        } catch (error) {
            console.error("Failed to fetch bundle batches", error);
        }
    };

    const handleEnrollStudent = async (e) => {
        e.preventDefault();
        if (!selectedBatch) return;

        try {
            setIsEnrolling(true);
            const preset = feePresets.find(p => p._id === selectedPreset);
            const bundle = courseBundles.find(b => b._id === selectedBundle);
            let totalAmount = 0;
            if (preset) {
                totalAmount = preset.amount;
            } else if (bundle) {
                totalAmount = bundle.bundlePrice;
            } else {
                totalAmount = courses.find(c => c._id === selectedCourse)?.fees?.amount || 0;
            }

            if (configureInstallments) {
                const sum = enrollmentInstallments.reduce((acc, inst) => acc + (parseFloat(inst.amount) || 0), 0);
                const EPSILON = 0.01;
                if (Math.abs(sum - totalAmount) > EPSILON) {
                    toast.error(`Installment sum (₹${sum.toLocaleString()}) must equal total fee (₹${totalAmount.toLocaleString()})`);
                    return;
                }
            }

            const res = await fetch(`/api/v1/students/${id}/enroll`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ 
                    batchId: selectedBatch,
                    customAmount: preset ? preset.amount : (bundle ? bundle.bundlePrice : null),
                    presetId: selectedPreset || null,
                    courseBundleId: selectedBundle || null,
                    installments: configureInstallments ? enrollmentInstallments.map(i => ({
                        amount: parseFloat(i.amount),
                        dueDate: i.dueDate
                    })) : null
                })
            });

            if (res.ok) {
                setIsEnrollModalOpen(false);
                setSelectedBatch("");
                setSelectedCourse("");
                setSelectedBundle("");
                setConfigureInstallments(false);
                setEnrollmentInstallments([]);
                fetchStudentDetails();
                toast.success("Student enrolled successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to enroll student");
            }
        } catch (error) {
            toast.error("Enrollment failed");
        } finally {
            setIsEnrolling(false);
        }
    };

    const handleUnenrollStudent = async (batchId, batchName) => {
        if (await confirm({
            title: "Unenroll Student?",
            message: `Are you sure you want to remove this student from batch "${batchName}"? WARNING: This will DELETE all fee records and payment history associated with this batch.`,
            type: "danger"
        })) {
            try {
                const res = await fetch(`/api/v1/students/${id}/enroll?batchId=${batchId}`, {
                    method: "DELETE"
                });

                if (res.ok) {
                    toast.success("Student unenrolled successfully");
                    fetchStudentDetails();
                } else {
                    const err = await res.json();
                    toast.error(err.error || "Failed to unenroll student");
                }
            } catch (error) {
                console.error("Unenroll error:", error);
                toast.error("Failed to unenroll student");
            }
        }
    };

    const handleDeleteFee = async (feeId, amountPaid) => {
        if (deletingFeeId) return;

        const paid = amountPaid ?? 0;
        const warning = paid > 0
            ? `WARNING: This fee has a paid amount of ₹${paid}. Deleting it will remove this financial record forever.`
            : "Are you sure you want to delete this fee record?";

        if (await confirm({
            title: "Delete Fee Record?",
            message: warning,
            type: "danger"
        })) {
            try {
                setDeletingFeeId(feeId);
                const res = await fetch(`/api/v1/fees/${feeId}`, { method: "DELETE" });
                if (res.ok) {
                    toast.success("Fee record deleted");
                    fetchStudentDetails();
                } else {
                    const err = await res.json();
                    toast.error(err.error || "Failed to delete fee");
                }
            } catch (error) {
                toast.error("Failed to delete fee");
            } finally {
                setDeletingFeeId(null);
            }
        }
    };

    const handleDeleteTransportFee = async (feeId, amountPaid) => {
        const paid = amountPaid ?? 0;
        const warning = paid > 0
            ? `WARNING: This transport fee has payments of ₹${paid}. Deleting it will cancel the student's transport service and remove financial history.`
            : "Are you sure you want to cancel the transport service and delete this fee record?";

        if (await confirm({
            title: "Cancel Transport Service?",
            message: warning,
            type: "danger"
        })) {
            try {
                const res = await fetch(`/api/v1/transport/fees/${feeId}`, { method: "DELETE" });
                if (res.ok) {
                    toast.success("Transport service cancelled and fee deleted");
                    fetchStudentDetails();
                } else {
                    const err = await res.json();
                    toast.error(err.error || "Failed to cancel service");
                }
            } catch (error) {
                toast.error("An error occurred while deleting transport fee");
            }
        }
    };

    const openPaymentModal = (fee) => {
        setIsTransportPayment(false);
        setIsHostelPayment(false);
        setSelectedFee(fee);
        
        // Find next pending installment
        const nextPending = fee?.installments?.find(i => i.status === 'pending');
        const defaultCollector = getStoredDefaultCollector(collectors);
        
        setPaymentData({
            amount: nextPending 
                ? nextPending.amount.toString() 
                : (fee.totalAmount - (fee.paidAmount || 0)).toString(),
            method: "cash",
            transactionId: "",
            notes: "",
            collectedBy: defaultCollector,
            date: format(new Date(), "yyyy-MM-dd"),
            nextDueDate: "",
            installmentId: nextPending ? nextPending._id : "adhoc"
        });
        setIsPayModalOpen(true);
    };
 
    const openTransportPaymentModal = (fee) => {
        setIsTransportPayment(true);
        setIsHostelPayment(false);
        setSelectedFee(fee);
        
        // Find next pending installment if any
        const nextPending = fee?.installments?.find(i => i.status === 'pending');
        const defaultCollector = getStoredDefaultCollector(collectors);
        
        setPaymentData({
            amount: nextPending 
                ? nextPending.amount.toString() 
                : (fee.totalAmount - (fee.paidAmount || 0)).toString(),
            method: "cash",
            transactionId: "",
            notes: "",
            collectedBy: defaultCollector,
            date: format(new Date(), "yyyy-MM-dd"),
            nextDueDate: "",
            installmentId: nextPending ? nextPending._id : "adhoc"
        });
        setIsPayModalOpen(true);
    };

    const openHostelPaymentModal = (fee) => {
        setIsTransportPayment(false);
        setIsHostelPayment(true);
        setSelectedFee(fee);
        
        // Find next pending or overdue installment if any
        const nextPending = fee?.installments?.find(i => i.status === 'pending' || i.status === 'overdue');
        const defaultCollector = getStoredDefaultCollector(collectors);
        
        setPaymentData({
            amount: nextPending 
                ? nextPending.amount.toString() 
                : (fee.balanceAmount || 0).toString(),
            method: "cash",
            transactionId: "",
            notes: "",
            collectedBy: defaultCollector,
            date: format(new Date(), "yyyy-MM-dd"),
            nextDueDate: "",
            installmentId: nextPending ? nextPending._id : "adhoc"
        });
        setIsPayModalOpen(true);
    };

    const [isRecordingPayment, setIsRecordingPayment] = useState(false);
    const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
    const [discountData, setDiscountData] = useState({ amount: "", reason: "" });
    const [isApplyingDiscount, setIsApplyingDiscount] = useState(false);

    const [isExtraChargesModalOpen, setIsExtraChargesModalOpen] = useState(false);
    const [extraChargesData, setExtraChargesData] = useState({ amount: "", reason: "" });
    const [isApplyingExtraCharges, setIsApplyingExtraCharges] = useState(false);

    // Revert / Delete Fee Payment Modal State
    const [revertPaymentModal, setRevertPaymentModal] = useState({
        isOpen: false,
        fee: null,
        installment: null,
        installmentIndex: null,
        reason: "",
        isSubmitting: false
    });

    const openRevertPaymentModal = (fee, installment, index) => {
        setRevertPaymentModal({
            isOpen: true,
            fee,
            installment,
            installmentIndex: index,
            reason: "",
            isSubmitting: false
        });
    };

    const handleConfirmRevertPayment = async () => {
        if (!revertPaymentModal.fee || !revertPaymentModal.installment) return;

        setRevertPaymentModal(prev => ({ ...prev, isSubmitting: true }));
        try {
            const feeId = revertPaymentModal.fee._id;
            const installmentId = revertPaymentModal.installment._id;

            const res = await fetch(`/api/v1/fees/${feeId}/payment`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    installmentId,
                    reason: revertPaymentModal.reason?.trim() || "Manual payment deletion"
                })
            });

            const data = await res.json();

            if (res.ok) {
                if (data.pending) {
                    toast.info(data.message || "Payment deletion submitted for Master Admin approval");
                } else {
                    toast.success(data.message || "Fee payment entry deleted successfully");
                }
                setRevertPaymentModal({ isOpen: false, fee: null, installment: null, installmentIndex: null, reason: "", isSubmitting: false });
                await fetchStudentDetails();
            } else {
                toast.error(data.error || "Failed to delete fee payment entry");
                setRevertPaymentModal(prev => ({ ...prev, isSubmitting: false }));
            }
        } catch (err) {
            console.error("Error reverting fee payment:", err);
            toast.error("An error occurred while deleting payment entry");
            setRevertPaymentModal(prev => ({ ...prev, isSubmitting: false }));
        }
    };

    const handleApplyDiscount = async (e) => {
        e.preventDefault();
        if (!selectedFee) return;

        const amount = parseFloat(discountData.amount);
        if (isNaN(amount) || amount <= 0 || !Number.isFinite(amount)) {
            toast.error("Please enter a valid discount amount greater than zero.");
            return;
        }

        const paidAmount = selectedFee.paidAmount || 0;
        const totalAmount = selectedFee.totalAmount || 0;
        const maxAllowedDiscount = totalAmount - paidAmount;

        if (amount > maxAllowedDiscount) {
            toast.error(`Discount cannot exceed the remaining balance of ₹${maxAllowedDiscount.toLocaleString()}.`);
            return;
        }

        try {
            setIsApplyingDiscount(true);
            let feeId = selectedFee._id;

            // If this is an unbilled / imported student with no fee document yet, initialize it first
            if (feeId === "new") {
                const batchId = selectedFee.batch?._id || selectedFee.batch;
                if (!batchId) {
                    throw new Error("Batch information is missing to create fee record.");
                }

                const initRes = await fetch(`/api/v1/students/${id}/enroll`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ 
                        batchId,
                        customAmount: selectedFee.totalAmount
                    })
                });

                if (!initRes.ok) {
                    const err = await initRes.json();
                    throw new Error(err.error || "Failed to initialize fee record");
                }

                const initData = await initRes.json();
                feeId = initData.data?.fee?._id;

                if (!feeId) throw new Error("Fee record initialization failed to return ID");
            }

            const res = await fetch(`/api/v1/fees/${feeId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    discount: {
                        amount: amount,
                        reason: discountData.reason
                    }
                })
            });

            if (res.status === 202) {
                const data = await res.json();
                setIsDiscountModalOpen(false);
                toast.info(data.message || "Discount sent to Master Admin for approval.");
            } else if (res.ok) {
                setIsDiscountModalOpen(false);
                fetchStudentDetails();
                toast.success("Discount applied successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to apply discount");
            }
        } catch (error) {
            console.error("Discount error:", error);
            toast.error(error.message || "Discount failed");
        } finally {
            setIsApplyingDiscount(false);
        }
    };

    const handleAddExtraCharges = async (e) => {
        e.preventDefault();
        if (!selectedFee) return;

        const amount = parseFloat(extraChargesData.amount);
        if (isNaN(amount) || amount <= 0 || !Number.isFinite(amount)) {
            toast.error("Please enter a valid amount greater than zero.");
            return;
        }

        if (!extraChargesData.reason || !extraChargesData.reason.trim()) {
            toast.error("Please provide a reason for the extra charges (e.g., 'Late Fine', 'Extra Materials').");
            return;
        }

        try {
            setIsApplyingExtraCharges(true);
            let feeId = selectedFee._id;

            // If this is an unbilled / imported student with no fee document yet, initialize it first
            if (feeId === "new") {
                const batchId = selectedFee.batch?._id || selectedFee.batch;
                if (!batchId) {
                    throw new Error("Batch information is missing to create fee record.");
                }

                const initRes = await fetch(`/api/v1/students/${id}/enroll`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ 
                        batchId,
                        customAmount: selectedFee.totalAmount
                    })
                });

                if (!initRes.ok) {
                    const err = await initRes.json();
                    throw new Error(err.error || "Failed to initialize fee record");
                }

                const initData = await initRes.json();
                feeId = initData.data?.fee?._id;

                if (!feeId) throw new Error("Fee record initialization failed to return ID");
            }

            const res = await fetch(`/api/v1/fees/${feeId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    extraCharges: {
                        amount: amount,
                        reason: extraChargesData.reason
                    }
                })
            });

            if (res.ok) {
                setIsExtraChargesModalOpen(false);
                setExtraChargesData({ amount: "", reason: "" });
                fetchStudentDetails();
                toast.success("Extra charges added successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to add extra charges");
            }
        } catch (error) {
            console.error("Extra charges error:", error);
            toast.error(error.message || "Failed to add extra charges");
        } finally {
            setIsApplyingExtraCharges(false);
        }
    };

    const handleRecordPayment = async (e) => {
        e.preventDefault();
        if (!selectedFee || isRecordingPayment) return;

        if (!paymentData.collectedBy) {
            toast.warning("Please select a collector before recording the payment");
            return;
        }

        try {
            setIsRecordingPayment(true);
            let feeId = selectedFee._id;

            // 1. If this is a "virtual" fee record (no record in DB), initialize it first
            if (feeId === "new") {
                const initRes = await fetch(`/api/v1/students/${id}/enroll`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ 
                        batchId: selectedFee.batch?._id || selectedFee.batch,
                        customAmount: selectedFee.totalAmount
                    })
                });

                if (!initRes.ok) {
                    const err = await initRes.json();
                    throw new Error(err.error || "Failed to initialize fee record");
                }

                const initData = await initRes.json();
                feeId = initData.data?.fee?._id;

                if (!feeId) throw new Error("Fee record initialization failed to return ID");
            }

            // 2. Record the payment
            let baseUrl = "/api/v1/fees";
            if (isTransportPayment) {
                baseUrl = "/api/v1/transport/fees";
            } else if (isHostelPayment) {
                baseUrl = "/api/v1/hostel/allotments";
            }
            const res = await fetch(`${baseUrl}/${feeId}/payment`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    installmentId: paymentData.installmentId === "adhoc" || !paymentData.installmentId ? undefined : paymentData.installmentId, amount: parseFloat(paymentData.amount),
                    method: paymentData.method,
                    transactionId: paymentData.transactionId,
                    collectedBy: paymentData.collectedBy,
                    notes: paymentData.notes,
                    date: paymentData.date,
                    nextDueDate: paymentData.nextDueDate || undefined
                })
            });

            if (res.ok) {
                const isGeneralFee = !isTransportPayment && !isHostelPayment;
                setIsPayModalOpen(false);
                fetchStudentDetails();

                if (sendWhatsAppReceipt && isGeneralFee) {
                    toast.success("Payment recorded! Sending WhatsApp PDF receipt...");
                    fetch('/api/v1/messaging/whatsapp/send-receipt', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ type: 'fee', id: feeId })
                    }).then(r => r.json()).then(data => {
                        if (data.success) {
                            toast.success(`WhatsApp receipt PDF sent via ${data.provider}!`);
                        }
                    }).catch(err => {
                        console.warn('Auto WhatsApp receipt dispatch error:', err);
                    });
                } else {
                    toast.success("Payment recorded successfully!");
                }
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to record payment");
            }
        } catch (error) {
            console.error("Payment error:", error);
            toast.error(error.message || "Payment failed");
        } finally {
            setIsRecordingPayment(false);
        }
    };

    const handleDeleteStudent = async () => {
        if (await confirm({
            title: "Delete Student?",
            message: "Are you sure you want to permanently delete this student? This action cannot be undone.",
            type: "danger"
        })) {
            try {
                setIsDeleting(true);
                const res = await fetch(`/api/v1/students/${id}`, {
                    method: "DELETE"
                });

                if (res.ok) {
                    toast.success("Student deleted successfully");
                    router.push("/admin/students");
                } else {
                    const err = await res.json();
                    toast.error(err.error || "Failed to delete student");
                }
            } catch (error) {
                console.error(error);
                toast.error("Failed to delete student");
            } finally {
                setIsDeleting(false);
            }
        }
    };

    const handleToggleStatus = async () => {
        const isCurrentlyActive = studentData?.student?.isActive;
        const actionText = isCurrentlyActive ? "Disable" : "Enable";
        
        if (await confirm({
            title: `${actionText} Student?`,
            message: `Are you sure you want to ${actionText.toLowerCase()} this student? ${isCurrentlyActive ? 'They will no longer be able to log in.' : 'They will regain access to their account.'}`,
            type: isCurrentlyActive ? "danger" : "info",
            confirmText: `Confirm ${actionText}`
        })) {
            try {
                setIsTogglingStatus(true);
                const res = await fetch(`/api/v1/students/${id}/status`, {
                    method: "PATCH"
                });

                if (res.ok) {
                    toast.success(`Student ${actionText.toLowerCase()}d successfully`);
                    fetchStudentDetails();
                } else {
                    const err = await res.json();
                    toast.error(err.error || `Failed to ${actionText.toLowerCase()} student`);
                }
            } catch (error) {
                console.error(error);
                toast.error(`Failed to ${actionText.toLowerCase()} student`);
            } finally {
                setIsTogglingStatus(false);
            }
        }
    };

    // Upload State
    const [uploading, setUploading] = useState(false);

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        setUploading(true);
        const data = new FormData();
        data.append("file", file);
        data.append("fileType", "image");

        try {
            const res = await fetch("/api/v1/upload", {
                method: "POST",
                body: data
            });
            const json = await res.json();
            if (res.ok) {
                setFormData(prev => ({
                    ...prev,
                    profile: { ...prev.profile, avatar: json.url }
                }));
                toast.success("Photo uploaded!");
            } else {
                toast.error(json.error || "Upload failed");
            }
        } catch (err) {
            console.error(err);
            toast.error("Upload failed");
        } finally {
            setUploading(false);
        }
    };

    const handleUpdateStudent = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch(`/api/v1/students/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData)
            });

            if (res.ok) {
                setIsEditModalOpen(false);
                fetchStudentDetails();
                toast.success("Student profile updated successfully!");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to update profile");
            }
        } catch (error) {
            toast.error("Update failed");
        }
    };

    const handleResetPassword = async () => {
        if (await confirm({
            title: "Reset Password?",
            message: "Are you sure you want to reset this student's password to the default institution password? (Student@123)",
            type: "warning",
            confirmText: "Yes, Reset Password"
        })) {
            try {
                setIsResettingPassword(true);
                const res = await fetch(`/api/v1/users/${id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ password: "Student@123" })
                });

                if (res.ok) {
                    toast.success("Password has been reset to Student@123");
                } else {
                    const err = await res.json();
                    toast.error(err.error || "Failed to reset password");
                }
            } catch (error) {
                console.error("Reset error:", error);
                toast.error("Failed to reset password");
            } finally {
                setIsResettingPassword(false);
            }
        }
    };

    if (loading) return <LoadingSpinner fullPage />;
    if (!studentData) return <div className="p-10 text-center text-slate-400">Student not found</div>;

    const { student, batches, fees } = studentData;

    return (
        <div className="space-y-6 w-full">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <Button variant="ghost" size="sm" onClick={() => router.back()} className="text-slate-400 hover:text-slate-600 -ml-2 self-start">
                    <ArrowLeft size={18} className="mr-1.5" />
                    Back
                </Button>

                <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
                    {/* Neutral Utility Actions & Edit Profile */}
                    {session?.user?.role !== 'instructor' && (
                        <>
                            <Button
                                size="sm"
                                variant="outline"
                                className="text-slate-700 border-slate-200 hover:bg-slate-50"
                                onClick={() => setIsEditModalOpen(true)}
                            >
                                <Edit size={14} className="mr-1.5 text-slate-500" />
                                Edit Profile
                            </Button>
                            <Button
                                size="sm"
                                variant="outline"
                                className="text-slate-700 border-slate-200 hover:bg-slate-50"
                                onClick={handleResetPassword}
                                disabled={isResettingPassword}
                            >
                                <Lock size={14} className="mr-1.5 text-slate-400" />
                                {isResettingPassword ? "Resetting..." : "Reset Password"}
                            </Button>
                            {isSchool && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-slate-700 border-slate-200 hover:bg-slate-50"
                                    onClick={() => router.push(`/admin/students/${id}/holistic-report`)}
                                >
                                    Holistic Report
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="outline"
                                className="text-slate-700 border-slate-200 hover:bg-slate-50"
                                onClick={() => router.push(`/admin/students/${id}/enroll-face`)}
                            >
                                <Camera size={14} className="mr-1.5 text-slate-400" />
                                {student?.faceEnrolledAt ? "Re-enroll Face" : "Enroll Face"}
                            </Button>
                            <Button
                                size="sm"
                                variant="outline"
                                className="text-slate-700 border-slate-200 hover:bg-slate-50"
                                onClick={() => router.push(`/admin/students/${id}/id-card`)}
                            >
                                <QrCode size={14} className="mr-1.5 text-slate-400" />
                                ID Card QR
                            </Button>
                        </>
                    )}

                    {/* Destructive / Administrative actions overflow menu */}
                    {['admin', 'super_admin'].includes(session?.user?.role) && (
                        <div className="relative" ref={actionMenuRef}>
                            <Button
                                size="sm"
                                variant="outline"
                                className="text-slate-600 border-slate-200 hover:bg-slate-50 px-2.5"
                                onClick={() => setIsActionMenuOpen(prev => !prev)}
                                title="More actions"
                            >
                                <MoreHorizontal size={15} />
                            </Button>
                            {isActionMenuOpen && (
                                <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg z-30">
                                    <button
                                        type="button"
                                        className={cn(
                                            "w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 transition-colors",
                                            student?.isActive ? "text-slate-700 hover:bg-amber-50 hover:text-amber-800" : "text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
                                        )}
                                        onClick={() => {
                                            setIsActionMenuOpen(false);
                                            handleToggleStatus();
                                        }}
                                        disabled={isTogglingStatus}
                                    >
                                        {student?.isActive ? (
                                            <>
                                                <XCircle size={14} className="text-amber-600" />
                                                <span>{isTogglingStatus ? "Processing..." : "Disable Student"}</span>
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle size={14} className="text-emerald-600" />
                                                <span>{isTogglingStatus ? "Processing..." : "Enable Student"}</span>
                                            </>
                                        )}
                                    </button>
                                    <div className="my-1 border-t border-slate-100" />
                                    <button
                                        type="button"
                                        className="w-full px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
                                        onClick={() => {
                                            setIsActionMenuOpen(false);
                                            handleDeleteStudent();
                                        }}
                                        disabled={isDeleting}
                                    >
                                        <Trash2 size={14} className="text-red-500" />
                                        <span>{isDeleting ? "Deleting..." : "Delete Student"}</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Profile Header */}
            <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                <div className="p-6 flex flex-col md:flex-row gap-6 items-start">
                    <div className="w-20 h-20 rounded-lg bg-blue-50/70 text-blue-600 font-bold border border-blue-100/70 flex items-center justify-center text-3xl shrink-0 relative group overflow-hidden">
                        {student.profile?.avatar ? (
                            <img src={student.profile.avatar} alt={student.fullName} className="w-full h-full object-cover" />
                        ) : (
                            student.profile?.firstName?.[0]
                        )}
                        <button
                            onClick={() => setIsEditModalOpen(true)}
                            className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            title="Change Photo"
                        >
                            <Edit size={20} className="text-white" />
                        </button>
                    </div>
                    <div className="flex-1 space-y-1.5">
                        <div className="flex items-center gap-3">
                            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{student.fullName}</h1>
                            <Badge variant={student.isActive ? "success" : "danger"} className="text-[10px] px-2 py-0.5 font-bold">
                                {student.isActive ? "Active Student" : "Inactive"}
                            </Badge>
                        </div>
                        <div className="flex flex-wrap gap-4 text-xs text-slate-500 font-medium mt-1">
                            <div className="flex items-center gap-1.5">
                                <Mail size={13} className="text-slate-400" />
                                <span>{student.email}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <Shield size={13} className="text-slate-400" />
                                <span className="font-mono">{student.enrollmentNumber || "PENDING"}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <Calendar size={13} className="text-slate-400" />
                                <span>Joined {student.createdAt ? format(new Date(student.createdAt), "MMM yyyy") : "N/A"}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-t border-slate-100 px-4 overflow-x-auto">
                    {["profile", "academic", "financial", "attendance", "follow-ups", "documents", "timeline"]
                        .filter(tab => {
                            if (tab === 'financial' && session?.user?.role === 'instructor') return false;
                            if (tab === 'follow-ups' && ['student', 'instructor'].includes(session?.user?.role)) return false;
                            return true;
                        })
                        .map((tab) => (
                            <button
                                key={tab}
                                onClick={() => setActiveTab(tab)}
                                className={`px-4 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all whitespace-nowrap ${activeTab === tab
                                    ? "border-slate-900 text-slate-900"
                                    : "border-transparent text-slate-400 hover:text-slate-700"
                                    }`}
                            >
                                {tab}
                            </button>
                        ))}
                </div>
            </div>

            {/* Tab Content */}
            <div className="animate-fade-in">
                {activeTab === "profile" && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-fade-in">
                        <div className="space-y-6">
                                    <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                        <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Contact & Address</h3>
                                        </div>
                                        <div className="p-5 space-y-1">
                                            <InfoRow icon={Mail} label="Email Address" value={student.email} />
                                            <InfoRow icon={Phone} label="Phone Number" value={student.profile?.phone} />
                                            <InfoRow icon={MapPin} label="Street Address" value={student.profile?.address?.street} />
                                            <InfoRow icon={MapPin} label="City" value={student.profile?.address?.city} />
                                            <InfoRow icon={MapPin} label="State & Pin" value={`${student.profile?.address?.state || ''} ${student.profile?.address?.pincode || ''}`} />
                                        </div>
                                    </div>

                                    <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                        <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                                {isCollege ? "University & Government IDs" : isVocational ? "Identity & Verification" : "Identity & Academic IDs"}
                                            </h3>
                                        </div>
                                        <div className="p-5 space-y-1">
                                            <InfoRow icon={Shield} label={isClassBasedCollege ? "Reg No / Roll No" : isCollege ? "UUCMS / Reg No" : isVocational ? "Registration No" : "G.R. Number"} value={student.grNumber} />
                                            <InfoRow icon={CreditCard} label="Aadhar Number" value={student.aadharNumber} />
                                            {isSchool && (
                                                <InfoRow icon={FileText} label="U-DISE Student ID" value={student.studentIdUdise} />
                                            )}
                                            <InfoRow icon={Percent} label={isClassBasedCollege ? "APAAR ID" : isCollege ? "APAAR / ABC ID" : "APAAR ID"} value={student.apaarId} />
                                            {isSchool && (
                                                <InfoRow icon={Tag} label="PEN Number" value={student.penNumber} />
                                            )}
                                            <InfoRow icon={Hash} label="STS / Stats No" value={student.statsNo} />
                                        </div>
                                    </div>

                                    <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                        <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Birth & Origin</h3>
                                        </div>
                                        <div className="p-5 space-y-1">
                                            <InfoRow icon={Calendar} label="Date of Birth" value={student.profile?.dateOfBirth ? format(new Date(student.profile.dateOfBirth), "dd MMM yyyy") : null} />
                                            <InfoRow icon={Shield} label="Blood Group" value={student.profile?.bloodGroup} />
                                            <InfoRow icon={MapPin} label="Place of Birth" value={student.placeOfBirth?.city} />
                                            <InfoRow icon={MapPin} label="Taluka/District" value={`${student.placeOfBirth?.taluka || ''} / ${student.placeOfBirth?.district || ''}`} />
                                            <InfoRow icon={MapPin} label="State (Birth)" value={student.placeOfBirth?.state} />
                                            <InfoRow icon={User} label="Nationality" value={student.nationality} />
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-6">
                                    <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                        <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Parents Info</h3>
                                        </div>
                                        <div className="p-5 space-y-1">
                                            <InfoRow icon={User} label="Father's Name" value={student.fatherName} />
                                            <InfoRow icon={Phone} label="Father's Phone" value={student.fatherPhone} />
                                            <InfoRow icon={CreditCard} label="Father's Aadhar" value={student.fatherAadhar} />
                                            <InfoRow icon={User} label="Mother's Name" value={student.motherName} />
                                            <InfoRow icon={Phone} label="Mother's Phone" value={student.motherPhone} />
                                            <InfoRow icon={CreditCard} label="Mother's Aadhar" value={student.motherAadhar} />
                                            <InfoRow icon={UserPlus} label="Relation (Primary)" value={student.guardianDetails?.relation} />
                                            <InfoRow icon={Phone} label="Guardian Contact" value={student.guardianDetails?.phone} />
                                        </div>
                                    </div>

                                    <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                        <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Cultural Profile</h3>
                                        </div>
                                        <div className="p-5 space-y-1">
                                            <InfoRow icon={MessageSquare} label="Mother Tongue" value={student.motherTongue} />
                                            <InfoRow icon={Shield} label="Religion" value={student.religion} />
                                            <InfoRow icon={FileText} label="Caste" value={student.caste} />
                                            <InfoRow icon={Tag} label="Sub-Caste" value={student.subCaste} />
                                        </div>
                                    </div>

                                    <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                        <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                                {isCollege ? "Admission & Program" : isVocational ? "Enrollment Details" : "Entrance & Admission"}
                                            </h3>
                                        </div>
                                        <div className="p-5 space-y-1">
                                            <InfoRow icon={Calendar} label="Admission Date" value={student.admissionDate ? format(new Date(student.admissionDate), "dd MMM yyyy") : null} />
                                            <InfoRow icon={BookOpen} label={isCollege ? "Degree / Program" : isSchool ? "Admission Std" : "Course"} value={courses.find(c => c._id === student.admissionStd || c.name === student.admissionStd)?.name || student.admissionStd || batches?.[0]?.course?.name} />
                                            <InfoRow icon={Calendar} label={isClassBasedCollege ? "Section / Batch" : isCollege ? "Semester / Batch" : "Admitted Batch / Std"} value={student.studyingSinceStandard || (batches?.[0]?.semester && !isClassBasedCollege ? `Sem ${batches[0].semester} - ${batches[0].name}` : batches?.[0]?.name)} />
                                            <InfoRow icon={History} label={isCollege ? "Previous Institution" : "Last School"} value={student.lastSchoolAttended} />
                                            <InfoRow icon={Award} label="Previous School Marks" value={student.previousSchoolMarks} />
                                            <InfoRow icon={UserPlus} label="Referred By" value={student.referredBy} />
                                        </div>
                                    </div>

                                    {isRteEnabled && (student.rte?.isRte || student.scholarship?.hasScholarship) && (
                                        <div className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                                            <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-slate-100">
                                                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">RTE & Scholarship Info</h3>
                                            </div>
                                            <div className="p-5 space-y-1">
                                            {student.rte?.isRte && (
                                                <>
                                                    <InfoRow icon={Shield} label="RTE Status" value="Admitted under RTE Quota" />
                                                    <InfoRow icon={FileText} label="RTE Details" value={student.rte.rteDetails} />
                                                    {student.rte.rteDocumentUrl && (
                                                        <div className="flex items-center justify-between py-2 border-b border-slate-50 text-xs">
                                                            <span className="text-slate-400 font-medium">RTE Document</span>
                                                            <a href={student.rte.rteDocumentUrl} target="_blank" rel="noreferrer" className="text-premium-blue hover:underline font-bold">View Document</a>
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                            {student.scholarship?.hasScholarship && (
                                                <>
                                                    <InfoRow icon={Award} label="Scholarship Name" value={student.scholarship.scholarshipName} />
                                                    <InfoRow icon={Tag} label="Scholarship Value" value={student.scholarship.scholarshipType === 'percentage' ? `${student.scholarship.scholarshipAmount}% Waiver` : `₹${student.scholarship.scholarshipAmount.toLocaleString('en-IN')} Discount`} />
                                                </>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {isTransportEnabled && student.transport?.isAvailing && (
                                    <div className="bg-white rounded-lg border border-slate-100 p-6 col-span-full">
                                        <div className="flex items-center gap-3 mb-6">
                                            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
                                                <Car size={18} />
                                            </div>
                                            <div>
                                                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                                                    Transport Details
                                                    {(session?.user?.institute?.settings?.features?.bundleTransportInBaseFee || session?.user?.institute?.settings?.features?.combinedCourseFees) && (
                                                        <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 rounded px-2 py-0.5 font-bold uppercase tracking-wider">
                                                            Bundled in Base Fee
                                                        </span>
                                                    )}
                                                </h3>
                                                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Active Assignment</p>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                                            <InfoRow icon={Route} label="Route" value={student.transport.route?.name || student.transport.route} />
                                            <InfoRow icon={Bus} label="Vehicle" value={student.transport.vehicle?.registrationNumber || student.transport.vehicle} />
                                            <InfoRow icon={MapPin} label="Pickup Stop" value={student.transport.pickupStop} />
                                            <InfoRow icon={CreditCard} label="Billing Plan" value={student.transport.preset?.name || student.transport.preset} />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                {activeTab === "academic" && (
                    <div className="space-y-6">
                        {isCollege ? (
                            /* ===== COLLEGE ACADEMIC PROFILE ===== */
                            (() => {
                                const allBatches = batches || [];
                                const isSessionSelected = Boolean(selectedSessionId && selectedSessionId !== "all");
                                const sessionBatch = isSessionSelected
                                    ? allBatches.find(b => {
                                        const bSess = (b.session?._id || b.session || "").toString();
                                        return bSess === selectedSessionId.toString();
                                    })
                                    : null;

                                const notEnrolledInSelectedSession = isSessionSelected && !sessionBatch;
                                const selectedSessionObj = isSessionSelected ? sessions?.find(s => s._id?.toString() === selectedSessionId.toString()) : null;
                                const selectedSessionName = selectedSessionObj?.sessionName || "the selected session";

                                // When not enrolled in selected session, primaryBatch is null so we show not-enrolled notice
                                const sortedBatches = allBatches.slice().sort((a, b) => (Number(b.semester) || 0) - (Number(a.semester) || 0));
                                const primaryBatch = sessionBatch || (!isSessionSelected ? (sortedBatches[0] || allBatches[0]) : null);
                                const primaryCourse = primaryBatch?.course || sortedBatches[0]?.course || courses.find(c => c._id === student.admissionStd || c.name === student.admissionStd);
                                const totalSemesters = Number(primaryCourse?.collegeConfig?.totalSemesters) || (primaryCourse?.name?.toLowerCase().includes("m.") ? 4 : (primaryCourse?.code === "BCA" || primaryCourse?.name?.toLowerCase().includes("computer") ? 6 : 6));
                                const currentSem = Number(primaryBatch?.semester) || 1;
                                const currentYear = Math.ceil(currentSem / 2);
                                const totalYears = Math.ceil(totalSemesters / 2);
                                const progressPercent = Math.min(100, Math.round((currentSem / totalSemesters) * 100));

                                if (!primaryCourse && allBatches.length === 0) {
                                    return (
                                        <div className="p-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                            <p className="text-sm font-semibold text-slate-700">No Degree Program Enrolled</p>
                                            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                                                This student is not yet assigned to any degree course or semester section.
                                            </p>
                                            <Button size="sm" className="mt-4" onClick={() => setIsEnrollModalOpen(true)}>
                                                Enroll Degree Course
                                            </Button>
                                        </div>
                                    );
                                }

                                return (
                                    <div className="space-y-10">
                                        {/* 1. Primary Anchor Card or Not Enrolled Notice */}
                                        {notEnrolledInSelectedSession ? (
                                            <div className="bg-white rounded-xl border border-slate-200/80 p-8 shadow-xs space-y-6">
                                                <div className="text-center space-y-3">
                                                    <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 text-slate-500 mx-auto flex items-center justify-center">
                                                        <GraduationCap size={22} />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <h3 className="text-base font-bold text-slate-900">
                                                            Not Enrolled in {selectedSessionName}
                                                        </h3>
                                                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                                                            This student was not enrolled in any degree section or semester during {selectedSessionName}.
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center justify-center gap-3 pt-1">
                                                        <Button 
                                                            size="sm" 
                                                            variant="ghost" 
                                                            className="text-premium-blue hover:bg-blue-50 text-xs font-medium"
                                                            onClick={() => setIsEnrollModalOpen(true)}
                                                        >
                                                            <Plus size={14} className="mr-1" />
                                                            Enroll in {selectedSessionName}
                                                        </Button>
                                                    </div>
                                                </div>

                                                {/* Definition List Metadata Block */}
                                                <dl className="grid grid-cols-2 md:grid-cols-4 gap-6 pt-5 border-t border-slate-100 text-xs">
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                                                            {isClassBasedCollege ? "Reg No / Roll No" : "UUCMS / Univ Reg No"}
                                                        </dt>
                                                        <dd className="text-slate-900 font-semibold mt-1">{student.grNumber || student.statsNo || "—"}</dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                                                            {isClassBasedCollege ? "APAAR ID" : "APAAR / ABC ID"}
                                                        </dt>
                                                        <dd className="text-slate-900 font-semibold mt-1">{student.apaarId || "—"}</dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                                                            {isClassBasedCollege ? "Prior Qualification (10th / SSLC)" : "Prior Qualification (10+2 / PUC)"}
                                                        </dt>
                                                        <dd className="text-slate-900 font-semibold mt-1 truncate" title={student.lastSchoolAttended || "—"}>
                                                            {student.lastSchoolAttended || "—"}
                                                        </dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">Admission Date</dt>
                                                        <dd className="text-slate-900 font-semibold mt-1">
                                                            {student.admissionDate ? format(new Date(student.admissionDate), "MMM d, yyyy") : "—"}
                                                        </dd>
                                                    </div>
                                                </dl>
                                            </div>
                                        ) : (
                                            <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-xs space-y-6">
                                                {/* Prominent Header & Single Stated Hierarchy */}
                                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                                                    <div className="space-y-1">
                                                        <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                                                            {primaryCourse?.name || (isClassBasedCollege ? "Academic Class" : "Degree Program")}
                                                            {!isClassBasedCollege && (
                                                                <span className="text-slate-400 font-normal"> — Semester {currentSem} of {totalSemesters}</span>
                                                            )}
                                                        </h3>
                                                        <p className="text-xs text-slate-500">
                                                            {primaryCourse?.department?.name ? `${primaryCourse.department.name} · ` : ""}
                                                            {primaryCourse?.code ? `Code: ${primaryCourse.code} · ` : ""}
                                                            {primaryBatch?.session?.sessionName ? `Session ${primaryBatch.session.sessionName} · ` : ""}
                                                            Section {primaryBatch?.name || "A"}
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-2 shrink-0">
                                                        {primaryBatch && (
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                className="text-slate-700 border-slate-200 hover:bg-slate-50"
                                                                onClick={() => router.push(`/admin/students/${id}/admission-form?batchId=${primaryBatch._id}`)}
                                                            >
                                                                <Printer size={14} className="mr-1.5 text-slate-400" />
                                                                Admission Form
                                                            </Button>
                                                        )}
                                                        <Button 
                                                            size="sm" 
                                                            variant="ghost"
                                                            className="text-premium-blue hover:bg-blue-50"
                                                            onClick={() => setIsEnrollModalOpen(true)}
                                                        >
                                                            <Plus size={14} className="mr-1" />
                                                            Enroll Additional
                                                        </Button>
                                                    </div>
                                                </div>

                                                {/* Compact Segmented Progress Stepper (Only for Semester-based Degree Colleges) */}
                                                {!isClassBasedCollege && (
                                                    <div className="space-y-2.5 pt-1">
                                                        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${totalSemesters}, minmax(0, 1fr))` }}>
                                                            {Array.from({ length: totalSemesters }, (_, i) => i + 1).map(sem => {
                                                                const isCurrent = sem === currentSem;
                                                                const isPast = sem < currentSem;
                                                                return (
                                                                    <div
                                                                        key={sem}
                                                                        title={`Semester ${sem}${isCurrent ? " (Current)" : isPast ? " (Passed)" : ""}`}
                                                                        className={cn(
                                                                            "h-2 rounded-full transition-all",
                                                                            isCurrent 
                                                                                ? "bg-premium-blue ring-2 ring-premium-blue/25 shadow-xs" 
                                                                                : isPast 
                                                                                ? "bg-premium-blue/45" 
                                                                                : "bg-slate-200 border border-slate-300/40"
                                                                        )}
                                                                    />
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
                                                            <span>Sem {currentSem} of {totalSemesters} · Year {currentYear} of {totalYears}</span>
                                                            <span>{progressPercent}% completed</span>
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Definition List Metadata Block */}
                                                <dl className="grid grid-cols-2 md:grid-cols-4 gap-6 pt-5 border-t border-slate-100 text-xs">
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                                                            {isClassBasedCollege ? "Reg No / Roll No" : "UUCMS / Univ Reg No"}
                                                        </dt>
                                                        <dd className="text-slate-900 font-semibold mt-1">{student.grNumber || student.statsNo || "—"}</dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                                                            {isClassBasedCollege ? "APAAR ID" : "APAAR / ABC ID"}
                                                        </dt>
                                                        <dd className="text-slate-900 font-semibold mt-1">{student.apaarId || "—"}</dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                                                            {isClassBasedCollege ? "Prior Qualification (10th / SSLC)" : "Prior Qualification (10+2 / PUC)"}
                                                        </dt>
                                                        <dd className="text-slate-900 font-semibold mt-1 truncate" title={student.lastSchoolAttended || "—"}>
                                                            {student.lastSchoolAttended || "—"}
                                                        </dd>
                                                    </div>
                                                    <div>
                                                        <dt className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">Admission Date</dt>
                                                        <dd className="text-slate-900 font-semibold mt-1">
                                                            {student.admissionDate ? format(new Date(student.admissionDate), "MMM d, yyyy") : "—"}
                                                        </dd>
                                                    </div>
                                                </dl>
                                            </div>
                                        )}
                                        {/* 2. Enrolled Sections (Clean flat table on canvas) */}
                                        <div className="space-y-3">
                                            <div className="flex items-baseline justify-between px-1">
                                                <h4 className="text-sm font-semibold text-slate-900">Enrolled Sections</h4>
                                                <span className="text-xs text-slate-400">{allBatches.length} {allBatches.length === 1 ? "section" : "sections"}</span>
                                            </div>

                                            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                                                {allBatches.slice().sort((a, b) => (Number(b.semester) || 0) - (Number(a.semester) || 0)).map(batch => {
                                                    const isMatchingSession = selectedSessionId && (
                                                        (batch.session?._id && String(batch.session._id) === String(selectedSessionId)) ||
                                                        String(batch.session) === String(selectedSessionId)
                                                    );
                                                    return (
                                                        <div key={batch._id} className={cn(
                                                            "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors",
                                                            isMatchingSession ? "bg-blue-50/40 border-l-4 border-l-premium-blue" : "hover:bg-slate-50/50"
                                                        )}>
                                                            <div className="space-y-1">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span className="font-bold text-sm text-slate-900">Section {batch.name}</span>
                                                                    {batch.semester && (
                                                                        <span className="px-2 py-0.5 text-[11px] bg-slate-100 text-slate-800 font-bold rounded-full border border-slate-200">
                                                                            Semester {batch.semester}
                                                                        </span>
                                                                    )}
                                                                    {batch.session?.sessionName && (
                                                                        <span className="px-2 py-0.5 text-[11px] bg-emerald-50 text-emerald-700 font-medium rounded-full border border-emerald-200">
                                                                            {batch.session.sessionName}
                                                                        </span>
                                                                    )}
                                                                    {isMatchingSession && (
                                                                        <span className="px-2 py-0.5 text-[10px] bg-premium-blue text-white font-bold rounded-full uppercase tracking-wider">
                                                                            Selected Session
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p className="text-xs text-slate-500">
                                                                    {batch.courseBundle ? `${batch.courseBundle.title}` : (batch.course?.name || "Program")} · Enrolled {batch.enrollment?.enrolledAt ? format(new Date(batch.enrollment.enrolledAt), "MMM d, yyyy") : "N/A"}
                                                                </p>
                                                            </div>

                                                            <div className="flex items-center gap-3 text-xs self-end sm:self-auto">
                                                                <button
                                                                    type="button"
                                                                    className="text-slate-500 hover:text-slate-800 font-medium transition-colors"
                                                                    onClick={() => router.push(`/admin/students/${id}/admission-form?batchId=${batch._id}`)}
                                                                >
                                                                    Print Form
                                                                </button>
                                                                <span className="text-slate-200">·</span>
                                                                <button
                                                                    type="button"
                                                                    className="text-slate-400 hover:text-red-600 font-medium transition-colors"
                                                                    onClick={() => handleUnenrollStudent(batch._id, batch.name)}
                                                                >
                                                                    Remove
                                                                </button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* 3. Course Curriculum (Clean, semester-aware coursework list) */}
                                        {!notEnrolledInSelectedSession && primaryCourse && (() => {
                                            const allSubjects = primaryCourse.subjects || [];
                                            const hasSemesterMapping = allSubjects.some(s => s && s.semester != null);
                                            const currentSemSubjects = allSubjects.filter(s => s && s.semester === currentSem);

                                            let displayedSubjects = allSubjects;
                                            if (hasSemesterMapping) {
                                                if (curriculumSemTab === 'CURRENT') {
                                                    displayedSubjects = currentSemSubjects.length > 0 ? currentSemSubjects : allSubjects;
                                                } else if (curriculumSemTab !== 'ALL') {
                                                    displayedSubjects = allSubjects.filter(s => s && s.semester === Number(curriculumSemTab));
                                                }
                                            }

                                            const totalCredits = displayedSubjects.reduce((acc, s) => acc + (Number(s.credits) || 0), 0);

                                            return (
                                                <div className="space-y-3">
                                                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 px-1">
                                                        <div className="flex items-center gap-3">
                                                            <h4 className="text-sm font-semibold text-slate-900">Course Curriculum</h4>
                                                            {hasSemesterMapping && !isClassBasedCollege && (
                                                                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px]">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setCurriculumSemTab('CURRENT')}
                                                                        className={cn(
                                                                            "px-2.5 py-0.5 rounded-md font-medium transition-colors",
                                                                            curriculumSemTab === 'CURRENT' ? "bg-white text-slate-900 shadow-xs font-semibold" : "text-slate-500 hover:text-slate-700"
                                                                        )}
                                                                    >
                                                                        Sem {currentSem} (Current)
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setCurriculumSemTab('ALL')}
                                                                        className={cn(
                                                                            "px-2.5 py-0.5 rounded-md font-medium transition-colors",
                                                                            curriculumSemTab === 'ALL' ? "bg-white text-slate-900 shadow-xs font-semibold" : "text-slate-500 hover:text-slate-700"
                                                                        )}
                                                                    >
                                                                        All Semesters
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {allSubjects.length > 0 && (
                                                            <div className="flex items-center gap-2 text-xs text-slate-400">
                                                                {totalCredits > 0 && (
                                                                    <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                                                        {totalCredits} Credits
                                                                    </span>
                                                                )}
                                                                <span>
                                                                    {displayedSubjects.length} {displayedSubjects.length === 1 ? "subject" : "subjects"}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {displayedSubjects.length > 0 ? (
                                                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                                                            {displayedSubjects.map(subject => (
                                                                <div key={subject._id || subject} className="p-3.5 px-4 flex items-center justify-between text-xs hover:bg-slate-50/50 transition-colors">
                                                                    <div className="flex items-center gap-2.5">
                                                                        <span className="font-medium text-slate-800">{subject.name || "Subject"}</span>
                                                                        {subject.subjectType && (
                                                                            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                                                                {subject.subjectType}
                                                                            </span>
                                                                        )}
                                                                        {subject.semester && (
                                                                            <span className="text-[10px] font-medium text-slate-400">
                                                                                Sem {subject.semester}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className="flex items-center gap-3">
                                                                        {subject.credits != null && (
                                                                            <span className="font-semibold text-slate-700">
                                                                                {subject.credits} {subject.credits === 1 ? "Credit" : "Credits"}
                                                                            </span>
                                                                        )}
                                                                        <span className="font-mono text-slate-400">{subject.code || "CORE"}</span>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                            <span className="text-slate-500">
                                                                {hasSemesterMapping 
                                                                    ? `No subjects mapped for Semester ${curriculumSemTab === 'CURRENT' ? currentSem : curriculumSemTab}.` 
                                                                    : (isClassBasedCollege ? "No subjects mapped to this class curriculum yet." : "No subjects mapped to this degree course blueprint yet.")}
                                                            </span>
                                                            <Button 
                                                                size="sm" 
                                                                variant="outline" 
                                                                className="text-slate-700 hover:text-slate-900 border-slate-200 self-start sm:self-auto"
                                                                onClick={() => router.push('/admin/courses')}
                                                            >
                                                                Add subjects in Courses &rarr;
                                                            </Button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                );
                            })()
                        ) : (
                            /* ===== EXISTING SCHOOL & VOCATIONAL ACADEMIC VIEW (UNTOUCHED) ===== */
                            <>
                                <div className="flex justify-between items-center px-1">
                                    <h3 className="text-lg font-bold text-slate-900">{isSchool ? "Enrolled Sections" : "Enrolled Batches"}</h3>
                                    <Button size="sm" onClick={() => setIsEnrollModalOpen(true)}>
                                        <BookOpen size={16} className="mr-2" />
                                        Enroll New {isSchool ? "Class" : "Course"}
                                    </Button>
                                </div>
                                {(() => {
                                    const displayBatches = !isVocational && selectedSessionId
                                        ? batches.filter(b => b.session?._id === selectedSessionId || b.session === selectedSessionId || !b.session)
                                        : batches;

                                    if (displayBatches.length > 0) {
                                        return (
                                            <div className="grid gap-4">
                                                {displayBatches.map(batch => (
                                                    <Card key={batch._id} className="hover:border-premium-blue/30 transition-colors">
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-4">
                                                                <div className="p-3 rounded-xl bg-violet-50 text-violet-600">
                                                                    <BookOpen size={20} />
                                                                </div>
                                                                <div>
                                                                    <h4 className="font-bold text-slate-900">{batch.name}</h4>
                                                                    <p className="text-xs text-slate-500 font-bold uppercase tracking-wide">
                                                                        {batch.courseBundle ? `${batch.courseBundle.title}` : (batch.course?.name || "")}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                            <div className="text-right flex items-center gap-2">
                                                                <Button size="sm"
                                                                    variant="outline"
                                                                    className="text-premium-blue border-blue-100 hover:bg-blue-50 hover:text-blue-700"
                                                                    onClick={() => router.push(`/admin/students/${id}/admission-form?batchId=${batch._id}`)}
                                                                >
                                                                    <Printer size={15} className="mr-2" />
                                                                    Print Form
                                                                </Button>
                                                                <Badge variant="primary" className="mb-2">{batch.enrollment?.status}</Badge>
                                                                <p className="text-xs text-slate-400 mb-2">
                                                                    Enrolled: {batch.enrollment?.enrolledAt
                                                                        ? format(new Date(batch.enrollment.enrolledAt), "MMM d, yyyy")
                                                                        : "N/A"}
                                                                </p>
                                                                <Button size="xs"
                                                                    variant="ghost"
                                                                    className="text-red-500 hover:text-red-700 hover:bg-red-50 h-6 px-2"
                                                                    onClick={() => handleUnenrollStudent(batch._id, batch.name)}
                                                                >
                                                                    Remove
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    </Card>
                                                ))}
                                            </div>
                                        );
                                    } else {
                                        return (
                                            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                                <p className="text-slate-400 font-medium">No active enrollments found for this session.</p>
                                                <Button variant="link" className="mt-2 text-premium-blue" onClick={() => setIsEnrollModalOpen(true)}>Enroll in a {isSchool ? "class" : "course"}</Button>
                                            </div>
                                        );
                                    }
                                })()}
                            </>
                        )}
                    </div>
                )}

                {activeTab === "financial" && (
                    <div className="space-y-6">
                        <h3 className="text-lg font-bold text-slate-900 px-1">Fee & Payment Status</h3>
                        <div className="grid gap-4">
                            {(() => {
                                const allFees = studentData?.fees || [];
                                const allBatches = studentData?.batches || [];

                                const sessionFilteredFees = selectedSessionId
                                    ? allFees.filter(f => {
                                        const fSess = (f.session?._id || f.session || f.batch?.session?._id || f.batch?.session || '').toString();
                                        return fSess === selectedSessionId.toString();
                                    })
                                    : allFees;

                                const sessionFilteredBatches = selectedSessionId
                                    ? allBatches.filter(b => {
                                        const bSess = (b.session?._id || b.session || '').toString();
                                        return bSess === selectedSessionId.toString();
                                    })
                                    : allBatches;

                                // Build list of items to render: Fees matching session + any unbilled Batches
                                const displayFees = selectedSessionId ? sessionFilteredFees : allFees;
                                const displayBatches = selectedSessionId ? sessionFilteredBatches : allBatches;

                                const renderedItems = [];
                                const seenBatchIds = new Set();

                                for (const fee of displayFees) {
                                    const bId = fee.batch?._id || fee.batch;
                                    const batch = allBatches.find(b => b._id === bId);
                                    if (batch) seenBatchIds.add(batch._id);
                                    renderedItems.push({ fee, batch: batch || fee.batch });
                                }

                                for (const batch of displayBatches) {
                                    if (!seenBatchIds.has(batch._id)) {
                                        renderedItems.push({ fee: null, batch });
                                    }
                                }

                                if (renderedItems.length === 0) {
                                    const curSess = sessions?.find(s => s._id === selectedSessionId);
                                    return (
                                        <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-1">
                                            <p className="text-slate-500 font-medium">No fee records found for {curSess?.sessionName || 'the selected session'}.</p>
                                            <p className="text-xs text-slate-400">Switch to an active session in the top header to view fees for other semesters.</p>
                                        </div>
                                    );
                                }

                                return renderedItems.map(({ fee, batch }, renderIdx) => {
                                    const originalTotal = fee?.totalAmount || batch?.courseBundle?.bundlePrice || batch?.course?.fees?.amount || 0;
                                    const discountAmount = fee?.discount?.amount || 0;
                                    const totalPayable = originalTotal - discountAmount;
                                    const paidAmount = fee?.paidAmount || 0;
                                    const isPaid = fee?.status === 'paid';

                                    return (
                                        <Card key={fee?._id || batch?._id || renderIdx}>
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-4">
                                                    <div className="p-3 rounded-xl bg-emerald-100/80 text-emerald-700 border border-emerald-200">
                                                        <CreditCard size={20} />
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <h4 className="font-bold text-slate-900">{batch?.name || fee?.batch?.name || (fee?.course?.name ? `${fee.course.name} Fee` : 'Fee Ledger')}</h4>
                                                            {(batch?.semester || fee?.batch?.semester) && (
                                                                <span className="px-2 py-0.5 text-[10px] bg-slate-100 text-slate-700 rounded-full border border-slate-200 font-bold">
                                                                    Semester {batch?.semester || fee?.batch?.semester}
                                                                </span>
                                                            )}
                                                            {(fee?.session?.sessionName || fee?.batch?.session?.sessionName || batch?.session?.sessionName) && (
                                                                <span className="px-2 py-0.5 text-[10px] bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200 font-semibold">
                                                                    {fee?.session?.sessionName || fee?.batch?.session?.sessionName || batch?.session?.sessionName}
                                                                </span>
                                                            )}
                                                            {batch?.courseBundle && (
                                                                <span className="px-2 py-0.5 text-[10px] bg-indigo-50 text-indigo-700 rounded-full border border-indigo-100 font-bold">
                                                                    {batch.courseBundle.title}
                                                                </span>
                                                            )}
                                                            {fee?.feePreset?.name && (
                                                                <span className="px-2 py-0.5 text-[10px] bg-blue-50 text-blue-600 rounded-full border border-blue-100 uppercase font-medium">
                                                                    {fee.feePreset.name}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex flex-col gap-0.5">
                                                            <p className="text-xs text-slate-500">Original Total: ₹{originalTotal.toLocaleString()}</p>
                                                             {discountAmount > 0 && (
                                                                 <div className="flex items-center gap-1.5">
                                                                      <p className="text-[10px] font-bold text-red-500 bg-red-50 px-1.5 py-0.5 rounded border border-red-100 flex items-center gap-1">
                                                                          <Tag size={10} /> Discount: -₹{discountAmount.toLocaleString()}
                                                                      </p>
                                                                 </div>
                                                             )}
                                                             {fee?.extraCharges?.amount > 0 && (
                                                                 <div className="flex items-center gap-1.5">
                                                                      <p className="text-[10px] font-bold text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-100 flex items-center gap-1">
                                                                          <Tag size={10} /> Extra Charges: +₹{fee.extraCharges.amount.toLocaleString()}
                                                                      </p>
                                                                 </div>
                                                             )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-6">
                                                    <div className="text-right">
                                                        <div className="text-xl font-black text-slate-900">
                                                            ₹{paidAmount.toLocaleString()}
                                                            <span className="text-xs text-slate-400 font-medium ml-1">/ {totalPayable.toLocaleString()}</span>
                                                        </div>
                                                        <p className={`text-xs font-bold ${isPaid ? 'text-emerald-500' : 'text-amber-500'}`}>
                                                            {isPaid ? 'Fully Paid' : `Pending: ₹${Math.max(0, totalPayable - paidAmount).toLocaleString()}`}
                                                        </p>
                                                    </div>
                                                    <div className="flex gap-2">
                                                        {fee ? (
                                                            <>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-amber-500 hover:text-amber-700 hover:bg-amber-50"
                                                                    onClick={() => {
                                                                        setSelectedFee(fee);
                                                                        setDiscountData({
                                                                            amount: fee.discount?.amount || "",
                                                                            reason: fee.discount?.reason || ""
                                                                        });
                                                                        setIsDiscountModalOpen(true);
                                                                    }}
                                                                    title="Apply Discount"
                                                                >
                                                                    <Percent size={14} />
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-orange-500 hover:text-orange-700 hover:bg-orange-50"
                                                                    onClick={() => {
                                                                        setSelectedFee(fee);
                                                                        setExtraChargesData({
                                                                            amount: fee.extraCharges?.amount || "",
                                                                            reason: fee.extraCharges?.reason || ""
                                                                        });
                                                                        setIsExtraChargesModalOpen(true);
                                                                    }}
                                                                    title="Add Extra Charges"
                                                                >
                                                                    <Plus size={14} />
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-premium-blue hover:text-blue-700 hover:bg-blue-50"
                                                                    onClick={() => {
                                                                        setSelectedFee(fee);
                                                                        setManageInstallmentsList(fee.installments || []);
                                                                        setIsInstallmentsModalOpen(true);
                                                                    }}
                                                                    title="Manage Installment Plan"
                                                                >
                                                                    <Calendar size={14} />
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-red-500 hover:text-red-700 hover:bg-red-50"
                                                                    onClick={() => handleDeleteFee(fee._id, fee.paidAmount ?? 0)}
                                                                    disabled={deletingFeeId === fee._id}
                                                                    aria-label="Delete Fee"
                                                                >
                                                                    {deletingFeeId === fee._id ? (
                                                                        <div className="w-3 h-3 border-2 border-red-500/30 border-t-red-500 rounded-full animate-spin" />
                                                                    ) : (
                                                                        <Trash2 size={14} />
                                                                    )}
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    onClick={() => window.open(`/admin/receipts/${fee._id}`, '_blank')}
                                                                    title="View Receipt"
                                                                >
                                                                    <FileText size={16} className="text-slate-400 hover:text-premium-blue" />
                                                                </Button>
                                                                {!isPaid && (
                                                                    <Button size="sm" variant="outline" onClick={() => openPaymentModal(fee)}>
                                                                        Pay Fee
                                                                    </Button>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-amber-500 hover:text-amber-700 hover:bg-amber-50"
                                                                    onClick={() => {
                                                                        setSelectedFee({
                                                                            _id: "new",
                                                                            batch,
                                                                            totalAmount: originalTotal,
                                                                            paidAmount: 0,
                                                                            balanceAmount: originalTotal
                                                                        });
                                                                        setDiscountData({
                                                                            amount: "",
                                                                            reason: ""
                                                                        });
                                                                        setIsDiscountModalOpen(true);
                                                                    }}
                                                                    title="Apply Discount"
                                                                >
                                                                    <Percent size={14} />
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-orange-500 hover:text-orange-700 hover:bg-orange-50"
                                                                    onClick={() => {
                                                                        setSelectedFee({
                                                                            _id: "new",
                                                                            batch,
                                                                            totalAmount: originalTotal,
                                                                            paidAmount: 0,
                                                                            balanceAmount: originalTotal
                                                                        });
                                                                        setExtraChargesData({
                                                                            amount: "",
                                                                            reason: ""
                                                                        });
                                                                        setIsExtraChargesModalOpen(true);
                                                                    }}
                                                                    title="Add Extra Charges"
                                                                >
                                                                    <Plus size={14} />
                                                                </Button>
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="text-premium-blue hover:text-blue-700 hover:bg-blue-50"
                                                                    onClick={() => {
                                                                        setSelectedFee({
                                                                            _id: "new",
                                                                            batch,
                                                                            totalAmount: originalTotal,
                                                                            paidAmount: 0,
                                                                            balanceAmount: originalTotal
                                                                        });
                                                                        setManageInstallmentsList([]);
                                                                        setIsInstallmentsModalOpen(true);
                                                                    }}
                                                                    title="Manage Installment Plan"
                                                                >
                                                                    <Calendar size={14} />
                                                                </Button>
                                                                <Button size="sm" variant="outline" onClick={() => openPaymentModal({ batch, totalAmount: originalTotal, _id: "new" })}>
                                                                    Pay Fee
                                                                </Button>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {fee?.installments && fee.installments.length > 0 && (
                                                <div className="mt-4 pt-4 border-t border-slate-100/80 space-y-2">
                                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Installment Schedule</p>
                                                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                                                        {fee.installments.map((inst, index) => {
                                                            const isInstPaid = inst.status === 'paid';
                                                            const isOverdue = inst.status === 'overdue' || (inst.status === 'pending' && new Date(inst.dueDate) < new Date());
                                                            
                                                            return (
                                                                <div 
                                                                    key={inst._id || index}
                                                                    className={`p-2.5 rounded-xl border flex flex-col justify-between shadow-xs relative overflow-hidden transition-all ${
                                                                        isInstPaid 
                                                                            ? 'bg-emerald-100/70 border-emerald-300 text-emerald-950' 
                                                                            : isOverdue
                                                                                ? 'bg-rose-100/70 border-rose-300 text-rose-950 animate-pulse'
                                                                                : 'bg-slate-100/80 border-slate-300/80 text-slate-800'
                                                                    }`}
                                                                >
                                                                    <div className="flex justify-between items-center">
                                                                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border shadow-2xs ${
                                                                            isInstPaid
                                                                                ? 'bg-white border-emerald-300 text-emerald-800'
                                                                                : isOverdue
                                                                                    ? 'bg-white border-rose-300 text-rose-800'
                                                                                    : 'bg-white border-slate-300 text-slate-700'
                                                                        }`}>
                                                                            #{index + 1}
                                                                        </span>
                                                                        {isInstPaid ? (
                                                                            <div className="flex items-center gap-1.5">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        window.open(`/admin/receipts/${fee._id}?installmentId=${inst._id}`, '_blank');
                                                                                    }}
                                                                                    className="w-5 h-5 flex items-center justify-center rounded-md bg-white hover:bg-blue-50 text-slate-400 hover:text-blue-600 border border-emerald-200/80 hover:border-blue-300 shadow-2xs transition-all cursor-pointer"
                                                                                    title={inst.receiptNumber ? `View Receipt (${inst.receiptNumber})` : "View Transaction Receipt"}
                                                                                >
                                                                                    <FileText size={11} />
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        openRevertPaymentModal(fee, inst, index + 1);
                                                                                    }}
                                                                                    className="w-5 h-5 flex items-center justify-center rounded-md bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-emerald-200/80 hover:border-rose-300 shadow-2xs transition-all cursor-pointer"
                                                                                    title="Delete this fee payment entry"
                                                                                >
                                                                                    <Trash2 size={11} />
                                                                                </button>
                                                                                <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-200" />
                                                                            </div>
                                                                        ) : (
                                                                            <span className={`w-2 h-2 rounded-full ${
                                                                                isOverdue 
                                                                                    ? 'bg-rose-500 ring-2 ring-rose-200 animate-pulse' 
                                                                                    : 'bg-slate-400 ring-2 ring-slate-200'
                                                                            }`} />
                                                                        )}
                                                                    </div>
                                                                    <div className="mt-2.5 flex justify-between items-baseline gap-1">
                                                                        <span className={`text-xs font-black ${isInstPaid ? 'text-emerald-950' : isOverdue ? 'text-rose-950' : 'text-slate-900'}`}>
                                                                            ₹{inst.amount.toLocaleString()}
                                                                        </span>
                                                                        <span className={`text-[10px] font-medium ${isInstPaid ? 'text-emerald-700 font-semibold' : isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
                                                                            {isInstPaid && inst.paidDate 
                                                                                ? `Paid ${format(new Date(inst.paidDate), "MMM d")}`
                                                                                : format(new Date(inst.dueDate), "MMM d")}
                                                                        </span>
                                                                    </div>
                                                                    {isInstPaid && (inst.receiptNumber || inst.paymentMethod || inst.collectedBy) && (
                                                                        <p className="mt-1 text-[9px] font-semibold text-emerald-800 flex items-center gap-1 truncate" title={`${inst.receiptNumber ? `${inst.receiptNumber} · ` : ''}${inst.paymentMethod || 'Paid'}${inst.collectedBy ? ` via ${inst.collectedBy}` : ''}`}>
                                                                            {inst.receiptNumber && <span className="font-mono font-bold text-emerald-950">{inst.receiptNumber} •</span>}
                                                                            <span>{inst.paymentMethod || 'Paid'}</span>
                                                                            {inst.collectedBy && <span>• {inst.collectedBy}</span>}
                                                                        </p>
                                                                    )}
                                                                    {inst.notes && (
                                                                        <p className="mt-1.5 text-[10px] font-medium text-slate-600 line-clamp-1 border-t border-slate-200/50 pt-1" title={inst.notes}>
                                                                            {inst.notes}
                                                                        </p>
                                                                    )}
                                                                    {(inst.penaltyAmount > 0 || inst.penaltyPaid > 0) && (
                                                                        <div className="mt-2 pt-1 border-t border-slate-200/60 flex justify-between items-center text-[9px] font-bold">
                                                                            <span className="text-rose-700 uppercase tracking-wider">Penalty: ₹{(inst.penaltyPaid || inst.penaltyAmount).toLocaleString()}</span>
                                                                            <span className={inst.penaltyStatus === 'paid' ? 'text-emerald-700' : 'text-rose-600 animate-pulse'}>
                                                                                {inst.penaltyStatus === 'paid' ? 'Paid' : 'Unpaid'}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </Card>
                                    );
                                });
                            })()}
                            {batches.length === 0 && (
                                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                    <p className="text-slate-400 font-medium">No active enrollments found.</p>
                                    <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-widest">Enroll in a batch to see fee status</p>
                                </div>
                            )}
                        </div>

                        {/* Transport Fees Section */}
                        {(() => {
                            const filteredTransportFees = (!isVocational && selectedSessionId) 
                                ? (studentData?.transportFees || []).filter(f => f.session?._id === selectedSessionId || f.session === selectedSessionId)
                                : (studentData?.transportFees || []);
                            
                            if (!isTransportEnabled || filteredTransportFees.length === 0) return null;

                            return (
                                <div className="space-y-6 mt-8">
                                    <h3 className="text-lg font-bold text-slate-900 px-1">Transport Fees</h3>
                                    <div className="grid gap-4">
                                        {filteredTransportFees.map(fee => {
                                        const paidAmount = fee.paidAmount || 0;
                                        const totalAmount = fee.totalAmount || 0;
                                        const isPaid = fee.status === 'paid';

                                        return (
                                            <Card key={fee._id} className="border-amber-100 bg-amber-50/10">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-4">
                                                        <div className="p-3 rounded-xl bg-amber-50 text-amber-600">
                                                            <Bus size={20} />
                                                        </div>
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <h4 className="font-bold text-slate-900">{fee.route?.name || "Transport Fee"}</h4>
                                                                {fee.preset?.name && (
                                                                    <span className="px-2 py-0.5 text-[10px] bg-amber-100 text-amber-700 rounded-full border border-amber-200 uppercase font-medium">
                                                                        {fee.preset.name}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="text-xs text-slate-500">Vehicle: {fee.vehicle?.registrationNumber || "N/A"}</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-6">
                                                        <div className="text-right">
                                                            <div className="text-xl font-black text-slate-900">
                                                                ₹{paidAmount.toLocaleString()}
                                                                <span className="text-xs text-slate-400 font-medium ml-1">/ {totalAmount.toLocaleString()}</span>
                                                            </div>
                                                            <p className={`text-xs font-bold ${isPaid ? 'text-emerald-500' : 'text-amber-500'}`}>
                                                                {isPaid ? 'Fully Paid' : `Pending: ₹${Math.max(0, totalAmount - paidAmount).toLocaleString()}`}
                                                            </p>
                                                        </div>
                                                        <div className="flex gap-2">
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                onClick={() => window.open(`/admin/transport/receipts/${fee._id}`, '_blank')}
                                                                title="View Receipt"
                                                            >
                                                                <FileText size={16} className="text-slate-400 hover:text-amber-600" />
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                onClick={() => handleDeleteTransportFee(fee._id, fee.paidAmount ?? 0)}
                                                                title="Cancel Service & Delete Record"
                                                            >
                                                                <Trash2 size={16} className="text-slate-400 hover:text-red-600" />
                                                            </Button>
                                                            {!isPaid && (
                                                                <Button size="sm" variant="outline" className="border-amber-200 text-amber-700 hover:bg-amber-100" onClick={() => openTransportPaymentModal(fee)}>
                                                                    Pay Transport
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </Card>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })()}

                        {/* Hostel Fees Section */}
                        {(() => {
                            const filteredHostelAllotments = (!isVocational && selectedSessionId)
                                ? (studentData?.hostelAllotments || []).filter(a => a.session?._id === selectedSessionId || a.session === selectedSessionId)
                                : (studentData?.hostelAllotments || []);
                                
                            if (!isHostelEnabled || filteredHostelAllotments.length === 0) return null;

                            return (
                                <div className="space-y-6 mt-8">
                                    <h3 className="text-lg font-bold text-slate-900 px-1">Hostel Fees</h3>
                                    <div className="grid gap-4">
                                        {filteredHostelAllotments.map(allotment => {
                                        const paidAmount = allotment.paidAmount || 0;
                                        const totalAmount = allotment.totalAmount || 0;
                                        const isPaid = allotment.feeStatus === 'paid';

                                        return (
                                            <Card key={allotment._id} className="border-indigo-100 bg-indigo-50/10">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-4">
                                                        <div className="p-3 rounded-xl bg-indigo-50 text-indigo-600">
                                                            <Hotel size={20} />
                                                        </div>
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <h4 className="font-bold text-slate-900">
                                                                    {allotment.room?.roomNumber ? `Room ${allotment.room.roomNumber}` : 'Hostel Fee'}
                                                                </h4>
                                                                {allotment.block?.blockName && (
                                                                    <span className="px-2 py-0.5 text-[10px] bg-indigo-100 text-indigo-700 rounded-full border border-indigo-200 uppercase font-medium">
                                                                        {allotment.block.blockName}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="text-xs text-slate-500 capitalize">Billing Plan: {allotment.billingCycle} (₹{allotment.feePerCycle?.toLocaleString()}/cycle)</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-6">
                                                        <div className="text-right">
                                                            <div className="text-xl font-black text-slate-900">
                                                                ₹{paidAmount.toLocaleString()}
                                                                <span className="text-xs text-slate-400 font-medium ml-1">/ {totalAmount.toLocaleString()}</span>
                                                            </div>
                                                            <p className={`text-xs font-bold ${isPaid ? 'text-emerald-500' : 'text-indigo-500'}`}>
                                                                {isPaid ? 'Fully Paid' : `Pending: ₹${Math.max(0, totalAmount - paidAmount).toLocaleString()}`}
                                                            </p>
                                                        </div>
                                                        <div className="flex gap-2">
                                                            {!isPaid && (
                                                                <Button size="sm" variant="outline" className="border-indigo-200 text-indigo-700 hover:bg-indigo-100" onClick={() => openHostelPaymentModal(allotment)}>
                                                                    Pay Hostel
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Render installments inside a table if there are installments */}
                                                {allotment.installments && allotment.installments.length > 0 && (
                                                    <div className="mt-4 pt-4 border-t border-slate-100 overflow-x-auto">
                                                        <table className="w-full text-left text-xs">
                                                            <thead>
                                                                <tr className="text-slate-400 uppercase font-semibold">
                                                                    <th className="pb-2">Period / Installment</th>
                                                                    <th className="pb-2">Amount</th>
                                                                    <th className="pb-2">Due Date</th>
                                                                    <th className="pb-2 text-right">Status</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100">
                                                                {allotment.installments.map((inst, index) => (
                                                                    <tr key={inst._id || index} className="text-slate-700">
                                                                        <td className="py-2">{inst.label}</td>
                                                                        <td className="py-2 font-semibold">₹{inst.amount?.toLocaleString()}</td>
                                                                        <td className="py-2 font-mono">
                                                                            {inst.dueDate && !isNaN(new Date(inst.dueDate)) 
                                                                                ? format(new Date(inst.dueDate), 'MMM d, yyyy') 
                                                                                : 'TBD'}
                                                                        </td>
                                                                        <td className="py-2 text-right">
                                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                                                inst.status === 'paid' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' :
                                                                                inst.status === 'overdue' ? 'bg-rose-50 text-rose-600 border border-rose-100' :
                                                                                'bg-amber-50 text-amber-600 border border-amber-100'
                                                                            }`}>
                                                                                {inst.status}
                                                                            </span>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}
                                            </Card>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })()}
                    </div>
                )}

                {activeTab === "follow-ups" && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between px-1">
                            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <History size={20} className="text-premium-blue" />
                                Fee Follow-up History
                            </h3>
                            <Button size="sm" onClick={() => setIsFollowUpModalOpen(true)}>
                                <Plus size={16} className="mr-2" />
                                Log New Follow-up
                            </Button>
                        </div>

                        {/* Follow-up Timeline */}
                        <div className="relative space-y-8 before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-slate-200 before:to-transparent">
                            {followUps.length > 0 ? (
                                followUps.map((fu, idx) => (
                                    <div key={fu._id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                                        {/* Icon Dot */}
                                        <div className="flex items-center justify-center w-10 h-10 rounded-full border border-white bg-slate-100 group-[.is-active]:bg-premium-blue text-slate-500 group-[.is-active]:text-white shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2">
                                            <MessageSquare size={16} />
                                        </div>
                                        {/* Content Card */}
                                        <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
                                            <div className="flex items-center justify-between space-x-2 mb-1">
                                                <div className="font-bold text-slate-900">{fu.staff?.fullName || 'Staff Member'}</div>
                                                <time className="font-mono text-xs text-slate-500">{format(new Date(fu.date), "MMM d, yyyy")}</time>
                                            </div>
                                            <div className="flex gap-2 mb-2">
                                                <Badge variant="soft" className="text-[10px] uppercase">{fu.method}</Badge>
                                                <Badge 
                                                    variant={fu.status === 'promised_payment' || fu.status === 'paid' ? 'success' : 'warning'} 
                                                    className="text-[10px] uppercase"
                                                >
                                                    {fu.status.replace('_', ' ')}
                                                </Badge>
                                            </div>
                                            <div className="text-slate-600 text-sm italic">
                                                &ldquo;{fu.response}&rdquo;
                                            </div>
                                            {fu.nextActionDate && (
                                                <div className="mt-3 pt-3 border-t border-dashed border-slate-100 flex items-center gap-2 text-[11px] font-bold text-premium-blue">
                                                    <Calendar size={12} />
                                                    Next Follow-up: {format(new Date(fu.nextActionDate), "MMM d, yyyy")}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="p-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                    <p className="text-slate-400 font-medium">No follow-up history found.</p>
                                    <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-widest leading-loose">
                                        Use follow-ups to track communication with students <br /> regarding pending fees and reminders.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === "attendance" && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between px-1">
                            <h3 className="text-lg font-bold text-slate-900">Attendance History</h3>
                            <div className="flex items-center gap-2 bg-slate-100 rounded-lg p-1">
                                <button onClick={() => handleMonthChange(-1)} className="p-1 hover:bg-white hover:shadow-sm rounded-md transition-all text-slate-500">
                                    <ChevronLeft size={18} />
                                </button>
                                <span className="text-sm font-bold text-slate-700 min-w-[100px] text-center">
                                    {format(currentMonth, "MMMM yyyy")}
                                </span>
                                <button onClick={() => handleMonthChange(1)} className="p-1 hover:bg-white hover:shadow-sm rounded-md transition-all text-slate-500">
                                    <ChevronRight size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Stats Overview */}
                        {attendanceStats && (
                            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                                <StatsBadge label="Present" value={attendanceStats.present} total={attendanceStats.total} color="emerald" />
                                <StatsBadge label="Absent" value={attendanceStats.absent} total={attendanceStats.total} color="red" />
                                <StatsBadge label="Late" value={attendanceStats.late} total={attendanceStats.total} color="amber" />
                                <StatsBadge label="Holidays" value={attendanceStats.holiday} total={attendanceStats.total} color="indigo" />
                                <div className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center">
                                    <span className="text-xl font-black text-slate-700">
                                        {attendanceStats.total > 0
                                            ? Math.round(((attendanceStats.present + attendanceStats.late) / attendanceStats.total) * 100)
                                            : 0}%
                                    </span>
                                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-60">Attendance Rate</span>
                                </div>
                            </div>
                        )}

                        {/* Calendar Grid */}
                        <Card className="p-6">
                            <div className="grid grid-cols-7 gap-1 mb-2">
                                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => (
                                    <div key={day} className="text-center text-xs font-bold text-slate-400 uppercase tracking-widest py-2">
                                        {day}
                                    </div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-1">
                                {eachDayOfInterval({
                                    start: startOfWeek(startOfMonth(currentMonth)),
                                    end: endOfWeek(endOfMonth(currentMonth))
                                }).map((day, idx) => {
                                    // Find record for this day
                                    const record = attendanceData.find(a => isSameDay(new Date(a.date), day));
                                    const isCurrentMonth = isSameMonth(day, currentMonth);

                                    let statusColor = "bg-slate-50 text-slate-300";
                                    let icon = null;

                                    if (record) {
                                        if (record.status === 'present') {
                                            statusColor = "bg-emerald-100 text-emerald-600 border border-emerald-200";
                                            icon = <CheckCircle size={14} />;
                                        } else if (record.status === 'absent') {
                                            statusColor = "bg-rose-100 text-rose-600 border border-rose-200";
                                            icon = <XCircle size={14} />;
                                        } else if (record.status === 'late') {
                                            statusColor = "bg-amber-100 text-amber-600 border border-amber-200";
                                            icon = <Clock size={14} />;
                                        } else if (record.status === 'excused') {
                                            statusColor = "bg-blue-100 text-blue-600 border border-blue-200";
                                            icon = <AlertCircle size={14} />;
                                        } else if (record.status === 'holiday') {
                                            statusColor = "bg-indigo-100 text-indigo-600 border border-indigo-200";
                                            icon = <Calendar size={14} />;
                                        }
                                    }

                                    return (
                                        <div
                                            key={idx}
                                            className={`
                                                min-h-[80px] p-2 rounded-lg flex flex-col items-start justify-between transition-all
                                                ${isCurrentMonth ? statusColor : "opacity-30 bg-slate-50"}
                                            `}
                                        >
                                            <span className={`text-xs font-bold ${isCurrentMonth ? "text-slate-700" : "text-slate-300"}`}>
                                                {format(day, "d")}
                                            </span>
                                            {isCurrentMonth && record && (
                                                <div className="self-end" title={record.remarks || record.status}>
                                                    {icon}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </Card>
                    </div>
                )}

                {activeTab === "documents" && (
                    <div className="space-y-8 animate-fade-in">
                        {/* ─── SECTION 1: Issued Certificates & Formal Documents ─── */}
                        <div className="space-y-4">
                            <div className="flex items-center justify-between px-1">
                                <div>
                                    <h3 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                                        <Award className="text-slate-900" size={22} />
                                        <span>Issued Certificates & Formal Documents</span>
                                    </h3>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                                        Officially issued documents (Bonafide, Leaving Certificate, etc.)
                                    </p>
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => router.push("/admin/certificate-management")}
                                    className="text-xs flex items-center gap-1.5"
                                >
                                    <span>Certificate Management</span>
                                </Button>
                            </div>

                            {loadingCertificates ? (
                                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200/80">
                                    <p className="text-xs text-slate-500 font-medium">Loading certificates...</p>
                                </div>
                            ) : issuedCertificates.length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {issuedCertificates.map(cert => (
                                        <Card key={cert._id} className="p-4 border border-slate-200 bg-white hover:border-slate-300 transition-all flex flex-col justify-between space-y-3">
                                            <div className="flex items-start gap-3">
                                                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                                                    <Award size={20} />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-1">
                                                        <h4 className="text-sm font-bold text-slate-900 truncate">
                                                            {cert.template?.templateName || cert.template?.category || "Certificate"}
                                                        </h4>
                                                    </div>
                                                    <p className="text-[11px] font-mono font-semibold text-slate-600 mt-0.5">
                                                        SN: {cert.certificateNumber}
                                                    </p>
                                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                                        Issued: {cert.issueDate ? format(new Date(cert.issueDate), "dd MMM yyyy") : "N/A"}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                                                <Badge
                                                    variant={cert.visibleToStudent ? "success" : "neutral"}
                                                    className="text-[9px] uppercase tracking-wider"
                                                >
                                                    {cert.visibleToStudent ? "Visible to Student" : "Hidden from Student"}
                                                </Badge>
                                                <div className="flex items-center gap-1.5">
                                                    <a
                                                        href={`/api/v1/students/certificates/${cert._id}/download`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                                                    >
                                                        <Download size={12} />
                                                        <span>Download PDF</span>
                                                    </a>
                                                </div>
                                            </div>
                                        </Card>
                                    ))}
                                </div>
                            ) : (
                                <div className="p-6 bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 text-center">
                                    <p className="text-xs text-slate-500 font-medium">
                                        No formal certificates issued for this student yet.
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="h-px bg-slate-200 my-4" />

                        {/* ─── SECTION 2: Document Vault (Identity Proofs & Uploads) ─── */}
                        <div className="flex items-center justify-between px-1">
                            <div>
                                <h3 className="text-xl font-black text-slate-900 tracking-tight">Document Vault</h3>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                                    Secure storage for identity proofs and academic records
                                </p>
                            </div>
                            <Button 
                                onClick={() => setUploadDocModalOpen(true)}
                                size="sm" 
                                className="flex items-center gap-2"
                            >
                                <Plus size={16} />
                                <span>Upload Document</span>
                            </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {studentData?.documents?.length > 0 ? (
                                studentData.documents.map((doc) => (
                                    <Card key={doc._id} className="p-0 overflow-hidden group hover:border-premium-blue/30 transition-all duration-300">
                                        <div className="p-4 flex items-start gap-4">
                                            <div className={cn(
                                                "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm border",
                                                doc.category === 'Aadhar' ? "bg-blue-50 border-blue-100 text-blue-600" :
                                                doc.category === 'Marksheet' ? "bg-amber-50 border-amber-100 text-amber-600" :
                                                doc.category === 'Certificate' ? "bg-emerald-50 border-emerald-100 text-emerald-600" :
                                                "bg-slate-50 border-slate-100 text-slate-400"
                                            )}>
                                                <FileText size={20} />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <h4 className="text-sm font-bold text-slate-900 truncate" title={doc.name}>
                                                    {doc.name}
                                                </h4>
                                                <div className="flex items-center gap-2 mt-1">
                                                    <Badge variant="neutral" className="text-[9px] uppercase tracking-tighter">
                                                        {doc.category}
                                                    </Badge>
                                                    <span className="text-[9px] font-bold text-slate-400 uppercase">
                                                        {format(new Date(doc.uploadedAt), "dd MMM yyyy")}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="bg-slate-50/50 p-2 border-t border-slate-50 flex items-center justify-end gap-1">
                                            <a 
                                                href={doc.url} 
                                                target="_blank" 
                                                rel="noopener noreferrer"
                                                className="p-2 text-slate-400 hover:text-premium-blue hover:bg-white rounded-lg transition-all"
                                                title="View"
                                            >
                                                <Eye size={14} />
                                            </a>
                                            <button 
                                                onClick={() => {
                                                    const link = document.createElement('a');
                                                    link.href = doc.url;
                                                    link.download = doc.name;
                                                    document.body.appendChild(link);
                                                    link.click();
                                                    document.body.removeChild(link);
                                                }}
                                                className="p-2 text-slate-400 hover:text-premium-blue hover:bg-white rounded-lg transition-all"
                                                title="Download"
                                            >
                                                <Download size={14} />
                                            </button>
                                            <button 
                                                onClick={() => handleDeleteDoc(doc._id)}
                                                className="p-2 text-slate-400 hover:text-red-600 hover:bg-white rounded-lg transition-all"
                                                title="Delete"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </Card>
                                ))
                            ) : (
                                <div className="col-span-full py-20 flex flex-col items-center justify-center text-center bg-slate-50/50 rounded-3xl border border-dashed border-slate-200">
                                    <div className="w-16 h-16 bg-white rounded-3xl flex items-center justify-center text-slate-200 mb-4 shadow-sm">
                                        <Shield size={32} />
                                    </div>
                                    <h4 className="text-slate-900 font-bold">No Documents Yet</h4>
                                    <p className="text-slate-400 text-xs mt-1 max-w-[200px]">
                                        Upload Aadhar, Marksheets, or Certificates for this student.
                                    </p>
                                    <Button 
                                        variant="ghost" 
                                        size="sm" 
                                        className="mt-6"
                                        onClick={() => setUploadDocModalOpen(true)}
                                    >
                                        <Plus size={16} className="mr-2" />
                                        Upload Your First Document
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === "timeline" && (
                    <div className="space-y-6 animate-fade-in">
                        <div className="flex items-center justify-between px-1">
                            <div>
                                <h3 className="text-xl font-black text-slate-900 tracking-tight">Student Timeline</h3>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                                    Track achievements, milestones, and disciplinary notes
                                </p>
                            </div>
                            <Button 
                                onClick={() => {
                                    setEditingTimelineEvent(null);
                                    setTimelineFormData({
                                        title: "",
                                        description: "",
                                        category: "general",
                                        photoUrl: "",
                                        date: format(new Date(), "yyyy-MM-dd")
                                    });
                                    setIsTimelineModalOpen(true);
                                }}
                                size="sm" 
                                className="flex items-center gap-2"
                            >
                                <Plus size={16} />
                                <span>Log Timeline Event</span>
                            </Button>
                        </div>

                        {timelineLoading ? (
                            <div className="p-12"><LoadingSpinner /></div>
                        ) : timelineEvents.length === 0 ? (
                            <div className="py-20 flex flex-col items-center justify-center text-center bg-slate-50/50 rounded-3xl border border-dashed border-slate-200">
                                <div className="w-16 h-16 bg-white rounded-3xl flex items-center justify-center text-slate-200 mb-4 shadow-sm">
                                    <Award size={32} />
                                </div>
                                <h4 className="text-slate-900 font-bold">No Timeline Events Yet</h4>
                                <p className="text-slate-400 text-xs mt-1 max-w-[250px]">
                                    Log academic achievements, disciplinary logs, or school milestones for this student.
                                </p>
                            </div>
                        ) : (
                            <div className="relative border-l border-slate-200 ml-4 pl-8 space-y-8 py-2">
                                {timelineEvents.map((event) => {
                                    let bg = "bg-slate-50 border-slate-100";
                                    let badgeVar = "neutral";
                                    let borderStyle = "border-slate-200";

                                    if (event.status === "pending") {
                                        bg = "bg-amber-50/70 border-amber-100";
                                        badgeVar = "warning";
                                        borderStyle = "border-amber-200";
                                    } else if (event.category === "achievement") {
                                        bg = "bg-emerald-50/50 border-emerald-100";
                                        badgeVar = "success";
                                        borderStyle = "border-emerald-200";
                                    } else if (event.category === "disciplinary") {
                                        bg = "bg-rose-50/50 border-rose-100";
                                        badgeVar = "danger";
                                        borderStyle = "border-rose-200";
                                    } else if (event.category === "milestone") {
                                        bg = "bg-blue-50/50 border-blue-100";
                                        badgeVar = "info";
                                        borderStyle = "border-blue-200";
                                    }

                                    return (
                                        <div key={event._id} className="relative group">
                                            {/* Bullet pin */}
                                            <div className={`absolute -left-[41px] top-1.5 w-5 h-5 rounded-full border-4 bg-white flex items-center justify-center shadow-sm ${borderStyle}`} />

                                            <Card className={`border shadow-sm overflow-hidden ${bg}`}>
                                                <div className="p-5 space-y-3">
                                                    <div className="flex flex-wrap items-start justify-between gap-4">
                                                        <div className="space-y-1">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                                                                    <Calendar size={12} />
                                                                    {format(new Date(event.date), "dd MMM yyyy")}
                                                                </span>
                                                                <Badge variant={badgeVar} className="capitalize">
                                                                    {event.status === "pending" ? "Pending Approval" : event.category}
                                                                </Badge>
                                                            </div>
                                                            <h4 className="text-base font-bold text-slate-900">{event.title}</h4>
                                                        </div>

                                                        <div className="flex items-center gap-1.5">
                                                            {event.status === "pending" && (
                                                                <Button
                                                                    size="xs"
                                                                    variant="success"
                                                                    className="px-2.5 py-1 text-xs"
                                                                    onClick={() => handleApproveTimelineEvent(event._id)}
                                                                >
                                                                    Approve
                                                                </Button>
                                                            )}
                                                            <Button
                                                                size="xs"
                                                                variant="outline"
                                                                onClick={() => {
                                                                    setEditingTimelineEvent(event);
                                                                    setTimelineFormData({
                                                                        title: event.title,
                                                                        description: event.description,
                                                                        category: event.category,
                                                                        photoUrl: event.photoUrl || "",
                                                                        date: format(new Date(event.date), "yyyy-MM-dd")
                                                                    });
                                                                    setIsTimelineModalOpen(true);
                                                                }}
                                                            >
                                                                Edit
                                                            </Button>
                                                            <Button
                                                                size="xs"
                                                                variant="outline"
                                                                className="text-red-600 border-red-100 hover:bg-red-50"
                                                                onClick={() => handleDeleteTimelineEvent(event._id)}
                                                            >
                                                                Delete
                                                            </Button>
                                                        </div>
                                                    </div>

                                                    <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{event.description}</p>

                                                    {event.photoUrl && (
                                                        <div className="relative max-w-md overflow-hidden rounded-xl border border-slate-100 bg-white p-1">
                                                            <img 
                                                                src={event.photoUrl} 
                                                                alt={event.title} 
                                                                className="max-h-60 w-full object-cover rounded-lg"
                                                                crossOrigin="anonymous"
                                                            />
                                                        </div>
                                                    )}

                                                    <div className="text-[10px] text-slate-400 font-medium pt-1 border-t border-slate-100/50">
                                                        Logged by: {event.createdBy?.fullName || "System"} {event.status === "pending" ? "(Unapproved Student Submission)" : ""}
                                                    </div>
                                                </div>
                                            </Card>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Timeline Event Modal */}
            <Modal
                isOpen={isTimelineModalOpen}
                onClose={() => setIsTimelineModalOpen(false)}
                title={editingTimelineEvent ? "Edit Timeline Event" : "Log Timeline Event"}
            >
                <form onSubmit={handleSubmitTimelineEvent} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Title *</label>
                        <Input
                            placeholder="E.g. 1st Prize in Science Exhibition"
                            value={timelineFormData.title}
                            onChange={(e) => setTimelineFormData({ ...timelineFormData, title: e.target.value })}
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Category</label>
                            <Select
                                value={timelineFormData.category}
                                onChange={(e) => setTimelineFormData({ ...timelineFormData, category: e.target.value })}
                                options={[
                                    { value: "general", label: "General Log" },
                                    { value: "achievement", label: "Academic Achievement" },
                                    { value: "milestone", label: "School Milestone" },
                                    { value: "disciplinary", label: "Disciplinary Log" }
                                ]}
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Event Date</label>
                            <Input
                                type="date"
                                value={timelineFormData.date}
                                onChange={(e) => setTimelineFormData({ ...timelineFormData, date: e.target.value })}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Description *</label>
                        <textarea
                            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                            placeholder="Provide details about this milestone or log entry..."
                            rows={4}
                            value={timelineFormData.description}
                            onChange={(e) => setTimelineFormData({ ...timelineFormData, description: e.target.value })}
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600 uppercase mb-1">Attachment / Photo</label>
                        <div className="flex items-center gap-4">
                            <label className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 cursor-pointer transition-colors shadow-sm">
                                <Camera size={16} className="text-slate-500" />
                                <span>{timelineUploading ? "Uploading..." : "Upload Image"}</span>
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleImageUploadTimeline}
                                    disabled={timelineUploading}
                                    className="hidden"
                                />
                            </label>

                            {timelineFormData.photoUrl && (
                                <div className="flex items-center gap-2 text-xs text-emerald-600 font-bold">
                                    <Camera size={14} />
                                    <span>Attachment Attached!</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex gap-3 justify-end pt-4 border-t border-slate-100">
                        <Button type="button" variant="ghost" onClick={() => setIsTimelineModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={timelineSubmitting || timelineUploading}>
                            {timelineSubmitting ? "Saving..." : "Save Event"}
                        </Button>
                    </div>
                </form>
            </Modal>


            {/* Edit Profile Modal */}
            <Modal
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                title="Edit Student Profile"
                size="xl"
            >
                <form onSubmit={handleUpdateStudent} className="space-y-6">
                    <EditModalContent 
                        formData={formData} 
                        setFormData={setFormData} 
                        uploading={uploading} 
                        handleFileChange={handleFileChange} 
                        courses={courses}
                        transportRoutes={transportRoutes}
                        transportVehicles={transportVehicles}
                        transportPresets={transportPresets}
                        studentData={studentData}
                        selectedSessionId={selectedSessionId}
                        isSchool={isSchool}
                        isCollege={isCollege}
                        isClassBasedCollege={isClassBasedCollege}
                        isVocational={isVocational}
                        isRteEnabled={isRteEnabled}
                        isTransportEnabled={isTransportEnabled}
                    />
                    <div className="flex justify-end gap-3 pt-6 border-t border-slate-50">
                        <Button type="button" variant="ghost" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
                        <Button type="submit" size="lg">Save All Changes</Button>
                    </div>
                </form>
            </Modal>

            {/* Upload Document Modal */}
            <Modal
                isOpen={uploadDocModalOpen}
                onClose={() => setUploadDocModalOpen(false)}
                title="Upload Document"
                size="md"
            >
                <form onSubmit={handleUploadDoc} className="space-y-6">
                    <div className="space-y-4">
                        <Input
                            label="Document Name"
                            placeholder="e.g. Aadhar Card, Marksheet"
                            value={docFormData.name}
                            onChange={(e) => setDocFormData({ ...docFormData, name: e.target.value })}
                            required
                        />
                        <Select
                            label="Category"
                            value={docFormData.category}
                            onChange={(val) => setDocFormData({ ...docFormData, category: val })}
                            options={[
                                { label: "Aadhar", value: "Aadhar" },
                                { label: "Photo", value: "Photo" },
                                { label: "Marksheet", value: "Marksheet" },
                                { label: "Certificate", value: "Certificate" },
                                { label: "Birth Certificate", value: "Birth Certificate" },
                                { label: "Previous TC", value: "Previous TC" },
                                { label: "Other", value: "Other" }
                            ]}
                        />
                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">File (PDF or Image)</label>
                            <div className="relative group">
                                <input 
                                    type="file" 
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                                    onChange={handleDocFileChange}
                                    accept="image/*,.pdf"
                                />
                                <div className={cn(
                                    "p-8 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all",
                                    docFormData.file ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200 group-hover:border-premium-blue group-hover:bg-blue-50/50"
                                )}>
                                    <UploadCloud size={32} className={cn(
                                        "mb-2",
                                        docFormData.file ? "text-emerald-500" : "text-slate-300 group-hover:text-premium-blue"
                                    )} />
                                    {docFormData.file ? (
                                        <div className="text-center">
                                            <p className="text-sm font-bold text-emerald-700 truncate max-w-[200px]">{docFormData.file.name}</p>
                                            <p className="text-[10px] text-emerald-600 font-medium">{(docFormData.file.size / 1024 / 1024).toFixed(2)} MB</p>
                                        </div>
                                    ) : (
                                        <div className="text-center">
                                            <p className="text-sm font-bold text-slate-600 tracking-tight leading-tight italic">Drag or click to browse</p>
                                            <p className="text-[10px] text-slate-400 font-medium uppercase mt-1 tracking-widest leading-loose">Max size: 10MB</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex justify-end gap-3 pt-6 border-t border-slate-50">
                        <Button type="button" variant="ghost" onClick={() => setUploadDocModalOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={isUploadingDoc}>
                            {isUploadingDoc ? <LoadingSpinner size="sm" className="mr-2" /> : <Plus size={16} className="mr-2" />}
                            {isUploadingDoc ? "Uploading..." : "Start Upload"}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Enrollment Modal */}
            <Modal
                isOpen={isEnrollModalOpen}
                onClose={() => setIsEnrollModalOpen(false)}
                title={`Enroll in New ${isSchool ? "Class" : "Course"}`}
            >
                <form onSubmit={handleEnrollStudent} className="space-y-6">
                    <div className="space-y-4">
                        <div className="space-y-1">
                            <Select
                                label={`Select ${isSchool ? "Class" : "Course or Package"}`}
                                value={selectedBundle ? `bundle_${selectedBundle}` : selectedCourse}
                                onChange={(val) => {
                                    if (val.startsWith("bundle_")) {
                                        const bId = val.replace("bundle_", "");
                                        setSelectedBundle(bId);
                                        setSelectedCourse("");
                                        setSelectedBatch("");
                                        setCourseBatches([]);
                                        fetchBatchesForBundle(bId);
                                    } else {
                                        setSelectedBundle("");
                                        setSelectedCourse(val);
                                        setSelectedBatch("");
                                        setCourseBatches([]);
                                        if (val) fetchBatchesForCourse(val);
                                    }
                                }}
                                options={[
                                    { label: `-- Choose a ${isSchool ? "Class" : "Course or Package"} --`, value: "" },
                                    ...(courseBundles.filter(b => b.isActive !== false).length > 0 ? [
                                        { label: "── COURSE PACKAGES / SPECIAL OFFERS ──", value: "header_bundles", disabled: true },
                                        ...courseBundles.filter(b => b.isActive !== false).map(b => ({
                                            label: `${b.title} (${b.code}) — ₹${b.bundlePrice?.toLocaleString()} [Includes ${b.courses?.length || 0} Courses]`,
                                            value: `bundle_${b._id}`
                                        })),
                                        { label: "── INDIVIDUAL COURSES ──", value: "header_courses", disabled: true }
                                    ] : []),
                                    ...courses.map(course => ({
                                        label: `${course.name} (${course.code}) — ₹${(course.fees?.amount || 0).toLocaleString()}`,
                                        value: course._id
                                    }))
                                ]}
                            />
                        </div>

                        {selectedBundle && (() => {
                            const bObj = courseBundles.find(b => b._id === selectedBundle);
                            if (!bObj) return null;
                            const courseNames = (bObj.courses || []).map(c => c.name || c.code || 'Course').join(', ');
                            return (
                                <div className="p-3 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl space-y-1 animate-fade-in">
                                    <div className="flex items-center justify-between text-xs font-bold text-blue-900">
                                        <span>Course Package Offer Applied</span>
                                        <span className="text-emerald-600 font-extrabold">Package Price: ₹{bObj.bundlePrice?.toLocaleString()}</span>
                                    </div>
                                    <p className="text-[11px] text-slate-600">
                                        Included Courses: <span className="font-semibold text-slate-800">{courseNames}</span>
                                    </p>
                                </div>
                            );
                        })()}

                        {(selectedCourse || selectedBundle) && (
                            <div className="space-y-1 animate-fade-in">
                                <Select
                                    label={`Select ${isSchool ? "Section" : "Batch"}`}
                                    value={selectedBatch}
                                    onChange={(val) => setSelectedBatch(val)}
                                    options={[
                                        { label: `-- Choose a ${isSchool ? "Section" : "Batch"} --`, value: "" },
                                        ...courseBatches.map(batch => {
                                            const startDate = batch.schedule?.startDate ? new Date(batch.schedule.startDate) : null;
                                            const dateStr = startDate && !isNaN(startDate) ? format(startDate, "MMM d") : "TBD";
                                            return {
                                                label: `${batch.name} (Starts: ${dateStr})`,
                                                value: batch._id
                                            };
                                        })
                                    ]}
                                />
                                {courseBatches.length === 0 && (
                                    <div className="px-1">
                                        {selectedBundle ? (
                                            <div className="flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                                                <span className="text-amber-500 mt-0.5">⚠</span>
                                                <div className="text-xs text-amber-700">
                                                    <span className="font-bold">No batch exists for this bundle offer yet.</span>
                                                    {" "}<a href="/admin/batches" target="_blank" rel="noreferrer" className="underline font-bold">Create a Bundle Batch first →</a>
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="text-xs text-amber-500 font-medium">No active batches for this course.</p>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {selectedCourse && feePresets.length > 0 && (
                            <div className="space-y-1 animate-fade-in">
                                <Select
                                    label={`Fee Structure (Optional)`}
                                    value={selectedPreset}
                                    onChange={(val) => setSelectedPreset(val)}
                                    options={[
                                        { label: "-- Use Default Fee --", value: "" },
                                        ...feePresets.map(p => {
                                            const subjectList = p.subjects?.length > 0 
                                                ? ` (${p.subjects.map(s => s.code || s.name).join(', ')})` 
                                                : '';
                                            return {
                                                label: `${p.name}${subjectList} - ₹${p.amount.toLocaleString()}`,
                                                value: p._id
                                            };
                                        })
                                    ]}
                                />
                                <p className="text-[11px] text-slate-400 italic px-1">
                                    Choose a subject combination to apply its specific fee.
                                </p>
                            </div>
                        )}

                        {selectedBatch && (
                            <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50/50 space-y-4 animate-fade-in">
                                <label className="flex items-center gap-2.5 cursor-pointer">
                                    <input 
                                        type="checkbox" 
                                        checked={configureInstallments}
                                        onChange={(e) => setConfigureInstallments(e.target.checked)}
                                        className="rounded border-slate-300 text-premium-blue focus:ring-premium-blue w-4 h-4"
                                    />
                                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">Configure Installment Plan?</span>
                                </label>
                                
                                {configureInstallments && (
                                    <div className="space-y-4 pt-2 border-t border-slate-100/80 animate-fade-in">
                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Installments Count</label>
                                                <input 
                                                    type="number" 
                                                    min="2" 
                                                    max="12"
                                                    value={numInstallments}
                                                    onChange={(e) => setNumInstallments(Math.max(2, parseInt(e.target.value) || 2))}
                                                    className="w-full text-xs p-2 bg-white border border-slate-200 rounded-xl focus:border-premium-blue focus:ring-premium-blue font-bold text-slate-700"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Billing Interval</label>
                                                <select
                                                    value={installmentInterval}
                                                    onChange={(e) => setInstallmentInterval(e.target.value)}
                                                    className="w-full text-xs p-2 bg-white border border-slate-200 rounded-xl focus:border-premium-blue focus:ring-premium-blue font-bold text-slate-700"
                                                >
                                                    <option value="monthly">Monthly</option>
                                                    <option value="quarterly">Quarterly</option>
                                                    <option value="custom">Bi-Weekly</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                                            {enrollmentInstallments.map((inst, index) => (
                                                <div key={index} className="flex gap-2 items-center p-2 bg-white rounded-xl border border-slate-100 shadow-sm">
                                                    <span className="text-[10px] font-black text-slate-400 bg-slate-50 w-5 h-5 rounded-full flex items-center justify-center border border-slate-100">
                                                        #{index + 1}
                                                    </span>
                                                    <div className="flex-1">
                                                        <input 
                                                            type="number"
                                                            value={inst.amount}
                                                            onChange={(e) => handleEnrollmentInstallmentChange(index, 'amount', e.target.value)}
                                                            placeholder="Amount"
                                                            className="w-full text-xs p-1.5 border border-slate-100 rounded-lg text-slate-700 font-bold focus:border-premium-blue focus:ring-0"
                                                        />
                                                    </div>
                                                    <div className="flex-1">
                                                        <input 
                                                            type="date"
                                                            value={inst.dueDate}
                                                            onChange={(e) => handleEnrollmentInstallmentChange(index, 'dueDate', e.target.value)}
                                                            className="w-full text-xs p-1.5 border border-slate-100 rounded-lg text-slate-700 font-medium focus:border-premium-blue focus:ring-0"
                                                        />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        {(() => {
                                            const expected = getEnrollmentTotalAmount();
                                            const currentSum = enrollmentInstallments.reduce((sum, inst) => sum + (parseFloat(inst.amount) || 0), 0);
                                            const matches = Math.abs(currentSum - expected) < 0.01;
                                            return (
                                                <div className={`p-2.5 rounded-xl text-center text-xs font-bold border transition-colors ${
                                                    matches 
                                                        ? 'bg-emerald-50 border-emerald-100 text-emerald-700' 
                                                        : 'bg-red-50 border-red-100 text-red-700'
                                                }`}>
                                                    {matches 
                                                        ? `✓ Plan Configured Correctly! Sum matches ₹${expected.toLocaleString()}`
                                                        : `⚠ Mismatch: Split Sum is ₹${currentSum.toLocaleString()} (Must be exactly ₹${expected.toLocaleString()})`
                                                    }
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <div className="flex justify-end gap-3 pt-4 border-t border-slate-50">
                        <Button type="button" variant="ghost" onClick={() => setIsEnrollModalOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={!selectedBatch || isEnrolling}>
                            {isEnrolling ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                                    Enrolling...
                                </>
                            ) : `Enroll Student`}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Manage Installments Modal */}
            <Modal
                isOpen={isInstallmentsModalOpen}
                onClose={() => setIsInstallmentsModalOpen(false)}
                title="Manage Fee Installment Plan"
            >
                <form onSubmit={handleSaveInstallmentPlan} className="space-y-6">
                    {selectedFee && (
                        <div className="space-y-4">
                            {/* Financial Summary Info */}
                            {(() => {
                                const expectedTotal = selectedFee.totalAmount - (selectedFee.discount?.amount || 0) + (selectedFee.extraCharges?.amount || 0);
                                const paidAmount = selectedFee.paidAmount || 0;
                                const unpaidRemaining = Math.max(0, expectedTotal - paidAmount);
                                
                                return (
                                    <div className="grid grid-cols-3 gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-center">
                                        <div>
                                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Expected Total</p>
                                            <p className="text-sm font-black text-slate-700 mt-0.5">₹{expectedTotal.toLocaleString()}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Total Paid</p>
                                            <p className="text-sm font-black text-emerald-600 mt-0.5">₹{paidAmount.toLocaleString()}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Unpaid Balance</p>
                                            <p className="text-sm font-black text-amber-600 mt-0.5">₹{unpaidRemaining.toLocaleString()}</p>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Split Configuration Panel */}
                            {(() => {
                                const expectedTotal = selectedFee.totalAmount - (selectedFee.discount?.amount || 0) + (selectedFee.extraCharges?.amount || 0);
                                const paidAmount = selectedFee.paidAmount || 0;
                                const unpaidRemaining = Math.max(0, expectedTotal - paidAmount);

                                if (unpaidRemaining <= 0) return null;

                                return (
                                    <div className="p-3.5 rounded-2xl border border-blue-50 bg-blue-50/10 space-y-3">
                                        <div className="flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-premium-blue animate-pulse" />
                                            <h4 className="text-[10px] font-black text-premium-blue uppercase tracking-widest">Auto Split Remaining Balance</h4>
                                        </div>
                                        
                                        <div className="flex gap-2 items-end">
                                            <div className="flex-1 space-y-1">
                                                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Parts</label>
                                                <input 
                                                    id="split_parts_input"
                                                    type="number"
                                                    min="1"
                                                    max="12"
                                                    defaultValue="3"
                                                    className="w-full text-xs p-1.5 bg-white border border-slate-200 rounded-xl text-slate-700 font-bold"
                                                />
                                            </div>
                                            <div className="flex-1 space-y-1">
                                                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Interval</label>
                                                <select
                                                    id="split_interval_select"
                                                    className="w-full text-xs p-1.5 bg-white border border-slate-200 rounded-xl text-slate-700 font-bold"
                                                >
                                                    <option value="monthly">Monthly</option>
                                                    <option value="quarterly">Quarterly</option>
                                                    <option value="custom">Bi-Weekly</option>
                                                </select>
                                            </div>
                                            <Button 
                                                type="button" 
                                                size="sm"
                                                className="h-[32px] px-3 font-bold text-xs"
                                                onClick={() => {
                                                    const partsVal = parseInt(document.getElementById('split_parts_input')?.value) || 3;
                                                    const intervalVal = document.getElementById('split_interval_select')?.value || 'monthly';
                                                    handleGenerateManageInstallments(partsVal, intervalVal);
                                                }}
                                            >
                                                Split
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Interactive Installment Schedules List */}
                            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Installment Schedule Details</label>
                                {manageInstallmentsList.map((inst, index) => {
                                    const isPaid = inst.status === 'paid';
                                    return (
                                        <div 
                                            key={index}
                                            className={`p-2.5 rounded-xl border flex gap-3 items-center shadow-sm relative transition-all ${
                                                isPaid 
                                                    ? 'bg-emerald-50/40 border-emerald-100/60' 
                                                    : 'bg-white border-slate-100'
                                            }`}
                                        >
                                            <div className="flex flex-col items-center justify-center">
                                                <span className={`text-[9px] font-black w-6 h-6 rounded-full flex items-center justify-center border ${
                                                    isPaid 
                                                        ? 'bg-emerald-100 border-emerald-200 text-emerald-700' 
                                                        : 'bg-slate-50 border-slate-200 text-slate-400'
                                                }`}>
                                                    #{index + 1}
                                                </span>
                                            </div>

                                            <div className="flex-1 grid grid-cols-2 gap-2">
                                                <div className="space-y-0.5">
                                                    <span className="text-[9px] text-slate-400 uppercase font-black tracking-wider">Amount</span>
                                                    <input 
                                                        type="number"
                                                        value={inst.amount}
                                                        onChange={(e) => handleManageInstallmentChange(index, 'amount', e.target.value)}
                                                        disabled={isPaid}
                                                        className="w-full text-xs p-1.5 border border-slate-100 rounded-lg text-slate-700 font-black disabled:bg-slate-50 disabled:text-slate-500 focus:border-premium-blue"
                                                    />
                                                </div>
                                                <div className="space-y-0.5">
                                                    <span className="text-[9px] text-slate-400 uppercase font-black tracking-wider">Due Date</span>
                                                    <input 
                                                        type="date"
                                                        value={inst.dueDate ? format(new Date(inst.dueDate), "yyyy-MM-dd") : ""}
                                                        onChange={(e) => handleManageInstallmentChange(index, 'dueDate', e.target.value)}
                                                        disabled={isPaid}
                                                        className="w-full text-xs p-1.5 border border-slate-100 rounded-lg text-slate-700 font-medium disabled:bg-slate-50 disabled:text-slate-500 focus:border-premium-blue"
                                                    />
                                                </div>
                                            </div>

                                            {!isPaid ? (
                                                <Button 
                                                    type="button"
                                                    size="xs"
                                                    variant="ghost"
                                                    className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded-lg"
                                                    onClick={() => handleDeleteManageInstallment(index)}
                                                >
                                                    <Trash2 size={14} />
                                                </Button>
                                            ) : (
                                                <div className="px-2 py-1 bg-emerald-100 text-emerald-800 text-[9px] font-black rounded-lg border border-emerald-200 flex items-center gap-1 uppercase">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    Paid
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}

                                {manageInstallmentsList.length === 0 && (
                                    <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                        <p className="text-slate-400 text-xs font-medium">No installments defined for this fee.</p>
                                    </div>
                                )}
                            </div>

                            {/* Add Custom Installment Action */}
                            <Button 
                                type="button" 
                                variant="outline" 
                                size="sm" 
                                className="w-full border-dashed text-premium-blue border-blue-200 hover:bg-blue-50"
                                onClick={handleAddManageInstallment}
                            >
                                <Plus size={14} className="mr-1.5" /> Add Custom Installment
                            </Button>

                            {/* Summary Match Alert */}
                            {(() => {
                                const expectedTotal = selectedFee.totalAmount - (selectedFee.discount?.amount || 0) + (selectedFee.extraCharges?.amount || 0);
                                const currentSum = manageInstallmentsList.reduce((sum, inst) => sum + (parseFloat(inst.amount) || 0), 0);
                                const matches = Math.abs(currentSum - expectedTotal) < 0.01;
                                
                                return (
                                    <div className={`p-3 rounded-xl border text-center text-xs font-bold transition-colors ${
                                        matches 
                                            ? 'bg-emerald-50 border-emerald-100 text-emerald-700' 
                                            : 'bg-red-50 border-red-100 text-red-700'
                                    }`}>
                                        {matches 
                                            ? `✓ Perfect! Total matches ₹${expectedTotal.toLocaleString()}`
                                            : `⚠ Mismatch: Sum of installments is ₹${currentSum.toLocaleString()} (Must equal expected total ₹${expectedTotal.toLocaleString()})`
                                        }
                                    </div>
                                );
                            })()}
                        </div>
                    )}

                    <div className="flex justify-end gap-3 pt-4 border-t border-slate-50">
                        <Button type="button" variant="ghost" onClick={() => setIsInstallmentsModalOpen(false)}>Cancel</Button>
                        <Button 
                            type="submit" 
                            disabled={
                                isSavingInstallments || 
                                !(() => {
                                    if (!selectedFee) return false;
                                    const expectedTotal = selectedFee.totalAmount - (selectedFee.discount?.amount || 0) + (selectedFee.extraCharges?.amount || 0);
                                    const currentSum = manageInstallmentsList.reduce((sum, inst) => sum + (parseFloat(inst.amount) || 0), 0);
                                    return Math.abs(currentSum - expectedTotal) < 0.01;
                                })()
                            }
                        >
                            {isSavingInstallments ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" /> : null}
                            Save Installment Plan
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Payment Modal */}
            <Modal
                isOpen={isPayModalOpen}
                onClose={() => setIsPayModalOpen(false)}
                title={isTransportPayment ? "Record Transport Fee Payment" : isHostelPayment ? "Record Hostel Fee Payment" : "Record Fee Payment"}
            >
                <form onSubmit={handleRecordPayment} className="space-y-5">
                    <div className="space-y-1.5">
                        <Select
                            label="Select Installment (Optional)"
                            value={paymentData.installmentId}
                            onChange={(val) => {
                                const inst = selectedFee?.installments?.find(i => i._id === val);
                                let amt = "";
                                if (val === "adhoc") {
                                    amt = (selectedFee.totalAmount - (selectedFee.paidAmount || 0)).toString();
                                } else if (inst) {
                                    amt = inst.amount.toString();
                                }
                                setPaymentData({
                                    ...paymentData,
                                    installmentId: val,
                                    amount: amt
                                });
                            }}
                            options={[
                                { label: "-- Select Installment --", value: "" },
                                { label: "+ Record New / Ad-hoc Payment", value: "adhoc" },
                                ...(selectedFee?.installments || [])
                                    .filter(i => i.status !== 'paid')
                                    .map((inst) => ({
                                        label: `Installment - ₹${inst.amount} (Due: ${inst.dueDate && !isNaN(new Date(inst.dueDate)) ? format(new Date(inst.dueDate), 'MMM d') : 'TBD'})`,
                                        value: inst._id
                                    }))
                            ]}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <Input
                            id="amount"
                            label="Payment Amount (₹)"
                            type="number"
                            value={paymentData.amount}
                            onChange={(e) => setPaymentData({ ...paymentData, amount: e.target.value })}
                            required
                            min="1"
                        />

                        <div className="space-y-1">
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Payment Method</label>
                            <Select
                                value={paymentData.method}
                                onChange={(val) => setPaymentData({ ...paymentData, method: val })}
                                options={[
                                    { label: "Cash", value: "cash" },
                                    { label: "UPI / Online", value: "upi" },
                                    { label: "Bank Transfer", value: "bank_transfer" },
                                    { label: "Cheque", value: "cheque" }
                                ]}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <Input
                            id="paymentDate"
                            label="Payment Date"
                            type="date"
                            value={paymentData.date}
                            onChange={(e) => setPaymentData({ ...paymentData, date: e.target.value })}
                            helperText={paymentData.date ? `Selected: ${format(new Date(`${paymentData.date}T12:00:00`), "dd MMM yyyy")}` : undefined}
                            required
                        />
                        <Input
                            id="nextDueDate"
                            label="Next Due Date"
                            type="date"
                            value={paymentData.nextDueDate}
                            onChange={(e) => setPaymentData({ ...paymentData, nextDueDate: e.target.value })}
                            helperText={paymentData.nextDueDate ? `Selected: ${format(new Date(`${paymentData.nextDueDate}T12:00:00`), "dd MMM yyyy")}` : undefined}
                            placeholder="For remaining balance"
                        />
                    </div>

                    <Input
                        label="Transaction Ref / Note (Optional)"
                        placeholder="e.g. UPI ID or Cheque No."
                        value={paymentData.transactionId}
                        onChange={(e) => setPaymentData({ ...paymentData, transactionId: e.target.value })}
                    />

                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Collected By</label>
                            {paymentData.collectedBy && (
                                <span className="text-[10px] text-blue-600 font-medium">Default for your login</span>
                            )}
                        </div>
                        <Select
                            value={paymentData.collectedBy}
                            onChange={handleCollectorChange}
                            options={[
                                { label: "Select Collector", value: "" },
                                ...collectors.map(c => ({ label: c.name, value: c.name }))
                            ]}
                            required
                        />
                    </div>
                    <Input
                        label="Notes"
                        value={paymentData.notes}
                        onChange={(e) => setPaymentData({ ...paymentData, notes: e.target.value })}
                        placeholder="Additional notes..."
                    />

                    {!isTransportPayment && !isHostelPayment && (
                        <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/80 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={sendWhatsAppReceipt}
                                onChange={(e) => setSendWhatsAppReceipt(e.target.checked)}
                                className="w-4 h-4 text-emerald-600 rounded border-emerald-300 focus:ring-emerald-500 cursor-pointer"
                            />
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                                <MessageCircle size={15} className="text-emerald-600 shrink-0" />
                                <span>Send WhatsApp Receipt PDF to student upon payment</span>
                            </div>
                        </label>
                    )}

                    <div className="flex justify-end gap-3 pt-4 border-t border-slate-50">
                        <Button type="button" variant="ghost" onClick={() => setIsPayModalOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={isRecordingPayment}>
                            {isRecordingPayment ? "Recording..." : "Record Payment"}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Discount Modal */}
            <Modal
                isOpen={isDiscountModalOpen}
                onClose={() => setIsDiscountModalOpen(false)}
                title="Apply Fee Discount"
            >
                <form onSubmit={handleApplyDiscount} className="space-y-6">
                    <div className="bg-amber-50 p-4 rounded-xl border border-amber-100 mb-4">
                        <p className="text-xs text-amber-600 font-bold uppercase tracking-wider mb-1">Applying For</p>
                        <p className="text-sm font-bold text-slate-900">{selectedFee?.batch?.name}</p>
                        <p className="text-xs text-slate-500">Original Total: ₹{selectedFee?.totalAmount?.toLocaleString()}</p>
                    </div>

                    <div className="space-y-4">
                        <Input
                            label="Discount Amount (₹)"
                            type="number"
                            placeholder="Amount to deduct"
                            value={discountData.amount}
                            onChange={(e) => setDiscountData({ ...discountData, amount: e.target.value })}
                            required
                            min="0"
                            max={selectedFee?.totalAmount || 0}
                        />

                        <Input
                            label="Reason for Discount"
                            placeholder="e.g. Special Offer, Scholarship, etc."
                            value={discountData.reason}
                            onChange={(e) => setDiscountData({ ...discountData, reason: e.target.value })}
                            required
                        />
                    </div>

                     <div className="flex justify-end gap-3 pt-4 border-t border-slate-50">
                         <Button type="button" variant="ghost" onClick={() => setIsDiscountModalOpen(false)}>Cancel</Button>
                         <Button type="submit" disabled={isApplyingDiscount} className="bg-amber-500 hover:bg-amber-600 border-none text-white font-bold px-4 py-2 rounded-lg">
                             {isApplyingDiscount ? "Applying..." : "Apply Discount"}
                         </Button>
                     </div>
                 </form>
             </Modal>

            {/* Extra Charges Modal */}
            <Modal
                isOpen={isExtraChargesModalOpen}
                onClose={() => setIsExtraChargesModalOpen(false)}
                title="Add Extra Charges"
            >
                <form onSubmit={handleAddExtraCharges} className="space-y-6">
                    <div className="bg-orange-50 p-4 rounded-xl border border-orange-100 mb-4">
                        <p className="text-xs text-orange-600 font-bold uppercase tracking-wider mb-1">Applying For</p>
                        <p className="text-sm font-bold text-slate-900">{selectedFee?.batch?.name}</p>
                        <p className="text-xs text-slate-500">Current Balance: ₹{selectedFee?.balanceAmount?.toLocaleString() || 0}</p>
                    </div>

                    <div className="space-y-4">
                        <Input
                            label="Extra Charge Amount (₹)"
                            type="number"
                            placeholder="Amount to add"
                            value={extraChargesData.amount}
                            onChange={(e) => setExtraChargesData({ ...extraChargesData, amount: e.target.value })}
                            required
                            min="0"
                        />

                        <Input
                            label="Reason for Extra Charges"
                            placeholder="e.g. Late Fine, Extra Materials, Damage Fee, etc."
                            value={extraChargesData.reason}
                            onChange={(e) => setExtraChargesData({ ...extraChargesData, reason: e.target.value })}
                            required
                        />
                    </div>

                    <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 text-xs text-blue-700">
                        <p className="font-bold mb-1">How it works:</p>
                        <p>The extra charges will be added to the last pending installment. If all installments are paid, a new one will be created.</p>
                    </div>

                    <div className="flex justify-end gap-3 pt-4 border-t border-slate-50">
                        <Button type="button" variant="ghost" onClick={() => setIsExtraChargesModalOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={isApplyingExtraCharges} className="bg-orange-500 hover:bg-orange-600 border-none text-white font-bold px-4 py-2 rounded-lg">
                            {isApplyingExtraCharges ? "Adding..." : "Add Extra Charges"}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Revert / Delete Payment Entry Modal */}
            <Modal
                isOpen={revertPaymentModal.isOpen}
                onClose={() => !revertPaymentModal.isSubmitting && setRevertPaymentModal(prev => ({ ...prev, isOpen: false }))}
                title="Delete Fee Payment Entry"
            >
                <div className="space-y-4 pt-2">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
                        <p className="font-bold flex items-center gap-1.5 text-amber-950">
                            <AlertCircle size={15} className="text-amber-600 shrink-0" />
                            <span>Revert Paid Installment to Unpaid</span>
                        </p>
                        <p className="text-amber-800 leading-relaxed">
                            This will revert Installment #{revertPaymentModal.installmentIndex} of ₹{(revertPaymentModal.installment?.amount || 0).toLocaleString()} back to unpaid (pending) without deleting the student&apos;s fee profile or touching other installments.
                        </p>
                    </div>

                    {/* Payment Summary */}
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-2">
                        <div className="flex justify-between items-center py-1 border-b border-slate-200/50">
                            <span className="text-slate-500 font-medium">Installment</span>
                            <span className="font-bold text-slate-800 font-mono">#{revertPaymentModal.installmentIndex}</span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-slate-200/50">
                            <span className="text-slate-500 font-medium">Amount Collected</span>
                            <span className="font-black text-rose-700 font-mono text-sm">₹{(revertPaymentModal.installment?.amount || 0).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-slate-200/50">
                            <span className="text-slate-500 font-medium">Paid Date</span>
                            <span className="font-semibold text-slate-700">
                                {revertPaymentModal.installment?.paidDate ? format(new Date(revertPaymentModal.installment.paidDate), "dd MMM yyyy") : "—"}
                            </span>
                        </div>
                        <div className="flex justify-between items-center py-1 border-b border-slate-200/50">
                            <span className="text-slate-500 font-medium">Payment Mode</span>
                            <span className="font-semibold text-slate-700 uppercase">{revertPaymentModal.installment?.paymentMethod || "Cash"}</span>
                        </div>
                        {revertPaymentModal.installment?.collectedBy && (
                            <div className="flex justify-between items-center py-1">
                                <span className="text-slate-500 font-medium">Cashier / Collector</span>
                                <span className="font-semibold text-slate-800">{revertPaymentModal.installment.collectedBy}</span>
                            </div>
                        )}
                    </div>

                    {/* Financial Impact Note */}
                    <div className="text-[11px] text-slate-500 bg-slate-100/60 p-2.5 rounded-lg border border-slate-200/60 space-y-1">
                        <p className="font-semibold text-slate-700">Financial Impact:</p>
                        <ul className="list-disc pl-4 space-y-0.5">
                            <li>Student&apos;s balance will increase by ₹{(revertPaymentModal.installment?.amount || 0).toLocaleString()}.</li>
                            {revertPaymentModal.installment?.collectedBy && (
                                <li>₹{(revertPaymentModal.installment?.amount || 0).toLocaleString()} will be refunded from <strong>{revertPaymentModal.installment.collectedBy}</strong>&apos;s cash counter balance.</li>
                            )}
                            <li>All other installments and fee structures remain untouched.</li>
                        </ul>
                    </div>

                    {/* Reason */}
                    <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">Reason for Deletion (Optional):</label>
                        <input
                            type="text"
                            placeholder="e.g. Wrong student selected, duplicate transaction, data entry error"
                            value={revertPaymentModal.reason}
                            onChange={(e) => setRevertPaymentModal(prev => ({ ...prev, reason: e.target.value }))}
                            className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                        />
                    </div>

                    {/* Actions */}
                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setRevertPaymentModal(prev => ({ ...prev, isOpen: false }))}
                            disabled={revertPaymentModal.isSubmitting}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            onClick={handleConfirmRevertPayment}
                            disabled={revertPaymentModal.isSubmitting}
                            className="bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                        >
                            {revertPaymentModal.isSubmitting ? (
                                <div className="flex items-center gap-1.5">
                                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    <span>Deleting...</span>
                                </div>
                            ) : (
                                "Delete Fee Entry"
                            )}
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Follow-up Modal */}
            <Modal
                isOpen={isFollowUpModalOpen}
                onClose={() => setIsFollowUpModalOpen(false)}
                title="Log Fee Follow-up"
            >
                <form onSubmit={handleAddFollowUp} className="space-y-5">
                    <div className="grid grid-cols-2 gap-4">
                        <Select
                            label="Method"
                            value={followUpFormData.method}
                            onChange={(val) => setFollowUpFormData({ ...followUpFormData, method: val })}
                            options={[
                                { label: 'Phone Call', value: 'call' },
                                { label: 'WhatsApp', value: 'whatsapp' },
                                { label: 'In-Person Visit', value: 'visit' },
                                { label: 'Email', value: 'email' },
                                { label: 'Other', value: 'other' }
                            ]}
                            required
                        />
                        <Select
                            label="Outcome Status"
                            value={followUpFormData.status}
                            onChange={(val) => setFollowUpFormData({ ...followUpFormData, status: val })}
                            options={[
                                { label: 'Pending / No Answer', value: 'pending' },
                                { label: 'Promised Payment', value: 'promised_payment' },
                                { label: 'Not Reachable', value: 'not_reachable' },
                                { label: 'Requested Callback', value: 'requested_callback' },
                                { label: 'Refused / Issue', value: 'refused' },
                                { label: 'Paid Immediately', value: 'paid' }
                            ]}
                            required
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Conversation Response</label>
                        <textarea
                            className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:ring-2 focus:ring-premium-blue/20 focus:border-premium-blue outline-none min-h-[100px]"
                            placeholder="Write down what the student or parent said..."
                            value={followUpFormData.response}
                            onChange={(e) => setFollowUpFormData({ ...followUpFormData, response: e.target.value })}
                            required
                        />
                    </div>

                    <Input
                        label="Next Follow-up Date (Optional Reminder)"
                        type="date"
                        value={followUpFormData.nextActionDate}
                        onChange={(e) => setFollowUpFormData({ ...followUpFormData, nextActionDate: e.target.value })}
                    />

                    <div className="flex gap-3 pt-2">
                        <Button
                            type="button"
                            variant="ghost"
                            fullWidth
                            onClick={() => setIsFollowUpModalOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            fullWidth
                            disabled={isSavingFollowUp}
                        >
                            {isSavingFollowUp ? "Saving..." : "Save Follow-up"}
                        </Button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}

function EditModalContent({ formData, setFormData, uploading, handleFileChange, courses, transportRoutes, transportVehicles, transportPresets, studentData, selectedSessionId, isSchool, isCollege, isClassBasedCollege, isVocational, isRteEnabled, isTransportEnabled }) {
    const [editTab, setEditTab] = useState("basic");

    const tabClasses = (tab) => `
        flex-1 py-3 px-3 text-xs font-black uppercase tracking-widest border-b-2 transition-all whitespace-nowrap text-center shrink-0
        ${editTab === tab ? 'border-premium-blue text-premium-blue bg-premium-blue/5' : 'border-transparent text-slate-400 hover:bg-slate-50'}
    `;

    return (
        <div className="space-y-6">
            {/* Modal Internal Tabs */}
            <div className="flex border-b border-slate-100 -mx-6 bg-slate-50/50 overflow-x-auto scrollbar-none">
                <button type="button" onClick={() => setEditTab("basic")} className={tabClasses("basic")}>Basic Profile</button>
                <button type="button" onClick={() => setEditTab("parents")} className={tabClasses("parents")}>Parents & Origins</button>
                <button type="button" onClick={() => setEditTab("school")} className={tabClasses("school")}>
                    {isClassBasedCollege ? "Academics & College" : isCollege ? "College & Academics" : "School & Certificate"}
                </button>
                {isRteEnabled && !isCollege && (
                    <button type="button" onClick={() => setEditTab("rte")} className={tabClasses("rte")}>RTE & Scholarship</button>
                )}
                {isTransportEnabled && (
                     <button type="button" onClick={() => setEditTab("transport")} className={tabClasses("transport")}>Transport</button>
                )}
            </div>

            <div className="animate-fade-in py-2">
                {editTab === "basic" && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-2 gap-4">
                            <Input
                                label="First Name"
                                value={formData.profile.firstName}
                                onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, firstName: e.target.value } })}
                                required
                            />
                            <Input
                                label="Last Name (Optional)"
                                value={formData.profile.lastName}
                                onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, lastName: e.target.value } })}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <Input
                                label="Phone Number"
                                value={formData.profile.phone}
                                onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, phone: e.target.value } })}
                            />
                            <Input
                                label="Date of Birth"
                                type="date"
                                value={formData.profile.dateOfBirth}
                                onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, dateOfBirth: e.target.value } })}
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                            <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                <div className="w-16 h-16 rounded-xl bg-white flex items-center justify-center border border-slate-200 overflow-hidden shrink-0 shadow-sm">
                                    {formData.profile.avatar ? (
                                        <img src={formData.profile.avatar} alt="Preview" className="w-full h-full object-cover" />
                                    ) : (
                                        <User size={24} className="text-slate-300" />
                                    )}
                                </div>
                                <div className="flex-1">
                                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Update Photo</label>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handleFileChange}
                                        disabled={uploading}
                                        className="block w-full text-xs text-slate-500 cursor-pointer file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:text-[10px] file:font-black file:bg-premium-blue file:text-white hover:file:bg-premium-blue/90"
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Gender</label>
                                <Select
                                    value={formData.profile.gender}
                                    onChange={(val) => setFormData({ ...formData, profile: { ...formData.profile, gender: val } })}
                                    options={[
                                        { label: "Male", value: "Male" },
                                        { label: "Female", value: "Female" },
                                        { label: "Other", value: "Other" },
                                        { label: "Not Specified", value: "Not Specified" }
                                    ]}
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Blood Group</label>
                                <Select
                                    value={formData.profile.bloodGroup}
                                    onChange={(val) => setFormData({ ...formData, profile: { ...formData.profile, bloodGroup: val } })}
                                    options={[
                                        { label: "Select", value: "" },
                                        { label: "A+", value: "A+" }, { label: "A-", value: "A-" },
                                        { label: "B+", value: "B+" }, { label: "B-", value: "B-" },
                                        { label: "AB+", value: "AB+" }, { label: "AB-", value: "AB-" },
                                        { label: "O+", value: "O+" }, { label: "O-", value: "O-" }
                                    ]}
                                />
                            </div>
                        </div>
                        
                        <div className="grid grid-cols-1 gap-4">
                            <Input
                                label="Referred By"
                                value={formData.referredBy}
                                onChange={(e) => setFormData({ ...formData, referredBy: e.target.value })}
                                placeholder="How did they find us?"
                            />
                        </div>

                        <div className="space-y-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Current Residential Address</h4>
                            <Input
                                placeholder="Street Address"
                                value={formData.profile.address?.street}
                                onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, address: { ...formData.profile.address, street: e.target.value } } })}
                            />
                            <div className="grid grid-cols-3 gap-3">
                                <Input
                                    placeholder="City"
                                    value={formData.profile.address?.city}
                                    onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, address: { ...formData.profile.address, city: e.target.value } } })}
                                />
                                <Input
                                    placeholder="State"
                                    value={formData.profile.address?.state}
                                    onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, address: { ...formData.profile.address, state: e.target.value } } })}
                                />
                                <Input
                                    placeholder="Zip/Pin"
                                    value={formData.profile.address?.pincode}
                                    onChange={(e) => setFormData({ ...formData, profile: { ...formData.profile, address: { ...formData.profile.address, pincode: e.target.value } } })}
                                />
                            </div>
                        </div>
                    </div>
                )}

                {editTab === "parents" && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-4 p-5 bg-blue-50/50 rounded-2xl border border-blue-100/50">
                                <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest flex items-center gap-2"><User size={12}/> Father&apos;s Details</h4>
                                <Input label="Father's Full Name" value={formData.fatherName} onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })} />
                                <Input label="Father's Phone" value={formData.fatherPhone} onChange={(e) => setFormData({ ...formData, fatherPhone: e.target.value })} />
                                <Input label="Father's Aadhar" value={formData.fatherAadhar} onChange={(e) => setFormData({ ...formData, fatherAadhar: e.target.value })} />
                            </div>
                            <div className="space-y-4 p-5 bg-pink-50/50 rounded-2xl border border-pink-100/50">
                                <h4 className="text-[10px] font-black text-pink-400 uppercase tracking-widest flex items-center gap-2"><User size={12}/> Mother&apos;s Details</h4>
                                <Input label="Mother's Full Name" value={formData.motherName} onChange={(e) => setFormData({ ...formData, motherName: e.target.value })} />
                                <Input label="Mother's Phone" value={formData.motherPhone} onChange={(e) => setFormData({ ...formData, motherPhone: e.target.value })} />
                                <Input label="Mother's Aadhar" value={formData.motherAadhar} onChange={(e) => setFormData({ ...formData, motherAadhar: e.target.value })} />
                            </div>
                        </div>

                        <div className="space-y-4 p-5 bg-slate-50 rounded-2xl border border-slate-100">
                            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2"><MapPin size={12}/> Birth & Origin Details</h4>
                            <div className="grid grid-cols-2 gap-4">
                                <Input label="Place of Birth (City)" value={formData.placeOfBirth?.city} onChange={(e) => setFormData({ ...formData, placeOfBirth: { ...formData.placeOfBirth, city: e.target.value } })} />
                                <Input label="Taluka" value={formData.placeOfBirth?.taluka} onChange={(e) => setFormData({ ...formData, placeOfBirth: { ...formData.placeOfBirth, taluka: e.target.value } })} />
                            </div>
                            <div className="grid grid-cols-3 gap-4">
                                <Input label="District" value={formData.placeOfBirth?.district} onChange={(e) => setFormData({ ...formData, placeOfBirth: { ...formData.placeOfBirth, district: e.target.value } })} />
                                <Input label="State" value={formData.placeOfBirth?.state} onChange={(e) => setFormData({ ...formData, placeOfBirth: { ...formData.placeOfBirth, state: e.target.value } })} />
                                <Input label="Nationality" value={formData.nationality} onChange={(e) => setFormData({ ...formData, nationality: e.target.value })} />
                            </div>

                            <div className="grid grid-cols-2 gap-4 pt-2">
                                <Input label="Mother Tongue" value={formData.motherTongue} onChange={(e) => setFormData({ ...formData, motherTongue: e.target.value })} />
                                <Input label="Religion" value={formData.religion} onChange={(e) => setFormData({ ...formData, religion: e.target.value })} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <Input label="Caste" value={formData.caste} onChange={(e) => setFormData({ ...formData, caste: e.target.value })} />
                                <Input label="Sub-Caste" value={formData.subCaste} onChange={(e) => setFormData({ ...formData, subCaste: e.target.value })} />
                            </div>
                        </div>
                    </div>
                )}

                {editTab === "school" && (
                    <div className="space-y-6">
                        <div className="space-y-4 p-5 bg-premium-blue/5 rounded-2xl border border-premium-blue/10">
                            <h4 className="text-[10px] font-black text-premium-blue uppercase tracking-widest flex items-center gap-2">
                                <Shield size={12}/> {isClassBasedCollege ? "Government & Institutional Identity (Reg / SATS)" : isCollege ? "University & Government Identity (UUCMS / NEP)" : isVocational ? "Identity & Verification" : "Government & Institutional IDs"}
                            </h4>
                            <div className="grid grid-cols-2 gap-4">
                                <Input
                                    label={isClassBasedCollege ? "Registration / Roll No" : isCollege ? "UUCMS / University Reg No" : isVocational ? "Registration / Roll No" : "G.R. Number"}
                                    placeholder={isClassBasedCollege ? "e.g. 2026KLPU001" : isCollege ? "e.g. U03TJ21S0001" : "GR123"}
                                    value={formData.grNumber}
                                    onChange={(e) => setFormData({ ...formData, grNumber: e.target.value })}
                                />
                                {isSchool && (
                                    <Input
                                        label="U-DISE Student ID"
                                        placeholder="Optional"
                                        value={formData.studentIdUdise}
                                        onChange={(e) => setFormData({ ...formData, studentIdUdise: e.target.value })}
                                    />
                                )}
                                <Input
                                    label={isCollege ? "APAAR / ABC ID (DigiLocker)" : "APAAR ID"}
                                    placeholder={isCollege ? "12-digit ABC ID" : "Optional"}
                                    value={formData.apaarId}
                                    onChange={(e) => setFormData({ ...formData, apaarId: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                <Input
                                    label="Student Aadhar"
                                    placeholder="12 Digit"
                                    value={formData.aadharNumber}
                                    onChange={(e) => setFormData({ ...formData, aadharNumber: e.target.value })}
                                />
                                {isSchool && (
                                    <Input
                                        label="PEN Number"
                                        placeholder="Permanent Enrollment"
                                        value={formData.penNumber}
                                        onChange={(e) => setFormData({ ...formData, penNumber: e.target.value })}
                                    />
                                )}
                                <Input
                                    label="STS / Stats No"
                                    placeholder={isCollege ? "10th / School STS Number" : "State Student No"}
                                    value={formData.statsNo}
                                    onChange={(e) => setFormData({ ...formData, statsNo: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="space-y-4 p-5 bg-slate-50 rounded-2xl border border-slate-100">
                            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                <BookOpen size={12}/> {isCollege ? "College Enrollment & Academic History" : isVocational ? "Enrollment Details" : "School Enrollment & Leaving Info"}
                            </h4>
                            <div className="grid grid-cols-2 gap-4">
                                <Input
                                    label={isClassBasedCollege ? "Previous School (10th / SSLC)" : isCollege ? "Previous Institution / PU College Attended" : "Last School Attended"}
                                    placeholder={isClassBasedCollege ? "School name (SSLC)" : isCollege ? "e.g. St. Joseph PU College" : "School name"}
                                    value={formData.lastSchoolAttended}
                                    onChange={(e) => setFormData({ ...formData, lastSchoolAttended: e.target.value })}
                                />
                                <Input
                                    label="Previous School Marks / %"
                                    placeholder="e.g. 85% or 480/600"
                                    value={formData.previousSchoolMarks}
                                    onChange={(e) => setFormData({ ...formData, previousSchoolMarks: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <Input label="Admission Date" type="date" value={formData.admissionDate} onChange={(e) => setFormData({ ...formData, admissionDate: e.target.value })} />
                                <Select 
                                    label={isClassBasedCollege ? "Admitted Class / Stream" : isCollege ? "Admitted Degree / Program" : isVocational ? "Course / Trade" : "Admission Std"} 
                                    value={courses.find(c => c._id === formData.admissionStd || c.name === formData.admissionStd)?._id || formData.admissionStd || ""} 
                                    onChange={(val) => setFormData({ ...formData, admissionStd: val })} 
                                    options={[
                                        { label: isCollege ? "Select Degree / Program" : isVocational ? "Select Course" : "Select Standard", value: "" },
                                        ...courses.map(c => ({ label: c.code ? `${c.name} (${c.code})` : c.name, value: c._id }))
                                    ]}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <Input
                                    label={isClassBasedCollege ? "Admitted Section / Batch" : isCollege ? "Admitted Semester / Batch" : isVocational ? "Batch / Section" : "Studying Since (Words/Date)"}
                                    placeholder={isClassBasedCollege ? "e.g. Section J1" : isCollege ? "e.g. Semester 1" : ""}
                                    value={formData.studyingSinceStandard}
                                    onChange={(e) => setFormData({ ...formData, studyingSinceStandard: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 mt-2">
                                <Input label={isCollege ? "Date of Leaving / Graduation" : "Date of Leaving"} type="date" value={formData.leavingDate} onChange={(e) => setFormData({ ...formData, leavingDate: e.target.value })} />
                                <Input label={isCollege ? "Reason for Leaving / Transfer" : "Reason for Leaving"} value={formData.leavingReason} onChange={(e) => setFormData({ ...formData, leavingReason: e.target.value })} />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 p-5 bg-slate-50 rounded-2xl border border-slate-100">
                             <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Progress</label>
                                <Select
                                    value={formData.progress}
                                    onChange={(val) => setFormData({ ...formData, progress: val })}
                                    options={[
                                        { label: "Good", value: "Good" },
                                        { label: "Fair", value: "Fair" },
                                        { label: "Satisfactory", value: "Satisfactory" },
                                        { label: "Excellent", value: "Excellent" }
                                    ]}
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Conduct</label>
                                <Select
                                    value={formData.conduct}
                                    onChange={(val) => setFormData({ ...formData, conduct: val })}
                                    options={[
                                        { label: "Good", value: "Good" },
                                        { label: "Exemplary", value: "Exemplary" },
                                        { label: "Satisfactory", value: "Satisfactory" },
                                        { label: "Fair", value: "Fair" }
                                    ]}
                                />
                            </div>
                        </div>
                    </div>
                )}

                {editTab === "rte" && (
                    <div className="space-y-6 animate-fade-in">
                        {/* RTE Settings */}
                        <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 space-y-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h4 className="text-sm font-bold text-slate-700">RTE (Right to Education) Admission</h4>
                                    <p className="text-[11px] text-slate-400 font-medium">Flag student as admitted under the 25% RTE quota for free education</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setFormData({
                                        ...formData,
                                        rte: {
                                            ...formData.rte,
                                            isRte: !formData.rte?.isRte
                                        }
                                    })}
                                    className={cn(
                                        "relative w-12 h-6 rounded-full transition-colors duration-200 shrink-0",
                                        formData.rte?.isRte ? "bg-emerald-500" : "bg-slate-200"
                                    )}
                                >
                                    <span className={cn(
                                        "absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200",
                                        formData.rte?.isRte ? "translate-x-6" : "translate-x-0"
                                    )} />
                                </button>
                            </div>

                            {formData.rte?.isRte && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 animate-fade-in">
                                    <Input
                                        label="RTE Application / Ref ID"
                                        placeholder="e.g. RTE/2026/8947"
                                        value={formData.rte?.rteDetails || ""}
                                        onChange={(e) => setFormData({
                                            ...formData,
                                            rte: { ...formData.rte, rteDetails: e.target.value }
                                        })}
                                    />
                                    <Input
                                        label="Verification Document Link / URL"
                                        placeholder="e.g. https://document-url"
                                        value={formData.rte?.rteDocumentUrl || ""}
                                        onChange={(e) => setFormData({
                                            ...formData,
                                            rte: { ...formData.rte, rteDocumentUrl: e.target.value }
                                        })}
                                    />
                                </div>
                            )}
                        </div>

                        {/* Scholarship Settings */}
                        <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 space-y-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h4 className="text-sm font-bold text-slate-700">Scholarship & Fee Concession</h4>
                                    <p className="text-[11px] text-slate-400 font-medium">Link a scholarship scheme or discount category to this student</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setFormData({
                                        ...formData,
                                        scholarship: {
                                            ...formData.scholarship,
                                            hasScholarship: !formData.scholarship?.hasScholarship
                                        }
                                    })}
                                    className={cn(
                                        "relative w-12 h-6 rounded-full transition-colors duration-200 shrink-0",
                                        formData.scholarship?.hasScholarship ? "bg-emerald-500" : "bg-slate-200"
                                    )}
                                >
                                    <span className={cn(
                                        "absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200",
                                        formData.scholarship?.hasScholarship ? "translate-x-6" : "translate-x-0"
                                    )} />
                                </button>
                            </div>

                            {formData.scholarship?.hasScholarship && (
                                <div className="space-y-4 pt-3 border-t border-slate-100 animate-fade-in">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <Input
                                            label="Scholarship Scheme Name"
                                            placeholder="e.g. Merit-cum-Means, Sports Scholarship"
                                            value={formData.scholarship?.scholarshipName || ""}
                                            onChange={(e) => setFormData({
                                                ...formData,
                                                scholarship: { ...formData.scholarship, scholarshipName: e.target.value }
                                            })}
                                            required
                                        />
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-[11px] font-black uppercase tracking-widest text-slate-400">Discount Type</label>
                                            <div className="flex gap-2 bg-slate-100 p-1 rounded-xl">
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData({
                                                        ...formData,
                                                        scholarship: { ...formData.scholarship, scholarshipType: "flat" }
                                                    })}
                                                    className={cn(
                                                        "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all",
                                                        formData.scholarship?.scholarshipType === "flat"
                                                            ? "bg-white text-slate-800 shadow-sm"
                                                            : "text-slate-500 hover:text-slate-700"
                                                    )}
                                                >
                                                    Flat Amount (₹)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData({
                                                        ...formData,
                                                        scholarship: { ...formData.scholarship, scholarshipType: "percentage" }
                                                    })}
                                                    className={cn(
                                                        "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all",
                                                        formData.scholarship?.scholarshipType === "percentage"
                                                            ? "bg-white text-slate-800 shadow-sm"
                                                            : "text-slate-500 hover:text-slate-700"
                                                    )}
                                                >
                                                    Percentage (%)
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <Input
                                            label={formData.scholarship?.scholarshipType === "percentage" ? "Discount Percentage (%)" : "Discount Amount (₹)"}
                                            type="number"
                                            placeholder="e.g. 50"
                                            value={formData.scholarship?.scholarshipAmount || ""}
                                            onChange={(e) => setFormData({
                                                ...formData,
                                                scholarship: { ...formData.scholarship, scholarshipAmount: parseFloat(e.target.value) || 0 }
                                            })}
                                            required
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {editTab === "transport" && (
                    <div className="space-y-6">
                        <div className="p-4 bg-amber-50 rounded-2xl border border-amber-100 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-white text-amber-600 flex items-center justify-center border border-amber-200">
                                    <Car size={20} />
                                </div>
                                <div>
                                    <h4 className="font-bold text-slate-900">Transport Service</h4>
                                    <p className="text-xs text-slate-500">Toggle transport for this student</p>
                                </div>
                            </div>
                            <div 
                                className={`w-14 h-7 rounded-full p-1 cursor-pointer transition-all duration-300 ${formData.transport?.isAvailing ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                onClick={() => setFormData({ 
                                    ...formData, 
                                    transport: { ...formData.transport, isAvailing: !formData.transport?.isAvailing } 
                                })}
                            >
                                <div className={`w-5 h-5 bg-white rounded-full transition-all duration-300 transform ${formData.transport?.isAvailing ? 'translate-x-7' : 'translate-x-0'}`} />
                            </div>
                        </div>

                        {formData.transport?.isAvailing && (
                            <div className="space-y-4 animate-in slide-in-from-top-2">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Select Route</label>
                                        <Select
                                            value={formData.transport.route}
                                            onChange={(val) => setFormData({ 
                                                ...formData, 
                                                transport: { ...formData.transport, route: val, vehicle: "", pickupStop: "", preset: "" } 
                                            })}
                                            options={[
                                                { label: "Select Route", value: "" },
                                                ...(transportRoutes || []).map(r => ({ label: r.name, value: r._id }))
                                            ]}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Select Vehicle</label>
                                        <Select
                                            value={formData.transport.vehicle}
                                            onChange={(val) => setFormData({ 
                                                ...formData, 
                                                transport: { ...formData.transport, vehicle: val } 
                                            })}
                                            options={[
                                                { label: "Select Vehicle", value: "" },
                                                ...(transportVehicles || [])
                                                    .filter(v => !formData.transport.route || v.route === formData.transport.route || (v.route?._id || v.route) === formData.transport.route)
                                                    .map(v => ({ 
                                                        label: `${v.registrationNumber} (${v.type}) - ${v.currentOccupancy || 0}/${v.capacity}`, 
                                                        value: v._id,
                                                        disabled: v.currentOccupancy >= v.capacity
                                                    }))
                                            ]}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Pickup/Drop Point</label>
                                        <Select
                                            value={formData.transport.pickupStop}
                                            onChange={(val) => setFormData({ 
                                                ...formData, 
                                                transport: { ...formData.transport, pickupStop: val } 
                                            })}
                                            options={[
                                                { label: "Select Stop", value: "" },
                                                ...(transportRoutes.find(r => (r._id || r) === formData.transport.route)?.stops || [])
                                                    .map((s, idx) => ({ label: `${s.name} (${s.pickupTime})`, value: s.name, key: `${s.name}-${idx}` }))
                                            ]}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Fee Preset</label>
                                        <Select
                                            value={formData.transport.preset}
                                            onChange={(val) => {
                                                const preset = transportPresets.find(p => p._id === val);
                                                setFormData({ 
                                                    ...formData, 
                                                    transport: { 
                                                        ...formData.transport, 
                                                        preset: val,
                                                        maxCycles: preset?.maxCycles || "" 
                                                    } 
                                                });
                                            }}
                                            options={[
                                                { label: "Select Plan", value: "" },
                                                ...(transportPresets || [])
                                                    .filter(p => !formData.transport.route || !p.route || (p.route?._id || p.route) === formData.transport.route)
                                                    .map(p => ({ label: `${p.name} - ₹${p.amount}/${p.billingCycle}`, value: p._id }))
                                            ]}
                                        />
                                    </div>
                                </div>

                                {formData.transport.preset && (
                                    <div className="animate-fade-in pt-2">
                                        <div className="p-4 bg-amber-50/50 rounded-2xl border border-amber-100/50">
                                            <div className="flex items-center justify-between mb-2">
                                                <div className="flex items-center gap-2 text-amber-700">
                                                    <Calendar size={16} />
                                                    <span className="text-[11px] font-bold uppercase tracking-wider">Dynamic Billing Duration</span>
                                                </div>
                                                <Badge className="bg-amber-100 text-amber-700 border-none font-bold">Override</Badge>
                                            </div>
                                            <div className="grid grid-cols-[1fr_2fr] gap-4 items-center">
                                                <Input 
                                                    type="number"
                                                    placeholder="Cycles"
                                                    value={formData.transport.maxCycles}
                                                    onChange={(e) => setFormData({ 
                                                        ...formData, 
                                                        transport: { ...formData.transport, maxCycles: e.target.value } 
                                                    })}
                                                    className="bg-white"
                                                />
                                                <p className="text-[11px] text-amber-600/80 font-medium leading-relaxed">
                                                    Set how many months/cycles the student will be charged. 
                                                    <br/>Leave blank to use the default session length.
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Session Awareness - Manual Initialization */}
                                {(() => {
                                    const hasFeeForCurrentSession = (!isVocational && selectedSessionId)
                                        ? (studentData?.transportFees || []).some(f => f.session?._id === selectedSessionId || f.session === selectedSessionId)
                                        : (studentData?.transportFees || []).length > 0;

                                    if (!hasFeeForCurrentSession && formData.transport.isAvailing) {
                                        return (
                                            <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 flex items-center justify-between animate-fade-in mt-4">
                                                <div className="space-y-0.5">
                                                    <p className="text-xs font-bold text-blue-700 uppercase tracking-wider">Initialize for New Session</p>
                                                    <p className="text-[11px] text-blue-600/80 leading-relaxed max-w-[240px]">
                                                        Create a transport fee record for the currently selected session.
                                                    </p>
                                                </div>
                                                <div 
                                                    onClick={() => setFormData({ 
                                                        ...formData, 
                                                        transport: { ...formData.transport, initializeForSession: !formData.transport.initializeForSession } 
                                                    })}
                                                    className={`w-12 h-6 rounded-full p-1 cursor-pointer transition-colors duration-300 ${formData.transport.initializeForSession ? 'bg-blue-600' : 'bg-slate-200'}`}
                                                >
                                                    <div className={`w-4 h-4 bg-white rounded-full transition-all duration-300 transform ${formData.transport.initializeForSession ? 'translate-x-6' : 'translate-x-0'}`} />
                                                </div>
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}
                            </div>
                        )}
                    </div>
                )}
            </div>


        </div>
    );
}

function InfoRow({ label, value, icon: Icon }) {
    return (
        <div className="flex items-center justify-between py-3 border-b border-slate-50 last:border-0">
            <div className="flex items-center gap-2 text-slate-400 text-sm font-medium">
                {Icon && <Icon size={14} />}
                <span>{label}</span>
            </div>
            <div className="text-sm font-bold text-slate-700 text-right">
                {value || <span className="text-slate-300 italic font-medium">Not provided</span>}
            </div>
        </div>
    );
}


function StatsBadge({ label, value, total, color }) {
    const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
    const colors = {
        emerald: "bg-emerald-50 text-emerald-600 border-emerald-200",
        red: "bg-red-50 text-red-600 border-red-200",
        amber: "bg-amber-50 text-amber-600 border-amber-200",
        indigo: "bg-indigo-50 text-indigo-600 border-indigo-200",
    };

    return (
        <div className={`px-4 py-2 rounded-xl border ${colors[color]} flex flex-col items-center min-w-[80px]`}>
            <span className="text-xl font-black">{value}</span>
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">{label}</span>
        </div>
    );
}

function formatAddress(addr) {
    if (!addr) return null;
    const parts = [addr.street, addr.city, addr.state, addr.pincode].filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : null;
}

