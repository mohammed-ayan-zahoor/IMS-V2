"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import Link from "next/link";
import Badge from "@/components/ui/Badge";
import {
    Users,
    User,
    BookOpen,
    Layers3,
    CreditCard,
    ArrowUpRight,
    TrendingUp,
    Trophy,
    AlertCircle,
    Clock,
    MessageSquare,
    ChevronRight,
    Loader2,
    Calendar as CalendarIcon,
    Plus,
    Minus,
    X,
    Sparkles
} from "lucide-react";
import { useAcademicSession } from "@/contexts/AcademicSessionContext";
import { useToast } from "@/contexts/ToastContext";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import StudentSearch from "@/components/admin/StudentSearch";
import InstructorMobileDashboard from "@/components/instructor/InstructorMobileDashboard";
import ProgramEnrollment from "@/components/admin/ProgramEnrollment";
import RecentActivity from "@/components/admin/RecentActivity";
import RecentAdmissions from "@/components/admin/RecentAdmissions";

const StatCard = ({ title, value, icon: Icon, trend, trendType = "up", colorClass, iconColorClass, loading, style }) => (
    <div className={cn("px-4 py-3 transition-colors duration-150 stat-card-enter flex flex-col justify-between gap-1.5 min-w-0", colorClass)} style={style}>
        <div className="flex justify-between items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-700 uppercase truncate">{title}</span>
            <Icon size={15} strokeWidth={2} className={cn("shrink-0", iconColorClass)} />
        </div>
        <div className="flex items-baseline justify-between gap-2 min-w-0">
            {loading ? (
                <div className="h-7 w-20 bg-black/[0.07] animate-pulse rounded" />
            ) : (
                <h2 className="text-[24px] font-bold text-slate-900 leading-none tracking-tight tabular-nums">{value}</h2>
            )}
            {loading ? (
                <div className="h-4 w-14 bg-black/[0.07] animate-pulse rounded" />
            ) : trend ? (
                <span className={cn(
                    "px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border shrink-0",
                    trendType === "up" ? "bg-emerald-100/90 border-emerald-300 text-emerald-800" : trendType === "down" ? "bg-rose-100/90 border-rose-300 text-rose-800" : "bg-white/80 border-slate-200 text-slate-700"
                )}>
                    {trendType === "up" ? <TrendingUp size={10} /> : trendType === "down" ? <TrendingUp size={10} className="rotate-180" /> : <Clock size={10} />}
                    {trend}
                </span>
            ) : null}
        </div>
    </div>
);


const getStatusBadge = (status) => {
    const statusConfig = {
        'ACTIVE': { variant: 'success', label: 'Active' },
        'COMPLETED': { variant: 'info', label: 'Completed' },
        'DROPPED': { variant: 'error', label: 'Dropped' },
        'PAUSED': { variant: 'warning', label: 'Paused' }
    };
    const config = statusConfig[status] || statusConfig['ACTIVE'];
    return <Badge variant={config.variant}>{config.label}</Badge>;
};


export default function AdminDashboard() {
    const [dashboardData, setDashboardData] = useState(null);
    const [activityEvents, setActivityEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const { sessions, selectedSessionId, changeSession, loading: loadingSessions } = useAcademicSession();
    const { data: session } = useSession();
    const toast = useToast();
    
    const instituteType = session?.user?.institute?.type || 'VOCATIONAL';
    const isSchool = instituteType === 'SCHOOL' || session?.user?.institute?.code === 'QUANTECH';
    const isCollege = instituteType === 'COLLEGE';
    const hasAcademicStructure = isSchool || isCollege;
    const isVocational = !hasAcademicStructure;

    const [isBuyModalOpen, setIsBuyModalOpen] = useState(false);
    const [buySlots, setBuySlots] = useState(1);
    const [purchasing, setPurchasing] = useState(false);
    const [mounted, setMounted] = useState(false);
    const reduceMotion = useReducedMotion();

    useEffect(() => {
        setMounted(true);
    }, []);

    const loadRazorpayScript = () => {
        return new Promise((resolve) => {
            if (window.Razorpay) {
                resolve(true);
                return;
            }
            const script = document.createElement("script");
            script.src = "https://checkout.razorpay.com/v1/checkout.js";
            script.onload = () => resolve(true);
            script.onerror = () => resolve(false);
            document.body.appendChild(script);
        });
    };

    const handleBuySlots = async () => {
        try {
            setPurchasing(true);
            const loaded = await loadRazorpayScript();
            if (!loaded) {
                toast.error("Failed to load payment gateway checkout client.");
                setPurchasing(false);
                return;
            }

            const orderRes = await fetch("/api/v1/billing/create-order", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ slots: buySlots })
            });

            if (!orderRes.ok) {
                const errData = await orderRes.json().catch(() => ({}));
                throw new Error(errData.error || "Failed to initiate purchase order");
            }

            const orderData = await orderRes.json();

            const options = {
                key: orderData.keyId,
                amount: orderData.amount,
                currency: orderData.currency,
                name: "Quantech platform",
                description: `Purchase of ${buySlots} Student Limit Slots (adds ${buySlots * 10} students)`,
                order_id: orderData.orderId,
                handler: async function (response) {
                    try {
                        setPurchasing(true);
                        const verifyRes = await fetch("/api/v1/billing/verify-payment", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                razorpayOrderId: response.razorpay_order_id,
                                razorpayPaymentId: response.razorpay_payment_id,
                                razorpaySignature: response.razorpay_signature
                            })
                        });

                        if (!verifyRes.ok) {
                            const errData = await verifyRes.json().catch(() => ({}));
                            throw new Error(errData.error || "Payment verification failed");
                        }

                        const verifyData = await verifyRes.json();
                        toast.success(verifyData.message || "Purchase successful!");
                        setIsBuyModalOpen(false);
                        fetchStats();
                    } catch (error) {
                        toast.error(error.message);
                    } finally {
                        setPurchasing(false);
                    }
                },
                prefill: {
                    name: session?.user?.name || "",
                    email: session?.user?.email || ""
                },
                theme: {
                    color: "#2563EB"
                },
                modal: {
                    ondismiss: function () {
                        setPurchasing(false);
                    }
                }
            };

            const rzp = new window.Razorpay(options);
            rzp.open();

        } catch (error) {
            toast.error(error.message);
            setPurchasing(false);
        }
    };

    // Fetch stats
    const fetchStats = async () => {
        try {
            setLoading(true);
            const url = (hasAcademicStructure && selectedSessionId)
                ? `/api/v1/dashboard/stats?session=${selectedSessionId}&_t=${Date.now()}`
                : `/api/v1/dashboard/stats?_t=${Date.now()}`;
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) setDashboardData(await res.json());
        } catch (error) {
            console.error("Dashboard fetch error:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
        if (['admin', 'super_admin'].includes(session?.user?.role)) {
            fetch("/api/v1/dashboard/activity")
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                    if (d?.events) setActivityEvents(d.events);
                })
                .catch(() => {});
        }
        
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                fetchStats();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [selectedSessionId]);

    const isInstructorOrStaff = ['instructor', 'staff'].includes(session?.user?.role);
    const isAdmin = ['admin', 'super_admin'].includes(session?.user?.role);

    const formatTrend = (val) => {
        if (val === null || val === undefined) return null;
        return `${val >= 0 ? '+' : ''}${val}%`;
    };

    const stats = hasAcademicStructure ? [
        { 
            title: "ACTIVE STUDENTS", 
            value: (dashboardData?.counts?.activeStudents || 0).toLocaleString(), 
            icon: Users, 
            trend: formatTrend(dashboardData?.trends?.student), 
            trendType: (dashboardData?.trends?.student || 0) >= 0 ? "up" : "down",
            colorClass: "bg-blue-100/70 border-blue-300 hover:border-blue-400",
            iconColorClass: "text-blue-700 border-blue-300"
        },
        isAdmin ? {
            title: "FEES TODAY",
            value: `₹${(dashboardData?.counts?.feesCollectedToday || 0).toLocaleString("en-IN")}`,
            icon: CreditCard,
            trend: "Collected",
            trendType: "neutral",
            colorClass: "bg-emerald-100/70 border-emerald-300 hover:border-emerald-400",
            iconColorClass: "text-emerald-700 border-emerald-300"
        } : { 
            title: isSchool ? "CLASSES" : "PROGRAMS", 
            value: (dashboardData?.counts?.programsCount || 0).toLocaleString(), 
            icon: BookOpen, 
            trend: null, 
            trendType: "neutral",
            colorClass: "bg-orange-100/70 border-orange-300 hover:border-orange-400",
            iconColorClass: "text-orange-700 border-orange-300"
        },
        { 
            title: "ENQUIRIES", 
            value: (dashboardData?.counts?.enquiries || 0).toLocaleString(), 
            icon: MessageSquare, 
            trend: formatTrend(dashboardData?.trends?.enquiry), 
            trendType: (dashboardData?.trends?.enquiry || 0) >= 0 ? "up" : "down",
            colorClass: "bg-cyan-100/70 border-cyan-300 hover:border-cyan-400",
            iconColorClass: "text-cyan-700 border-cyan-300"
        },
        { 
            title: isCollege ? "FACULTY & STAFF" : "STAFF", 
            value: (dashboardData?.counts?.staff || 0).toLocaleString(), 
            icon: Layers3, 
            trend: "Stable", 
            trendType: "neutral",
            colorClass: "bg-amber-100/70 border-amber-300 hover:border-amber-400",
            iconColorClass: "text-amber-700 border-amber-300"
        }
    ] : [
        { 
            title: "ACTIVE STUDENTS", 
            value: (dashboardData?.counts?.activeStudents || 0).toLocaleString(), 
            icon: Users, 
            trend: formatTrend(dashboardData?.trends?.student), 
            trendType: (dashboardData?.trends?.student || 0) >= 0 ? "up" : "down",
            colorClass: "bg-blue-100/70 border-blue-300 hover:border-blue-400",
            iconColorClass: "text-blue-700 border-blue-300"
        },
        { 
            title: "COMPLETED", 
            value: (dashboardData?.counts?.completedStudents || 0).toLocaleString(), 
            icon: Trophy, 
            trend: dashboardData?.counts?.totalStudents > 0 
                ? `${Math.round((dashboardData.counts.completedStudents / dashboardData.counts.totalStudents) * 100)}%`
                : "0%",
            trendType: "neutral",
            colorClass: "bg-teal-100/70 border-teal-300 hover:border-teal-400",
            iconColorClass: "text-teal-700 border-teal-300"
        },
        { 
            title: "DROPPED", 
            value: (dashboardData?.counts?.droppedStudents || 0).toLocaleString(), 
            icon: AlertCircle, 
            trend: dashboardData?.counts?.totalStudents > 0 
                ? `${Math.round((dashboardData.counts.droppedStudents / dashboardData.counts.totalStudents) * 100)}%`
                : "0%",
            trendType: "neutral",
            colorClass: "bg-rose-100/70 border-rose-300 hover:border-rose-400",
            iconColorClass: "text-rose-700 border-rose-300"
        },
        isAdmin ? {
            title: "FEES TODAY",
            value: `₹${(dashboardData?.counts?.feesCollectedToday || 0).toLocaleString("en-IN")}`,
            icon: CreditCard,
            trend: "Collected",
            trendType: "neutral",
            colorClass: "bg-orange-100/70 border-orange-300 hover:border-orange-400",
            iconColorClass: "text-orange-700 border-orange-300"
        } : { 
            title: "COURSES", 
            value: (dashboardData?.counts?.programsCount || 0).toLocaleString(), 
            icon: BookOpen, 
            trend: null, 
            trendType: "neutral",
            colorClass: "bg-orange-100/70 border-orange-300 hover:border-orange-400",
            iconColorClass: "text-orange-700 border-orange-300"
        },
        { 
            title: "ENQUIRIES", 
            value: (dashboardData?.counts?.enquiries || 0).toLocaleString(), 
            icon: MessageSquare, 
            trend: formatTrend(dashboardData?.trends?.enquiry), 
            trendType: (dashboardData?.trends?.enquiry || 0) >= 0 ? "up" : "down",
            colorClass: "bg-cyan-100/70 border-cyan-300 hover:border-cyan-400",
            iconColorClass: "text-cyan-700 border-cyan-300"
        },
        { 
            title: "STAFF", 
            value: (dashboardData?.counts?.staff || 0).toLocaleString(), 
            icon: Layers3, 
            trend: "Stable", 
            trendType: "neutral",
            colorClass: "bg-amber-100/70 border-amber-300 hover:border-amber-400",
            iconColorClass: "text-amber-700 border-amber-300"
        }
    ];

    return (
        <>
            {isInstructorOrStaff && (
                <div className="md:hidden">
                    <InstructorMobileDashboard />
                </div>
            )}

            <div className={cn("flex flex-col gap-3.5 lg:h-full lg:overflow-hidden", isInstructorOrStaff ? "hidden md:flex" : "")}>
                {/* Purchase Extra Slots Modal */}
                {mounted && typeof window !== "undefined" && createPortal(
                    <AnimatePresence>
                        {isBuyModalOpen && (
                            <div className="fixed inset-0 z-[9999] flex items-center justify-center p-6">
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.15, ease: 'easeOut' }}
                                    onClick={() => !purchasing && setIsBuyModalOpen(false)}
                                    className="fixed inset-0 bg-slate-900/50"
                                />
                                <motion.div
                                    initial={{ opacity: 0, transform: reduceMotion ? 'none' : 'scale(0.95) translateY(12px)' }}
                                    animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
                                    exit={{ opacity: 0, transform: reduceMotion ? 'none' : 'scale(0.95) translateY(8px)' }}
                                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                                    className="relative w-full max-w-md bg-white rounded-xl shadow-2xl overflow-hidden border border-slate-100 p-6 flex flex-col z-[10000]"
                                >
                                    <header className="flex items-center justify-between mb-5">
                                        <div>
                                            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Buy Student Slots</h2>
                                            <p className="text-xs text-slate-500 font-medium mt-0.5">Extend your active student quota</p>
                                        </div>
                                        <button
                                            onClick={() => setIsBuyModalOpen(false)}
                                            disabled={purchasing}
                                            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 transition-colors disabled:opacity-50"
                                        >
                                            <X size={16} />
                                        </button>
                                    </header>

                                    <div className="space-y-4">
                                        <div className="p-3.5 bg-blue-50/60 rounded-lg border border-blue-100/60 flex items-start gap-2.5">
                                            <Sparkles className="text-blue-600 mt-0.5 shrink-0" size={15} />
                                            <p className="text-xs text-blue-900/90 font-medium leading-relaxed">
                                                Each slot instantly increases your student registration limit by <strong>10 capacity seats</strong> permanently.
                                            </p>
                                        </div>

                                        <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 space-y-3">
                                            <div className="flex justify-between items-center">
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Select Quantity</span>
                                                <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded uppercase tracking-wider border border-blue-100">
                                                    +{buySlots * 10} seats
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-slate-800">Extra Quota Slots</span>
                                                <div className="flex items-center gap-3 bg-white border border-slate-200 p-1 rounded-lg">
                                                    <button
                                                        type="button"
                                                        disabled={buySlots <= 1 || purchasing}
                                                        onClick={() => setBuySlots(prev => prev - 1)}
                                                        className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent transition-all"
                                                    >
                                                        <Minus size={13} />
                                                    </button>
                                                    <span className="text-sm font-bold text-slate-800 w-5 text-center select-none">{buySlots}</span>
                                                    <button
                                                        type="button"
                                                        disabled={purchasing}
                                                        onClick={() => setBuySlots(prev => prev + 1)}
                                                        className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-30 transition-all"
                                                    >
                                                        <Plus size={13} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="bg-slate-50 rounded-lg border border-slate-100 p-4 space-y-2.5">
                                            <div className="flex justify-between text-xs text-slate-500">
                                                <span>Capacity Added:</span>
                                                <span className="text-slate-800 font-bold">{buySlots * 10} Students</span>
                                            </div>
                                            <div className="flex justify-between text-xs text-slate-500">
                                                <span>Rate per Slot:</span>
                                                <span className="text-slate-800 font-bold">₹590 INR</span>
                                            </div>
                                            <div className="flex justify-between text-xs text-slate-500">
                                                <span>GST (18%):</span>
                                                <span className="text-slate-800 font-bold">₹{(buySlots * 106.2).toFixed(2)} INR</span>
                                            </div>
                                            <div className="h-px bg-slate-200 my-1" />
                                            <div className="flex justify-between items-center">
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Price</span>
                                                <span className="text-base font-bold text-slate-900 bg-white border border-slate-200 px-2.5 py-1 rounded">
                                                    ₹{(buySlots * 696.2).toFixed(2)} INR
                                                </span>
                                            </div>
                                        </div>

                                        <button
                                            onClick={handleBuySlots}
                                            disabled={purchasing}
                                            className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-2 mt-2 disabled:opacity-50 cursor-pointer"
                                        >
                                            {purchasing ? (
                                                <>
                                                    <Loader2 size={15} className="animate-spin" />
                                                    Processing Payment...
                                                </>
                                            ) : (
                                                <>
                                                    <CreditCard size={15} />
                                                    Pay Now
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </motion.div>
                            </div>
                        )}
                    </AnimatePresence>,
                    document.body
                )}

                {/* Consolidated Joined Pastel KPI Strip */}
                <div className={cn(
                    "grid shrink-0 rounded-xl border border-slate-200/80 overflow-hidden bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70",
                    hasAcademicStructure ? "grid-cols-2 xl:grid-cols-4" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
                )}>
                    {stats.map((stat, index) => (
                        <StatCard key={stat.title} {...stat} loading={loading} style={{ '--index': index }} />
                    ))}
                </div>

                {/* Compact Demographics + Subscription Chip Strip */}
                {(dashboardData?.counts || (hasAcademicStructure && dashboardData?.subscription)) && (
                    <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-2.5 shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        {dashboardData?.counts && (
                            <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-4 min-w-0">
                                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 shrink-0">
                                    <Users size={14} className="text-slate-500" />
                                    Demographics
                                </span>
                                <div className="flex items-center gap-3 text-[11px] font-bold shrink-0">
                                    <span className="text-blue-600 flex items-center gap-1">
                                        <User size={11} /> Boys ({(dashboardData.counts.maleStudents || 0).toLocaleString()})
                                    </span>
                                    <span className="text-pink-600 flex items-center gap-1">
                                        <User size={11} /> Girls ({(dashboardData.counts.femaleStudents || 0).toLocaleString()})
                                    </span>
                                </div>
                                <div className="flex-1 min-w-[120px] h-2 bg-slate-100 rounded-full overflow-hidden flex">
                                    {loading ? (
                                        <div className="w-full h-full bg-slate-200 animate-pulse" />
                                    ) : (
                                        <>
                                            <div 
                                                className="h-full bg-blue-500 transition-[width] duration-700 ease-out" 
                                                style={{ width: `${dashboardData.counts.totalStudents > 0 ? (dashboardData.counts.maleStudents / dashboardData.counts.totalStudents) * 100 : 50}%` }}
                                            />
                                            <div 
                                                className="h-full bg-pink-500 transition-[width] duration-700 ease-out" 
                                                style={{ width: `${dashboardData.counts.totalStudents > 0 ? (dashboardData.counts.femaleStudents / dashboardData.counts.totalStudents) * 100 : 50}%` }}
                                            />
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {hasAcademicStructure && dashboardData?.subscription && (
                            <div className="flex items-center gap-2.5 shrink-0 lg:border-l lg:border-slate-200 lg:pl-4">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-700">
                                    <CalendarIcon size={12} className="text-indigo-600" />
                                    <span className="uppercase">{dashboardData.subscription.plan}</span>
                                    <span className="text-slate-300">·</span>
                                    <span>{dashboardData.subscription.remainingDays > 0 ? `${dashboardData.subscription.remainingDays}d left` : "Lifetime"}</span>
                                    <span className="text-slate-300">·</span>
                                    <span>{dashboardData.subscription.availableStudents} slots left</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setBuySlots(1);
                                        setIsBuyModalOpen(true);
                                    }}
                                    className="text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 active:scale-[0.97] px-2.5 py-1 rounded-lg transition-[colors,transform] duration-150 cursor-pointer"
                                >
                                    Buy Slots
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* Main Dashboard Layout: Analytics (8-cols or full 12-cols) + Live Audit Trail & Shortcuts (4-cols) */}
                <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                    {/* Left Analytics & Operations Area */}
                    <div className={cn("flex flex-col gap-3.5 min-h-0", isAdmin ? "xl:col-span-8" : "xl:col-span-12")}>
                        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                            {/* Admissions List */}
                            <RecentAdmissions
                                items={(dashboardData?.recentAdmissions || []).map(s => ({
                                    id: s._id,
                                    name: `${s.profile?.firstName || ''} ${s.profile?.lastName || ''}`.trim() || s.email || 'Student',
                                    studentId: s.enrollmentNumber || '—',
                                    program: s.program || '',
                                    admittedAt: s.admissionDate || s.createdAt,
                                    photoUrl: s.profile?.avatar || null,
                                    status: s.status ? s.status.charAt(0).toUpperCase() + s.status.slice(1).toLowerCase() : 'Active',
                                    feePending: Boolean(s.feePending)
                                }))}
                                total={dashboardData?.counts?.totalStudents ?? dashboardData?.counts?.activeStudents}
                            />

                            {/* Enrollment by Program / Course */}
                            <ProgramEnrollment
                                noun={isSchool ? "classes" : isCollege ? "programs" : "courses"}
                                items={(dashboardData?.topCourses || []).map((c) => ({
                                    id: c._id,
                                    name: c.name,
                                    count: c.totalStudents || 0,
                                    capacity: c.totalCapacity || 0,
                                    detail: c.detail || ""
                                }))}
                            />
                        </div>

                        {/* Student Lifecycle Overview (Vocational) / Today's Attendance (School & College) */}
                        {isVocational ? (
                            <section className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
                                <h2 className="text-[15px] font-semibold text-slate-900">Student lifecycle</h2>
                                <div className="mt-3 grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
                                    <div className="py-1 md:pr-4">
                                        <div className="text-lg font-semibold tabular-nums text-slate-900">
                                            {dashboardData?.counts?.activeRate?.toFixed(1) || 0}%
                                        </div>
                                        <p className="text-xs text-slate-500">Active engagement</p>
                                    </div>
                                    <div className="py-1 md:px-4">
                                        <div className="text-lg font-semibold tabular-nums text-slate-900">
                                            {dashboardData?.counts?.completionRate?.toFixed(1) || 0}%
                                        </div>
                                        <p className="text-xs text-slate-500">Completion success</p>
                                    </div>
                                    <div className="py-1 md:px-4">
                                        <div className="text-lg font-semibold tabular-nums text-rose-600">
                                            {dashboardData?.counts?.droppedRate?.toFixed(1) || 0}%
                                        </div>
                                        <p className="text-xs text-slate-500">Discontinuation</p>
                                    </div>
                                    <div className="py-1 md:pl-4">
                                        <div className="text-lg font-semibold tabular-nums text-slate-900">
                                            {dashboardData?.counts?.totalStudents || 0}
                                        </div>
                                        <p className="text-xs text-slate-500">Total managed</p>
                                    </div>
                                </div>
                            </section>
                        ) : hasAcademicStructure ? (
                            <section className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
                                <div className="flex items-baseline justify-between gap-3">
                                    <h2 className="text-[15px] font-semibold text-slate-900">Today&apos;s attendance</h2>
                                    <Link href="/admin/attendance" className="text-xs font-medium text-blue-600 hover:underline">
                                        View attendance
                                    </Link>
                                </div>
                                <div className="mt-3 grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
                                    <div className="py-1 md:pr-4">
                                        <div className="text-lg font-semibold tabular-nums text-slate-900">
                                            {(dashboardData?.attendanceToday?.present || 0).toLocaleString()}
                                        </div>
                                        <p className="text-xs text-slate-500">Present</p>
                                    </div>
                                    <div className="py-1 md:px-4">
                                        <div className={cn("text-lg font-semibold tabular-nums", (dashboardData?.attendanceToday?.absent || 0) > 0 ? "text-rose-600" : "text-slate-900")}>
                                            {(dashboardData?.attendanceToday?.absent || 0).toLocaleString()}
                                        </div>
                                        <p className="text-xs text-slate-500">Absent</p>
                                    </div>
                                    <div className="py-1 md:px-4">
                                        <div className="text-lg font-semibold tabular-nums text-slate-900">
                                            {(dashboardData?.attendanceToday?.late || 0).toLocaleString()}
                                        </div>
                                        <p className="text-xs text-slate-500">Late</p>
                                    </div>
                                    <div className="py-1 md:pl-4">
                                        <div className="text-lg font-semibold tabular-nums text-slate-900">
                                            {(dashboardData?.attendanceToday?.batchesMarked || 0).toLocaleString()}
                                        </div>
                                        <p className="text-xs text-slate-500">Batches marked</p>
                                    </div>
                                </div>
                            </section>
                        ) : null}
                    </div>

                    {/* Right 4-Columns: Recent Activity & Pinned Quick Actions (Admin only) */}
                    {isAdmin && (
                        <div className="xl:col-span-4 min-h-0 h-full">
                            <RecentActivity events={activityEvents} />
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}

