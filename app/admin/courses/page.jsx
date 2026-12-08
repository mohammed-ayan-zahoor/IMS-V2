"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
    BookOpen,
    Plus,
    Search,
    Clock,
    CreditCard,
    Trash2,
    Library,
    Edit2,
    Layers,
    Tag,
    CheckCircle2,
    XCircle,
    X,
    Check,
    Zap
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import Select from "@/components/ui/Select";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Badge from "@/components/ui/Badge";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import EmptyState from "@/components/shared/EmptyState";
import { useToast } from "@/contexts/ToastContext";
import { useAcademicSession } from "@/contexts/AcademicSessionContext";
import Link from "next/link";
import { SCHOOL_CLASS_PRESETS, getGradeSortRank, findMatchingCourse } from "@/lib/schoolPresets";

function formatDuration(value, unit) {
    if (!value) return "N/A";
    const val = parseInt(value, 10);
    const u = (unit || "months").toLowerCase();
    if (val === 1) {
        if (u.startsWith("month")) return "1 month";
        if (u.startsWith("week")) return "1 week";
        if (u.startsWith("day")) return "1 day";
        if (u.startsWith("year")) return "1 year";
    }
    return `${val} ${u}`;
}

export default function CoursesPage() {
    const toast = useToast();
    const router = useRouter();
    const { data: session } = useSession();
    const { selectedSessionId } = useAcademicSession();

    // Tab state
    const [activeTab, setActiveTab] = useState("courses"); // "courses" | "bundles"

    // Course state
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [institutes, setInstitutes] = useState([]);
    const [selectedInstitute, setSelectedInstitute] = useState("");
    const [liveInstitute, setLiveInstitute] = useState(null);


    const fetchFeeHeads = async () => {
        try {
            const res = await fetch("/api/v1/fee-heads");
            if (res.ok) {
                const data = await res.json();
                setAvailableFeeHeads(data.feeHeads || []);
            }
        } catch (err) {
            console.error("Failed to fetch fee heads:", err);
        }
    };

    useEffect(() => {
        fetch("/api/v1/institute")
            .then(res => res.json())
            .then(data => { if (data?.institute) setLiveInstitute(data.institute); })
            .catch(() => {});
    }, []);

    const activeInstitute = institutes.find(i => (i._id || i.id) === selectedInstitute);
    const activeInstituteType = liveInstitute?.type || activeInstitute?.type || session?.user?.institute?.type;
    const activeStructure = liveInstitute?.settings?.structure || activeInstitute?.settings?.structure || session?.user?.institute?.structure;
    const isClassBasedCollege = activeInstituteType === 'COLLEGE' && activeStructure === 'CLASS_BASED';
    const isSchool = activeInstituteType === 'SCHOOL' || (activeInstitute?.code || session?.user?.institute?.code) === 'QUANTECH' || isClassBasedCollege;
    const isCollege = activeInstituteType === 'COLLEGE' && !isClassBasedCollege;
    const isVocational = activeInstituteType === 'VOCATIONAL';
    const [editingCourse, setEditingCourse] = useState(null);
    const [deletingCourse, setDeletingCourse] = useState(null);
    const [activeMenu, setActiveMenu] = useState(null);
    const [departments, setDepartments] = useState([]);
    const [quickAddingPreset, setQuickAddingPreset] = useState(null);

    // Form State for Courses
    const [differentFeePerYear, setDifferentFeePerYear] = useState(false);
    const [formData, setFormData] = useState({
        name: "",
        code: "",
        description: "",
        department: "",
        duration: { value: "", unit: "months" },
        fees: { amount: "", currency: "INR", feeStructureMode: "BUNDLED", components: [] },
        subjects: [],
        collegeConfig: {
            totalSemesters: 8,
            billingCycle: "YEARLY",
            yearWiseFees: []
        }
    });
    const [allSubjects, setAllSubjects] = useState([]);
    const [availableFeeHeads, setAvailableFeeHeads] = useState([]);

    // Bundle state (Vocational only)
    const [bundles, setBundles] = useState([]);
    const [loadingBundles, setLoadingBundles] = useState(false);
    const [isAddBundleModalOpen, setIsAddBundleModalOpen] = useState(false);
    const [editingBundle, setEditingBundle] = useState(null);
    const [deletingBundle, setDeletingBundle] = useState(null);
    const [bundleFormData, setBundleFormData] = useState({
        title: "",
        code: "",
        description: "",
        courses: [],
        bundlePrice: ""
    });

    useEffect(() => {
        fetchCourses();
        fetchFeeHeads();
        fetchSubjects();
        if (isCollege) {
            fetchDepartments();
        }
        if (session?.user?.role === 'super_admin') {
            fetchInstitutes();
        }
    }, [session, selectedInstitute, isCollege]);

    useEffect(() => {
        if (isVocational && activeTab === "bundles") {
            fetchBundles();
        }
    }, [activeTab, selectedInstitute, isVocational]);

    const fetchDepartments = async () => {
        try {
            const res = await fetch("/api/v1/departments");
            if (res.ok) {
                const data = await res.json();
                setDepartments(data.departments || []);
            }
        } catch (error) {
            console.error("Failed to fetch departments", error);
        }
    };

    const fetchInstitutes = async () => {
        try {
            const res = await fetch("/api/v1/institutes");
            const data = await res.json();
            setInstitutes(data.institutes || []);
        } catch (error) {
            console.error("Failed to fetch institutes", error);
        }
    };

    // Close menu when clicking outside
    useEffect(() => {
        const handleClickOutside = () => setActiveMenu(null);
        document.addEventListener('click', handleClickOutside);
        return () => document.removeEventListener('click', handleClickOutside);
    }, []);

    const fetchSubjects = async () => {
        try {
            const url = selectedInstitute
                ? `/api/v1/subjects?instituteId=${selectedInstitute}`
                : "/api/v1/subjects";
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                setAllSubjects(data.subjects || []);
            }
        } catch (error) {
            console.error("Failed to fetch subjects", error);
        }
    };

    const fetchCourses = async () => {
        try {
            setLoading(true);
            const url = selectedInstitute
                ? `/api/v1/courses?instituteId=${selectedInstitute}`
                : "/api/v1/courses";
            const res = await fetch(url);
            const data = await res.json();
            const list = Array.isArray(data) ? data : (Array.isArray(data?.courses) ? data.courses : []);
            setCourses(list);
        } catch (error) {
            console.error("Failed to fetch courses", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchBundles = async () => {
        try {
            setLoadingBundles(true);
            const url = selectedInstitute
                ? `/api/v1/course-bundles?instituteId=${selectedInstitute}`
                : "/api/v1/course-bundles";
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                setBundles(data.bundles || []);
            }
        } catch (error) {
            console.error("Failed to fetch course bundles", error);
        } finally {
            setLoadingBundles(false);
        }
    };

    const handleQuickAddClass = async (preset) => {
        if (findMatchingCourse(preset, courses)) {
            toast.info(`Class "${preset.label}" is already added.`);
            return;
        }

        setQuickAddingPreset(preset.name);
        try {
            const payload = {
                name: preset.name,
                code: preset.code,
                description: "",
                duration: { value: 12, unit: "months" },
                fees: { amount: 0, currency: "INR" }
            };
            if (selectedInstitute) {
                payload.institute = selectedInstitute;
            }

            const res = await fetch("/api/v1/courses", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const newCourse = await res.json();
                // Automatically create default Section A for this new class
                try {
                    await fetch("/api/v1/batches", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            name: "Section A",
                            course: newCourse._id,
                            capacity: 40,
                            session: selectedSessionId && selectedSessionId !== 'all' ? selectedSessionId : null,
                            schedule: {
                                startDate: new Date().toISOString().split('T')[0],
                                description: "Regular School Hours"
                            },
                            ...(selectedInstitute ? { institute: selectedInstitute } : {})
                        })
                    });
                } catch (batchErr) {
                    console.warn("Auto-create Section A fallback:", batchErr);
                }

                await fetchCourses();
                toast.success(`Class ${preset.label} (with Section A) created successfully!`);
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || `Failed to add Class ${preset.label}`);
            }
        } catch (err) {
            console.error("Quick add class error:", err);
            toast.error("Failed to add class");
        } finally {
            setQuickAddingPreset(null);
        }
    };

    const handleSaveCourse = async (e) => {
        e.preventDefault();
        try {
            const url = editingCourse ? `/api/v1/courses/${editingCourse._id}` : "/api/v1/courses";
            const method = editingCourse ? "PATCH" : "POST";

            const isItemized = formData.fees?.feeStructureMode === "ITEMIZED";
            const cleanedComponents = isItemized
                ? (formData.fees?.components || [])
                    .filter(c => c.name && c.name.trim())
                    .map(c => ({
                        ...(c.feeHead ? { feeHead: c.feeHead } : {}),
                        name: c.name.trim(),
                        category: c.category || "other",
                        amount: parseFloat(c.amount) || 0,
                        isOptional: Boolean(c.isOptional)
                    }))
                : [];
            const computedAmount = isItemized
                ? cleanedComponents.reduce((sum, c) => sum + c.amount, 0)
                : (parseFloat(formData.fees.amount) || 0);

            const payload = {
                ...formData,
                fees: {
                    ...formData.fees,
                    feeStructureMode: isItemized ? "ITEMIZED" : "BUNDLED",
                    amount: computedAmount,
                    components: cleanedComponents
                }
            };

            if (isCollege) {
                const totalSems = parseInt(formData.collegeConfig?.totalSemesters, 10) || 8;
                payload.duration = {
                    value: totalSems * 6,
                    unit: "months"
                };
                payload.collegeConfig = {
                    totalSemesters: totalSems,
                    billingCycle: formData.collegeConfig?.billingCycle || 'YEARLY',
                    yearWiseFees: differentFeePerYear ? (formData.collegeConfig?.yearWiseFees || []) : []
                };
                payload.department = formData.department || null;
            } else {
                delete payload.collegeConfig;
                payload.department = null;
                payload.duration = {
                    value: parseFloat(formData.duration?.value) || 12,
                    unit: formData.duration?.unit || "months"
                };
            }

            const res = await fetch(url, {
                method: method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (res.ok) {
                setIsAddModalOpen(false);
                setEditingCourse(null);
                setDifferentFeePerYear(false);
                setFormData({
                    name: "",
                    code: "",
                    description: "",
                    department: "",
                    duration: { value: "", unit: "months" },
                    fees: { amount: "", currency: "INR", feeStructureMode: "BUNDLED", components: [] },
                    subjects: [],
                    collegeConfig: {
                        totalSemesters: 8,
                        billingCycle: "YEARLY",
                        yearWiseFees: []
                    }
                });
                fetchCourses();
                toast.success(editingCourse ? "Course updated successfully" : "Course created successfully");
            } else {
                const error = await res.json();
                toast.error(error.error || "Failed to save course");
            }
        } catch (err) {
            console.error(err);
            toast.error("An error occurred");
        }
    };

    const confirmDelete = async () => {
        if (!deletingCourse) return;
        try {
            const res = await fetch(`/api/v1/courses/${deletingCourse._id}`, { method: "DELETE" });
            if (res.ok) {
                fetchCourses();
                toast.success("Course deleted successfully");
            } else {
                const error = await res.json();
                toast.error(error.error || "Failed to delete course");
            }
        } catch (err) {
            console.error(err);
            toast.error("Failed to delete course");
        } finally {
            setDeletingCourse(null);
        }
    };

    const handleEditClick = (course) => {
        setEditingCourse(course);
        const totalSems = course.collegeConfig?.totalSemesters || (course.duration?.value ? Math.round(course.duration.value / 6) : 8);
        setFormData({
            name: course.name || "",
            code: course.code || "",
            description: course.description || "",
            department: course.department?._id || course.department || "",
            duration: {
                value: course.duration?.value || (isCollege ? totalSems * 6 : 12),
                unit: course.duration?.unit || "months"
            },
            fees: {
                amount: course.fees?.amount || "",
                currency: course.fees?.currency || "INR"
            },
            subjects: course.subjects || [],
            collegeConfig: {
                totalSemesters: totalSems,
                billingCycle: course.collegeConfig?.billingCycle || 'YEARLY',
                yearWiseFees: course.collegeConfig?.yearWiseFees || []
            }
        });
        setDifferentFeePerYear(Boolean(course.collegeConfig?.yearWiseFees?.length > 0));
        setIsAddModalOpen(true);
        setActiveMenu(null);
    };

    // Bundle Handlers
    const handleSaveBundle = async (e) => {
        e.preventDefault();
        if (bundleFormData.courses.length < 2) {
            toast.error("Please select at least 2 courses for the bundle offer");
            return;
        }

        try {
            const url = editingBundle ? `/api/v1/course-bundles/${editingBundle._id}` : "/api/v1/course-bundles";
            const method = editingBundle ? "PATCH" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...bundleFormData,
                    bundlePrice: parseFloat(bundleFormData.bundlePrice) || 0
                })
            });

            if (res.ok) {
                setIsAddBundleModalOpen(false);
                setEditingBundle(null);
                setBundleFormData({ title: "", code: "", description: "", courses: [], bundlePrice: "" });
                fetchBundles();
                toast.success(editingBundle ? "Course bundle updated" : "Course bundle offer created");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to save course bundle");
            }
        } catch (err) {
            console.error(err);
            toast.error("An error occurred");
        }
    };

    const handleToggleBundleActive = async (bundle) => {
        try {
            const res = await fetch(`/api/v1/course-bundles/${bundle._id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive: !bundle.isActive })
            });

            if (res.ok) {
                fetchBundles();
                toast.success(`Bundle ${!bundle.isActive ? 'activated' : 'deactivated'}`);
            }
        } catch (err) {
            toast.error("Failed to toggle bundle status");
        }
    };

    const confirmDeleteBundle = async () => {
        if (!deletingBundle) return;
        try {
            const res = await fetch(`/api/v1/course-bundles/${deletingBundle._id}`, { method: "DELETE" });
            if (res.ok) {
                fetchBundles();
                toast.success("Course bundle deleted");
            } else {
                const err = await res.json();
                toast.error(err.error || "Failed to delete bundle");
            }
        } catch (err) {
            toast.error("Failed to delete bundle");
        } finally {
            setDeletingBundle(null);
        }
    };

    const handleEditBundleClick = (bundle) => {
        setEditingBundle(bundle);
        setBundleFormData({
            title: bundle.title || "",
            code: bundle.code || "",
            description: bundle.description || "",
            courses: (bundle.courses || []).map(c => c._id || c),
            bundlePrice: bundle.bundlePrice || ""
        });
        setIsAddBundleModalOpen(true);
    };

    // Filter & Sort Logic for Courses (Natural grade sorting)
    const filteredCourses = courses.filter(course =>
        course.name?.toLowerCase().includes(search.toLowerCase()) ||
        course.code?.toLowerCase().includes(search.toLowerCase())
    ).sort((a, b) => {
        const rankA = getGradeSortRank(a.name);
        const rankB = getGradeSortRank(b.name);
        if (rankA !== rankB) return rankA - rankB;
        return (a.name || "").localeCompare(b.name || "");
    });

    // Filter Logic for Bundles
    const filteredBundles = bundles.filter(b =>
        b.title?.toLowerCase().includes(search.toLowerCase()) ||
        b.code?.toLowerCase().includes(search.toLowerCase())
    );

    return (
        <div className="space-y-6">
            {/* Header Action Bar & Segmented Tabs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-2">
                {isVocational ? (
                    <div className="inline-flex p-1 bg-slate-100/90 rounded-xl border border-slate-200/60 shadow-2xs">
                        <button
                            onClick={() => setActiveTab("courses")}
                            className={cn(
                                "flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer active:scale-95 transition-[background-color,color,box-shadow,transform] duration-150",
                                activeTab === "courses"
                                    ? "bg-white text-slate-900 shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                            )}
                        >
                            <BookOpen size={14} />
                            <span>Individual Courses</span>
                        </button>
                        <button
                            onClick={() => setActiveTab("bundles")}
                            className={cn(
                                "flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer active:scale-95 transition-[background-color,color,box-shadow,transform] duration-150",
                                activeTab === "bundles"
                                    ? "bg-white text-slate-900 shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                            )}
                        >
                            <Layers size={14} />
                            <span>Course Bundles & Special Offers</span>
                            <span className="px-1.5 py-0.5 text-[9px] uppercase tracking-wider rounded-md bg-amber-100 text-amber-800 font-bold border border-amber-200/60">
                                Offer Packs
                            </span>
                        </button>
                    </div>
                ) : (
                    <div className="space-y-0.5">
                        <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                            {isSchool ? "Classes & Grades" : "Course Curriculum"}
                        </h2>
                        <p className="text-xs text-slate-500 font-medium">
                            {isSchool ? "Manage academic classes, sections, and subjects" : "Manage active courses, durations, and fee structures"}
                        </p>
                    </div>
                )}

                {session?.user?.role !== 'instructor' && (
                    activeTab === "courses" ? (
                        <Button
                            onClick={() => {
                                setEditingCourse(null);
                                setDifferentFeePerYear(false);
                                setFormData({
                                    name: "",
                                    code: "",
                                    description: "",
                                    department: "",
                                    duration: isCollege ? { value: "48", unit: "months" } : { value: "", unit: "months" },
                                    fees: { amount: "", currency: "INR", feeStructureMode: "BUNDLED", components: [] },
                                    subjects: [],
                                    collegeConfig: {
                                        totalSemesters: 8,
                                        billingCycle: "YEARLY",
                                        yearWiseFees: []
                                    }
                                });
                                setIsAddModalOpen(true);
                            }}
                            size="md"
                            className="flex items-center gap-2 px-5 shadow-xs"
                        >
                            <Plus size={16} strokeWidth={2.5} />
                            <span>Add New {isSchool ? "Class" : "Course"}</span>
                        </Button>
                    ) : (
                        <Button
                            onClick={() => {
                                setEditingBundle(null);
                                setBundleFormData({ title: "", code: "", description: "", courses: [], bundlePrice: "" });
                                setIsAddBundleModalOpen(true);
                            }}
                            size="md"
                            className="flex items-center gap-2 px-5 bg-premium-blue hover:bg-blue-700 text-white shadow-xs"
                        >
                            <Plus size={16} strokeWidth={2.5} />
                            <span>Create Course Bundle Offer</span>
                        </Button>
                    )
                )}
            </div>

            {activeTab === "courses" ? (
                <div className="space-y-4">
                    {/* Quick Add Classes Bar for Schools (hidden for PU Colleges) */}
                    {isSchool && !isClassBasedCollege && session?.user?.role !== 'instructor' && (
                        <div className="bg-gradient-to-r from-blue-50/80 via-indigo-50/40 to-slate-50 border border-blue-100/90 rounded-xl p-3 sm:p-3.5 shadow-2xs space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                                    <Zap size={14} className="text-amber-500 fill-amber-500" />
                                    <span>Quick Add Classes</span>
                                    <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">1-Click</span>
                                </div>
                                <span className="text-[11px] text-slate-500 font-medium">
                                    Click any class below to create it instantly with default Section A
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {SCHOOL_CLASS_PRESETS.map((preset) => {
                                    const added = Boolean(findMatchingCourse(preset, courses));
                                    const isAdding = quickAddingPreset === preset.name;
                                    return (
                                        <button
                                            key={preset.name}
                                            type="button"
                                            disabled={added || isAdding}
                                            onClick={() => handleQuickAddClass(preset)}
                                            title={added ? `${preset.label} is already added` : `Quick add ${preset.label} in one click`}
                                            className={cn(
                                                "px-2.5 py-1 text-xs font-semibold rounded-lg transition-all duration-150 flex items-center gap-1",
                                                added
                                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80 cursor-default opacity-85 font-medium"
                                                    : "bg-white text-slate-700 border border-slate-200 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/60 active:scale-95 shadow-2xs cursor-pointer"
                                            )}
                                        >
                                            {added ? (
                                                <>
                                                    <Check size={11} strokeWidth={2.5} className="text-emerald-600" />
                                                    <span>{preset.label}</span>
                                                </>
                                            ) : isAdding ? (
                                                <>
                                                    <LoadingSpinner size="xs" />
                                                    <span>{preset.label}</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Plus size={11} className="text-slate-400" />
                                                    <span>{preset.label}</span>
                                                </>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Individual Courses / Classes Table View */}
                    <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-3.5 bg-slate-50/60 border-b border-slate-100">
                        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto flex-1">
                            {institutes.length > 0 && (
                                <div className="min-w-[180px]">
                                    <Select
                                        value={selectedInstitute}
                                        onChange={(val) => setSelectedInstitute(val)}
                                        placeholder="All Institutes"
                                        buttonClassName="bg-white border-slate-200 text-xs py-1.5"
                                        options={[
                                            { label: "All Institutes", value: "" },
                                            ...institutes.map(i => ({ label: i.name, value: i._id }))
                                        ]}
                                    />
                                </div>
                            )}
                            <div className="relative w-full md:max-w-sm">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                <input
                                    type="text"
                                    placeholder={`Search ${isSchool ? "classes" : "courses"}...`}
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-premium-blue focus:ring-1 focus:ring-premium-blue/20 transition-colors"
                                />
                                {search && (
                                    <button
                                        onClick={() => setSearch("")}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 active:scale-90 transition-transform cursor-pointer"
                                    >
                                        <X size={12} />
                                    </button>
                                )}
                            </div>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500 font-mono shrink-0 bg-white px-2.5 py-1 rounded-md border border-slate-200/70 shadow-2xs self-start md:self-auto">
                            {filteredCourses.length} {isSchool ? "Classes" : "Courses"} Total
                        </span>
                    </div>

                    <div className="relative">
                        <AnimatePresence mode="wait">
                            {loading ? (
                                <motion.div
                                    key="loading"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.18 }}
                                    className="py-24 flex items-center justify-center min-h-[300px]"
                                >
                                    <LoadingSpinner />
                                </motion.div>
                            ) : filteredCourses.length > 0 ? (
                                <motion.div
                                    key="courses-table"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.22 }}
                                    className="overflow-x-auto min-h-[300px]"
                                >
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                                                <th className="px-5 py-3">{isSchool ? "Class" : "Course"} Detail</th>
                                                <th className="px-5 py-3">Code</th>
                                                <th className="px-5 py-3">Duration</th>
                                                {session?.user?.role !== 'instructor' && (
                                                    <th className="px-5 py-3 text-right">Total Fees</th>
                                                )}
                                                {session?.user?.role !== 'instructor' && (
                                                    <th className="px-5 py-3 text-right">Actions</th>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {filteredCourses.map((course, idx) => (
                                                <motion.tr
                                                    key={course._id}
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{
                                                        duration: 0.28,
                                                        delay: Math.min(idx * 0.035, 0.22),
                                                        ease: [0.16, 1, 0.3, 1]
                                                    }}
                                                    className="hover:bg-slate-50/70 transition-colors group"
                                                >
                                                    <td className="px-5 py-3.5">
                                                        <div className="flex items-start gap-3">
                                                            <div className="w-8 h-8 rounded-lg bg-blue-50/80 text-blue-600 border border-blue-100/60 flex items-center justify-center shrink-0 mt-0.5">
                                                                <BookOpen size={15} />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <Link href={`/admin/courses/${course._id}`} className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors text-sm tracking-tight block truncate">
                                                                    {course.name}
                                                                </Link>
                                                                {course.description && (
                                                                    <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{course.description}</p>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3.5">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100/90 text-slate-600 border border-slate-200/70">
                                                                {course.code}
                                                            </span>
                                                            {isCollege && course.department && (
                                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                                                                    {course.department.code || course.department.name}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-5 py-3.5 text-xs text-slate-600 font-medium">
                                                        <div className="flex items-center gap-1.5">
                                                            <Clock size={13} className="text-slate-400" />
                                                            {isCollege ? (
                                                                <span>
                                                                    {course.collegeConfig?.totalSemesters || Math.round((course.duration?.value || 48) / 6)} Semesters
                                                                    <span className="text-slate-400 ml-1">({Math.round((course.collegeConfig?.totalSemesters || Math.round((course.duration?.value || 48) / 6)) / 2)} Yrs)</span>
                                                                </span>
                                                            ) : (
                                                                <span>{formatDuration(course.duration?.value, course.duration?.unit)}</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    {session?.user?.role !== 'instructor' && (
                                                        <td className="px-5 py-3.5 text-right">
                                                            <div className="flex flex-col items-end">
                                                                <span className="font-bold text-slate-900 font-mono text-sm">
                                                                    ₹{course.fees?.amount?.toLocaleString() || 0}
                                                                </span>
                                                                {course.fees?.feeStructureMode === 'ITEMIZED' && (
                                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 mt-0.5">
                                                                        Itemized ({course.fees?.components?.length || 0} heads)
                                                                    </span>
                                                                )}
                                                                {isCollege && (
                                                                    <span className="text-[10px] text-slate-400 font-medium">
                                                                        {course.collegeConfig?.billingCycle === 'SEMESTER' ? 'per semester' : 'per year'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                    )}
                                                    {session?.user?.role !== 'instructor' && (
                                                        <td className="px-5 py-3.5 text-right">
                                                            <div className="flex items-center justify-end gap-1.5">
                                                                <Link
                                                                    href={`/admin/courses/${course._id}/subjects`}
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50/50 hover:bg-blue-50 border border-blue-200/50 rounded-lg active:scale-95 transition-[background-color,border-color,transform]"
                                                                    title="Manage & Assign Subjects"
                                                                >
                                                                    <BookOpen size={13} />
                                                                    <span>Subjects</span>
                                                                </Link>
                                                                <button
                                                                    onClick={() => handleEditClick(course)}
                                                                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 active:scale-90 rounded-lg transition-[color,background-color,transform] cursor-pointer"
                                                                    title="Edit"
                                                                >
                                                                    <Edit2 size={15} strokeWidth={1.8} />
                                                                </button>
                                                                <button
                                                                    onClick={() => setDeletingCourse(course)}
                                                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 active:scale-90 rounded-lg transition-[color,background-color,transform] cursor-pointer"
                                                                    title="Delete"
                                                                >
                                                                    <Trash2 size={15} strokeWidth={1.8} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    )}
                                                </motion.tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="empty"
                                    initial={{ opacity: 0, scale: 0.98 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.2 }}
                                >
                                    <EmptyState
                                        icon={Library}
                                        title={`No ${isSchool ? "classes" : "courses"} found`}
                                        description={`Get started by creating your first ${isSchool ? "class" : "course"}.`}
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>
                </div>
            ) : (
                /* Course Bundles & Special Offers View (Vocational) */
                <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-3.5 bg-slate-50/60 border-b border-slate-100">
                        <div className="relative w-full md:max-w-sm">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="Search course bundles..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-premium-blue focus:ring-1 focus:ring-premium-blue/20 transition-colors"
                            />
                            {search && (
                                <button
                                    onClick={() => setSearch("")}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 active:scale-90 transition-transform cursor-pointer"
                                >
                                    <X size={12} />
                                </button>
                            )}
                        </div>
                        <span className="text-[11px] font-semibold text-blue-700 bg-blue-50/80 border border-blue-200/60 px-2.5 py-1 rounded-md font-mono self-start md:self-auto">
                            {filteredBundles.length} Bundle Offers Total
                        </span>
                    </div>

                    <div className="p-5">
                        <AnimatePresence mode="wait">
                            {loadingBundles ? (
                                <motion.div
                                    key="loading-bundles"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    className="p-12 flex justify-center"
                                >
                                    <LoadingSpinner />
                                </motion.div>
                            ) : filteredBundles.length > 0 ? (
                                <motion.div
                                    key="bundles-grid"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
                                >
                                    {filteredBundles.map((bundle, idx) => {
                                        const origPrice = bundle.originalPrice || 0;
                                        const offerPrice = bundle.bundlePrice || 0;
                                        const savings = origPrice > offerPrice ? origPrice - offerPrice : 0;
                                        const discountPercent = origPrice > 0 ? Math.round((savings / origPrice) * 100) : 0;

                                        return (
                                            <motion.div
                                                key={bundle._id}
                                                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                transition={{
                                                    duration: 0.28,
                                                    delay: Math.min(idx * 0.04, 0.24),
                                                    ease: [0.16, 1, 0.3, 1]
                                                }}
                                                className={`relative rounded-xl border bg-white p-5 transition-shadow hover:shadow-sm flex flex-col justify-between ${
                                                    !bundle.isActive ? 'opacity-70 border-slate-200' : 'border-slate-200/80'
                                                }`}
                                            >
                                                <div>
                                                    {/* Header Badge */}
                                                    <div className="flex items-start justify-between gap-2 mb-3">
                                                        <div>
                                                            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                                                                {bundle.code}
                                                            </span>
                                                            <h3 className="font-bold text-slate-900 text-base mt-1.5 line-clamp-1 tracking-tight">
                                                                {bundle.title}
                                                            </h3>
                                                        </div>
                                                        <button
                                                            onClick={() => handleToggleBundleActive(bundle)}
                                                            title={bundle.isActive ? "Deactivate Offer" : "Activate Offer"}
                                                            className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 active:scale-95 transition-[background-color,color,transform] cursor-pointer ${
                                                                bundle.isActive
                                                                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                                                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                                                            }`}
                                                        >
                                                            {bundle.isActive ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                                                            <span>{bundle.isActive ? 'Active' : 'Draft'}</span>
                                                        </button>
                                                    </div>

                                                    {bundle.description && (
                                                        <p className="text-xs text-slate-500 line-clamp-2 mb-4">
                                                            {bundle.description}
                                                        </p>
                                                    )}

                                                    {/* Bundled Courses Chips */}
                                                    <div className="mb-4 space-y-1.5">
                                                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                                            Includes {bundle.courses?.length || 0} Courses:
                                                        </div>
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {(bundle.courses || []).map((c) => (
                                                                <span
                                                                    key={c._id || c}
                                                                    className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100/80 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200/60"
                                                                >
                                                                    <BookOpen size={11} className="text-blue-500" />
                                                                    <span>{c.name || 'Course'}</span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Pricing & Offer Savings Banner */}
                                                <div className="pt-4 border-t border-slate-100 mt-2">
                                                    <div className="flex items-center justify-between">
                                                        <div>
                                                            <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                                                                Bundle Offer Fee
                                                            </div>
                                                            <div className="flex items-baseline gap-2">
                                                                <span className="text-xl font-black text-slate-900 font-mono">
                                                                    ₹{offerPrice.toLocaleString()}
                                                                </span>
                                                                {origPrice > offerPrice && (
                                                                    <span className="text-xs text-slate-400 line-through font-medium font-mono">
                                                                        ₹{origPrice.toLocaleString()}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {discountPercent > 0 && (
                                                            <div className="bg-amber-50 text-amber-800 border border-amber-200/80 font-bold text-xs px-2.5 py-1 rounded-lg flex items-center gap-1">
                                                                <Tag size={12} />
                                                                <span>SAVE {discountPercent}%</span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Action buttons */}
                                                    <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-slate-50">
                                                        <button
                                                            onClick={() => handleEditBundleClick(bundle)}
                                                            className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg active:scale-95 transition-[color,background-color,transform] flex items-center gap-1.5 cursor-pointer"
                                                        >
                                                            <Edit2 size={13} strokeWidth={1.8} />
                                                            <span>Edit</span>
                                                        </button>
                                                        <button
                                                            onClick={() => setDeletingBundle(bundle)}
                                                            className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg active:scale-95 transition-[color,background-color,transform] flex items-center gap-1.5 cursor-pointer"
                                                        >
                                                            <Trash2 size={13} strokeWidth={1.8} />
                                                            <span>Delete</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="empty-bundles"
                                    initial={{ opacity: 0, scale: 0.98 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0 }}
                                >
                                    <EmptyState
                                        icon={Library}
                                        title="No course bundle offers created yet"
                                        description="Bundle 2 or more courses together into an attractive discount offer pack for students."
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>
            )}

            {/* Modal: Add/Edit Course */}
            <Modal
                isOpen={isAddModalOpen}
                onClose={() => setIsAddModalOpen(false)}
                title={editingCourse ? `Edit ${isSchool ? "Class" : "Course"}` : `Add New ${isSchool ? "Class" : "Course"}`}
                className={isCollege ? "max-w-4xl" : "max-w-2xl"}
            >
                <form onSubmit={handleSaveCourse} className="space-y-6">
                    {isCollege ? (
                        /* College: 2-Column Responsive Layout */
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {/* Left Column: Basic Information */}
                            <div className="space-y-4">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-widest pb-1.5 border-b border-slate-100">
                                    Course Details
                                </div>

                                <Input
                                    id="name"
                                    label="Course Name"
                                    placeholder="e.g. B.Tech Computer Science"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    required
                                />

                                <div className="grid grid-cols-2 gap-3">
                                    <Input
                                        id="code"
                                        label="Course Code"
                                        placeholder="e.g. BTECHCSE"
                                        value={formData.code}
                                        onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                                        required
                                    />
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">Academic Department</label>
                                        <Select
                                            value={formData.department || ""}
                                            onChange={(val) => setFormData({ ...formData, department: val || null })}
                                            placeholder="Select Department..."
                                            options={[
                                                { label: "No Department (General)", value: "" },
                                                ...departments.map(d => ({ label: `${d.name} (${d.code})`, value: d._id }))
                                            ]}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">Description</label>
                                    <textarea
                                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 outline-none focus:border-premium-blue/50 focus:ring-4 focus:ring-premium-blue/10 min-h-[160px] text-sm text-slate-700 placeholder:text-slate-400 transition-all resize-none"
                                        placeholder="Brief description of the course..."
                                        value={formData.description}
                                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Right Column: Degree Architecture & Fee Blueprint */}
                            <div className="space-y-4">
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-widest pb-1.5 border-b border-slate-100">
                                    Degree Duration & Fees
                                </div>

                                {/* Degree Duration & Semesters */}
                                <div className="space-y-2">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">
                                        Degree Duration & Semesters
                                    </label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {[
                                            { label: "4 Years", sems: 8, desc: "B.Tech, B.E., B.Pharm" },
                                            { label: "3 Years", sems: 6, desc: "BCA, B.Com, B.Sc, BBA" },
                                            { label: "2 Years", sems: 4, desc: "MBA, MCA, M.Tech, M.Sc" }
                                        ].map((preset) => {
                                            const isSelected = formData.collegeConfig?.totalSemesters === preset.sems;
                                            return (
                                                <button
                                                    key={preset.sems}
                                                    type="button"
                                                    onClick={() => {
                                                        setFormData(prev => ({
                                                            ...prev,
                                                            duration: { value: preset.sems * 6, unit: "months" },
                                                            collegeConfig: { ...prev.collegeConfig, totalSemesters: preset.sems }
                                                        }));
                                                    }}
                                                    className={`p-2.5 rounded-lg text-left border transition-all cursor-pointer ${
                                                        isSelected
                                                            ? "border-blue-600 bg-blue-50/60 text-blue-900 ring-1 ring-blue-600"
                                                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                                                    }`}
                                                >
                                                    <div className="text-xs font-bold">{preset.label}</div>
                                                    <div className="text-[11px] font-medium text-slate-500">{preset.sems} Semesters</div>
                                                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{preset.desc}</div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {/* Custom Semester Count if needed */}
                                    <div className="flex items-center gap-2 pt-1">
                                        <span className="text-xs text-slate-500 ml-1">Or custom semester count:</span>
                                        <input
                                            type="number"
                                            min="1"
                                            max="12"
                                            className="w-20 px-2.5 py-1 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-md focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                                            value={formData.collegeConfig?.totalSemesters || 8}
                                            onChange={(e) => {
                                                const sems = parseInt(e.target.value, 10) || 1;
                                                setFormData(prev => ({
                                                    ...prev,
                                                    duration: { value: sems * 6, unit: "months" },
                                                    collegeConfig: { ...prev.collegeConfig, totalSemesters: sems }
                                                }));
                                            }}
                                        />
                                        <span className="text-xs text-slate-400">semesters ({Math.round(((formData.collegeConfig?.totalSemesters || 8) * 6) / 12)} years)</span>
                                    </div>
                                </div>

                                {/* Fee Blueprint */}
                                <div className="p-3.5 bg-slate-50/80 border border-slate-200/80 rounded-xl space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-xs font-bold text-slate-900">Fee Blueprint</div>
                                            <div className="text-[11px] text-slate-500">Auto-generates student fee ledgers</div>
                                        </div>
                                        {/* Billing Frequency Toggle */}
                                        <div className="inline-flex rounded-lg p-0.5 bg-slate-200/70 border border-slate-200 text-xs font-semibold">
                                            <button
                                                type="button"
                                                onClick={() => setFormData(prev => ({
                                                    ...prev,
                                                    collegeConfig: { ...prev.collegeConfig, billingCycle: 'YEARLY' }
                                                }))}
                                                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                                                    formData.collegeConfig?.billingCycle === 'YEARLY'
                                                        ? 'bg-white text-slate-900 shadow-xs font-bold'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                Yearly
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFormData(prev => ({
                                                    ...prev,
                                                    collegeConfig: { ...prev.collegeConfig, billingCycle: 'SEMESTER' }
                                                }))}
                                                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                                                    formData.collegeConfig?.billingCycle === 'SEMESTER'
                                                        ? 'bg-white text-slate-900 shadow-xs font-bold'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                Per Sem
                                            </button>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                                        <Input
                                            id="fees"
                                            label={`${formData.collegeConfig?.billingCycle === 'SEMESTER' ? 'Per Semester' : 'Annual'} Fee Amount (₹)`}
                                            type="number"
                                            placeholder="e.g. 58000"
                                            value={formData.fees.amount}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                setFormData(prev => {
                                                    const updatedYearFees = (prev.collegeConfig?.yearWiseFees || []).map(y => ({ ...y, amount: y.amount || parseFloat(val) || 0 }));
                                                    return {
                                                        ...prev,
                                                        fees: { ...prev.fees, amount: val },
                                                        collegeConfig: { ...prev.collegeConfig, yearWiseFees: updatedYearFees }
                                                    };
                                                });
                                            }}
                                            required
                                        />
                                        <div className="text-xs text-slate-500 pt-2 sm:pt-4">
                                            Students can make partial payments flexibly throughout the {formData.collegeConfig?.billingCycle === 'SEMESTER' ? 'semester' : 'academic year'}.
                                        </div>
                                    </div>

                                    {/* Optional Year-Wise Fee Customization */}
                                    <div className="pt-2 border-t border-slate-200/60">
                                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                                            <input
                                                type="checkbox"
                                                checked={differentFeePerYear}
                                                onChange={(e) => {
                                                    const checked = e.target.checked;
                                                    setDifferentFeePerYear(checked);
                                                    if (checked) {
                                                        const totalYears = Math.ceil((formData.collegeConfig?.totalSemesters || 8) / 2);
                                                        const defaultAmt = parseFloat(formData.fees.amount) || 0;
                                                        const initialYears = Array.from({ length: totalYears }, (_, i) => ({
                                                            year: i + 1,
                                                            amount: defaultAmt
                                                        }));
                                                        setFormData(prev => ({
                                                            ...prev,
                                                            collegeConfig: { ...prev.collegeConfig, yearWiseFees: initialYears }
                                                        }));
                                                    }
                                                }}
                                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                            />
                                            <span>Different fee for each year (fee escalation)</span>
                                        </label>

                                        {differentFeePerYear && (
                                            <div className="grid grid-cols-2 gap-2.5 mt-3 pt-1 max-h-40 overflow-y-auto pr-1">
                                                {Array.from({ length: Math.ceil((formData.collegeConfig?.totalSemesters || 8) / 2) }, (_, i) => {
                                                    const yrNum = i + 1;
                                                    const yrFee = formData.collegeConfig?.yearWiseFees?.find(y => y.year === yrNum)?.amount ?? formData.fees.amount;
                                                    return (
                                                        <div key={yrNum} className="p-2 bg-white rounded-lg border border-slate-200">
                                                            <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Year {yrNum}</div>
                                                            <div className="text-[10px] text-slate-400 mb-1">Sem {yrNum * 2 - 1} & {yrNum * 2}</div>
                                                            <input
                                                                type="number"
                                                                value={yrFee}
                                                                onChange={(e) => {
                                                                    const amt = parseFloat(e.target.value) || 0;
                                                                    setFormData(prev => {
                                                                        const currentList = prev.collegeConfig?.yearWiseFees || [];
                                                                        const exists = currentList.some(y => y.year === yrNum);
                                                                        const updated = exists
                                                                            ? currentList.map(y => y.year === yrNum ? { ...y, amount: amt } : y)
                                                                            : [...currentList, { year: yrNum, amount: amt }];
                                                                        return {
                                                                            ...prev,
                                                                            collegeConfig: { ...prev.collegeConfig, yearWiseFees: updated }
                                                                        };
                                                                    });
                                                                }}
                                                                className="w-full px-2 py-1 text-xs font-semibold bg-slate-50 border border-slate-200 rounded focus:border-blue-500 outline-none"
                                                                placeholder="Amount"
                                                            />
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        /* School / Vocational: 2-Column Responsive Layout */
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {isSchool && !isClassBasedCollege && !editingCourse && (
                                <div className="md:col-span-2 p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                            <Zap size={13} className="text-amber-500 fill-amber-500" />
                                            Quick Presets (Click to autofill):
                                        </span>
                                        <span className="text-[11px] text-slate-400 font-medium">Autofills Name & Code</span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {SCHOOL_CLASS_PRESETS.map((p) => {
                                            const isSelected = formData.name === p.name;
                                            return (
                                                <button
                                                    key={p.name}
                                                    type="button"
                                                    onClick={() => {
                                                        setFormData(prev => ({
                                                            ...prev,
                                                            name: p.name,
                                                            code: p.code,
                                                            duration: { value: "12", unit: "months" }
                                                        }));
                                                    }}
                                                    className={cn(
                                                        "px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all cursor-pointer active:scale-95",
                                                        isSelected
                                                            ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                                            : "bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:text-blue-600 shadow-2xs"
                                                    )}
                                                >
                                                    {p.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="space-y-4">
                                <Input
                                    id="name"
                                    label={`${isSchool ? "Class" : "Course"} Name`}
                                    placeholder={isClassBasedCollege ? "e.g. I PUC EBACS" : `e.g. ${isSchool ? "10th Standard" : "Graphic Design"}`}
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    required
                                />
                                <Input
                                    id="code"
                                    label={`${isSchool ? "Class" : "Course"} Code`}
                                    placeholder={isClassBasedCollege ? "e.g. 1EBACS" : `e.g. ${isSchool ? "STD-10" : "GD-101"}`}
                                    value={formData.code}
                                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                                    required
                                />
                                {departments.length > 0 && (
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">Academic Department</label>
                                        <Select
                                            value={formData.department || ""}
                                            onChange={(val) => setFormData({ ...formData, department: val || null })}
                                            placeholder="Select Department..."
                                            options={[
                                                { label: "No Department (General)", value: "" },
                                                ...departments.map(d => ({ label: `${d.name} (${d.code})`, value: d._id }))
                                            ]}
                                        />
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">Description</label>
                                    <textarea
                                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 outline-none focus:border-premium-blue/50 focus:ring-4 focus:ring-premium-blue/10 min-h-[100px] text-sm text-slate-700 placeholder:text-slate-400 transition-all resize-none"
                                        placeholder={`Brief description of the ${isSchool ? "class" : "course"}...`}
                                        value={formData.description}
                                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-2">
                                    <Input
                                        id="durationValue"
                                        label="Duration"
                                        type="number"
                                        placeholder="e.g. 12"
                                        value={formData.duration.value || ""}
                                        onChange={(e) => setFormData({ ...formData, duration: { ...formData.duration, value: e.target.value } })}
                                        required
                                    />
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">Unit</label>
                                        <Select
                                            value={formData.duration.unit}
                                            onChange={(val) => setFormData({ ...formData, duration: { ...formData.duration, unit: val } })}
                                            options={[
                                                { label: "Months", value: "months" },
                                                { label: "Weeks", value: "weeks" },
                                                { label: "Days", value: "days" }
                                            ]}
                                        />
                                    </div>
                                </div>
                                {/* Fee Structure Mode & Inputs */}
                                <div className="space-y-3 p-3.5 bg-slate-50/80 border border-slate-200/80 rounded-xl">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-semibold text-slate-900">
                                            Fee Structure Mode
                                        </label>
                                        <div className="inline-flex p-0.5 bg-slate-200/70 rounded-lg text-xs">
                                            <button
                                                type="button"
                                                onClick={() => setFormData(prev => ({ ...prev, fees: { ...prev.fees, feeStructureMode: "BUNDLED" } }))}
                                                className={cn(
                                                    "px-3 py-1 rounded-md font-medium transition-all text-xs",
                                                    (formData.fees?.feeStructureMode || "BUNDLED") === "BUNDLED"
                                                        ? "bg-white text-slate-900 shadow-sm"
                                                        : "text-slate-600 hover:text-slate-900"
                                                )}
                                            >
                                                All-Inclusive (Bundled)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFormData(prev => {
                                                    const comps = prev.fees?.components || [];
                                                    return {
                                                        ...prev,
                                                        fees: {
                                                            ...prev.fees,
                                                            feeStructureMode: "ITEMIZED",
                                                            components: comps.length > 0 ? comps : [{ name: "", category: "other", amount: "" }]
                                                        }
                                                    };
                                                })}
                                                className={cn(
                                                    "px-3 py-1 rounded-md font-medium transition-all text-xs",
                                                    formData.fees?.feeStructureMode === "ITEMIZED"
                                                        ? "bg-white text-blue-600 shadow-sm"
                                                        : "text-slate-600 hover:text-slate-900"
                                                )}
                                            >
                                                Itemized (Separate Heads)
                                            </button>
                                        </div>
                                    </div>

                                    {(formData.fees?.feeStructureMode || "BUNDLED") === "BUNDLED" ? (
                                        <Input
                                            id="fees"
                                            label="Total Class Fee (₹)"
                                            type="number"
                                            placeholder="e.g. 50000"
                                            value={formData.fees.amount}
                                            onChange={(e) => setFormData({ ...formData, fees: { ...formData.fees, amount: e.target.value } })}
                                            helperText="Single bundled fee covering everything for this class."
                                        />
                                    ) : (
                                        <div className="space-y-3 pt-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-[11px] text-slate-500">
                                                    Define each fee included in this class (e.g. Base Fee, Lab Fee, Kit) and its amount.
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData(prev => ({
                                                        ...prev,
                                                        fees: {
                                                            ...prev.fees,
                                                            components: [...(prev.fees.components || []), { name: "", category: "other", amount: "" }]
                                                        }
                                                    }))}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-blue-400 text-[11px] font-semibold text-blue-600 shrink-0 transition-colors"
                                                >
                                                    <Plus size={12} /> Add Fee
                                                </button>
                                            </div>

                                            {(() => {
                                                const quickHeads = availableFeeHeads.filter((head) =>
                                                    !(formData.fees.components || []).some(c =>
                                                        (c.feeHead && c.feeHead.toString() === head._id.toString()) ||
                                                        (c.name && c.name.toLowerCase() === head.name.toLowerCase())
                                                    )
                                                );
                                                if (quickHeads.length === 0) return null;
                                                return (
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">Quick add:</span>
                                                        {quickHeads.map((head) => (
                                                            <button
                                                                key={head._id}
                                                                type="button"
                                                                onClick={() => setFormData(prev => {
                                                                    const existing = (prev.fees.components || []).filter(c => c.name?.trim() || c.amount);
                                                                    return {
                                                                        ...prev,
                                                                        fees: {
                                                                            ...prev.fees,
                                                                            components: [...existing, { feeHead: head._id, name: head.name, category: head.category, amount: "" }]
                                                                        }
                                                                    };
                                                                })}
                                                                className="px-2 py-0.5 rounded-full bg-white border border-slate-200 hover:border-blue-400 text-[11px] text-slate-700 hover:text-blue-600 transition-colors"
                                                            >
                                                                + {head.name}
                                                            </button>
                                                        ))}
                                                    </div>
                                                );
                                            })()}

                                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                                {(formData.fees.components || []).map((comp, idx) => (
                                                    <div key={comp.feeHead || idx} className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg">
                                                        <Input
                                                            type="text"
                                                            placeholder="Fee name (e.g. Base Fee, Lab Fee)"
                                                            value={comp.name || ""}
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    fees: {
                                                                        ...prev.fees,
                                                                        components: (prev.fees.components || []).map((c, i) => i === idx ? { ...c, name: val } : c)
                                                                    }
                                                                }));
                                                            }}
                                                            className="h-8 text-xs py-1 flex-1"
                                                        />
                                                        <div className="w-28 shrink-0">
                                                            <Input
                                                                type="number"
                                                                min="0"
                                                                placeholder="Amount (₹)"
                                                                value={comp.amount ?? ""}
                                                                onChange={(e) => {
                                                                    const val = e.target.value;
                                                                    setFormData(prev => ({
                                                                        ...prev,
                                                                        fees: {
                                                                            ...prev.fees,
                                                                            components: (prev.fees.components || []).map((c, i) => i === idx ? { ...c, amount: val } : c)
                                                                        }
                                                                    }));
                                                                }}
                                                                className="h-8 text-xs py-1"
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            aria-label="Remove fee component"
                                                            onClick={() => setFormData(prev => ({
                                                                ...prev,
                                                                fees: {
                                                                    ...prev.fees,
                                                                    components: (prev.fees.components || []).filter((_, i) => i !== idx)
                                                                }
                                                            }))}
                                                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors shrink-0"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>

                                            {/* Calculated Total Banner */}
                                            <div className="flex items-center justify-between p-2.5 bg-blue-50/80 border border-blue-200/60 rounded-lg text-xs">
                                                <span className="font-semibold text-blue-900">Total Calculated Class Fee:</span>
                                                <span className="font-mono font-bold text-blue-700 text-sm">
                                                    ₹{((formData.fees.components || []).reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0)).toLocaleString()}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="pt-4 border-t border-slate-100 flex gap-3">
                        <Button type="button" variant="outline" className="flex-1" onClick={() => setIsAddModalOpen(false)}>Cancel</Button>
                        <Button type="submit" className="flex-1">{editingCourse ? `Update ${isSchool ? "Class" : "Course"}` : `Create ${isSchool ? "Class" : "Course"}`}</Button>
                    </div>
                </form>
            </Modal>

            {/* Modal: Add/Edit Course Bundle (Vocational) */}
            <Modal
                isOpen={isAddBundleModalOpen}
                onClose={() => {
                    setIsAddBundleModalOpen(false);
                    setEditingBundle(null);
                }}
                title={editingBundle ? "Edit Course Bundle Offer" : "Create Course Bundle Offer"}
                className="max-w-2xl"
            >
                <form onSubmit={handleSaveBundle} className="space-y-6">
                    <div className="space-y-4">
                        <Input
                            id="bundleTitle"
                            label="Bundle / Offer Title"
                            placeholder="e.g. Master Graphic & Web Design Bundle"
                            value={bundleFormData.title}
                            onChange={(e) => setBundleFormData({ ...bundleFormData, title: e.target.value })}
                            required
                        />

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Input
                                id="bundleCode"
                                label="Bundle Code"
                                placeholder="e.g. BNDL-GWD"
                                value={bundleFormData.code}
                                onChange={(e) => setBundleFormData({ ...bundleFormData, code: e.target.value.toUpperCase() })}
                                required
                            />
                            <Input
                                id="bundlePrice"
                                label="Special Bundle Offer Fee (₹)"
                                type="number"
                                placeholder="e.g. 75000"
                                value={bundleFormData.bundlePrice}
                                onChange={(e) => setBundleFormData({ ...bundleFormData, bundlePrice: e.target.value })}
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">
                                Description (Optional)
                            </label>
                            <textarea
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 outline-none focus:border-premium-blue/50 focus:ring-4 focus:ring-premium-blue/10 min-h-[80px] text-sm text-slate-700 placeholder:text-slate-400 transition-all resize-none"
                                placeholder="Highlight student savings, job pathways, or special package features..."
                                value={bundleFormData.description}
                                onChange={(e) => setBundleFormData({ ...bundleFormData, description: e.target.value })}
                            />
                        </div>

                        {/* Courses Selection */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="text-xs font-semibold uppercase tracking-wider text-foreground/70 ml-1">
                                    Select Courses to Bundle (Min 2) *
                                </label>
                                <span className="text-xs font-medium text-slate-500">
                                    {bundleFormData.courses.length} selected
                                </span>
                            </div>

                            <div className="border border-slate-200 rounded-xl p-3 max-h-52 overflow-y-auto space-y-2 bg-slate-50/50">
                                {courses.length > 0 ? (
                                    courses.map((course) => {
                                        const isChecked = bundleFormData.courses.includes(course._id);
                                        return (
                                            <label
                                                key={course._id}
                                                className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                                    isChecked
                                                        ? "bg-blue-50/70 border-blue-200 text-blue-900"
                                                        : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                                                }`}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={(e) => {
                                                            const newSelected = e.target.checked
                                                                ? [...bundleFormData.courses, course._id]
                                                                : bundleFormData.courses.filter(id => id !== course._id);
                                                            setBundleFormData({ ...bundleFormData, courses: newSelected });
                                                        }}
                                                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                                                    />
                                                    <div>
                                                        <div className="text-sm font-semibold">{course.name}</div>
                                                        <div className="text-xs text-slate-500 font-mono">{course.code}</div>
                                                    </div>
                                                </div>
                                                <div className="text-xs font-mono font-semibold text-slate-700">
                                                    ₹{(course.fees?.amount || 0).toLocaleString()}
                                                </div>
                                            </label>
                                        );
                                    })
                                ) : (
                                    <div className="text-xs text-slate-400 text-center py-4">
                                        No courses available to bundle. Create individual courses first.
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Pricing Summary Calculation */}
                        {bundleFormData.courses.length > 0 && (() => {
                            const selectedCourseObjs = courses.filter(c => bundleFormData.courses.includes(c._id));
                            const originalSum = selectedCourseObjs.reduce((sum, c) => sum + (c.fees?.amount || 0), 0);
                            const offerAmt = parseFloat(bundleFormData.bundlePrice) || 0;
                            const diff = originalSum > offerAmt ? originalSum - offerAmt : 0;
                            const discountPct = originalSum > 0 && diff > 0 ? Math.round((diff / originalSum) * 100) : 0;

                            return (
                                <div className="p-3.5 bg-blue-50/60 border border-blue-100 rounded-xl space-y-2">
                                    <div className="text-xs font-bold text-blue-900 uppercase tracking-wider">
                                        Package Pricing Summary
                                    </div>
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-slate-600">Sum of Individual Course Fees:</span>
                                        <span className="font-mono font-bold text-slate-800">₹{originalSum.toLocaleString()}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-slate-600">Bundle Offer Price:</span>
                                        <span className="font-mono font-bold text-emerald-700">₹{offerAmt.toLocaleString()}</span>
                                    </div>
                                    {discountPct > 0 && (
                                        <div className="flex items-center justify-between pt-2 border-t border-blue-100 text-xs font-bold text-emerald-800">
                                            <span>Student Savings:</span>
                                            <span>₹{diff.toLocaleString()} ({discountPct}% OFF)</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            className="flex-1"
                            onClick={() => {
                                setIsAddBundleModalOpen(false);
                                setEditingBundle(null);
                            }}
                        >
                            Cancel
                        </Button>
                        <Button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-700 text-white">
                            {editingBundle ? "Update Bundle Offer" : "Create Bundle Offer"}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Confirm Dialogs */}
            <ConfirmDialog
                isOpen={!!deletingCourse}
                onCancel={() => setDeletingCourse(null)}
                onConfirm={confirmDelete}
                title={`Delete ${isSchool ? "Class" : "Course"}`}
                message={`Are you sure you want to delete "${deletingCourse?.name}" (${deletingCourse?.code})? This action will remove the ${isSchool ? "class" : "course"}. Note: Courses with active batches cannot be deleted.`}
            />

            <ConfirmDialog
                isOpen={!!deletingBundle}
                onCancel={() => setDeletingBundle(null)}
                onConfirm={confirmDeleteBundle}
                title="Delete Course Bundle"
                message={`Are you sure you want to delete bundle "${deletingBundle?.title}"? This action cannot be undone.`}
            />
        </div>
    );
}
