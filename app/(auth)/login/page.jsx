"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { LogIn, Loader2, Eye, EyeOff, HelpCircle, X, Mail, Check } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuthBranding } from "@/components/auth/AuthBrandingContext";

function LoginForm() {
    const searchParams = useSearchParams();
    const instituteCode = searchParams.get("code");
    const declinedParam = searchParams.get("declined");
    const acceptedParam = searchParams.get("accepted");
    const { institute, setInstitute } = useAuthBranding();
    
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [agreedToTerms, setAgreedToTerms] = useState(false);
    const [error, setError] = useState("");
    const [showForgotModal, setShowForgotModal] = useState(false);
    const router = useRouter();

    // Hydrate & synchronize terms agreement from device localStorage and query params
    useEffect(() => {
        const syncAgreement = () => {
            try {
                if (declinedParam === "true") {
                    localStorage.removeItem("quantech_terms_agreed");
                    setAgreedToTerms(false);
                    setError("Terms acceptance was declined. Please agree to continue.");
                    return;
                }
                if (acceptedParam === "true") {
                    localStorage.setItem("quantech_terms_agreed", "true");
                    setAgreedToTerms(true);
                    setError("");
                    return;
                }
                const saved = localStorage.getItem("quantech_terms_agreed");
                setAgreedToTerms(saved === "true");
            } catch (e) {
                console.error("Failed to read agreement:", e);
            }
        };

        syncAgreement();
        window.addEventListener("storage", syncAgreement);
        window.addEventListener("focus", syncAgreement);
        return () => {
            window.removeEventListener("storage", syncAgreement);
            window.removeEventListener("focus", syncAgreement);
        };
    }, [declinedParam, acceptedParam]);

    const toggleAgreement = () => {
        const nextVal = !agreedToTerms;
        setAgreedToTerms(nextVal);
        if (nextVal) {
            setError("");
        }
        try {
            if (nextVal) {
                localStorage.setItem("quantech_terms_agreed", "true");
            } else {
                localStorage.removeItem("quantech_terms_agreed");
            }
        } catch (e) {
            console.error("Failed to save agreement:", e);
        }
    };

    // 1. If URL has ?code=..., lookup that institute immediately
    useEffect(() => {
        if (!instituteCode) return;
        let isMounted = true;
        async function fetchByCode() {
            try {
                const res = await fetch(`/api/v1/auth/lookup-institute?code=${encodeURIComponent(instituteCode)}`);
                const data = await res.json();
                if (isMounted && data.success && data.institute) {
                    setInstitute(data.institute);
                }
            } catch (err) {
                console.error("Code lookup error:", err);
            }
        }
        fetchByCode();
        return () => { isMounted = false; };
    }, [instituteCode, setInstitute]);

    // 2. Debounced email lookup as user types
    useEffect(() => {
        const trimmed = email.trim().toLowerCase();
        if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) return;

        let isMounted = true;
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/v1/auth/lookup-institute?email=${encodeURIComponent(trimmed)}`);
                const data = await res.json();
                if (isMounted && data.success) {
                    if (data.institute) {
                        setInstitute(data.institute);
                    }
                }
            } catch (err) {
                console.error("Email lookup error:", err);
            }
        }, 400);

        return () => {
            isMounted = false;
            clearTimeout(timer);
        };
    }, [email, setInstitute]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!agreedToTerms) {
            setError("Please agree to the Terms & Conditions and Privacy Policy to continue.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const res = await signIn("credentials", {
                email,
                password,
                instituteCode: instituteCode || institute?.code || "",
                redirect: false,
            });

            if (!res) {
                setError("No response from authentication server");
                setLoading(false);
                return;
            }

            if (res.ok) {
                router.push("/dashboard");
                return;
            }

            if (res.error) {
                const displayError = (res.error === "undefined" || !res.error || res.error === "CredentialsSignin")
                    ? "Invalid email or password"
                    : res.error;

                setError(displayError);
                setLoading(false);
                return;
            }

            router.push("/dashboard");
        } catch (err) {
            console.error("Login Client Error:", err);
            setError("An unexpected error occurred");
            setLoading(false);
        }
    };

    return (
        <div className="w-full">
            <motion.div 
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-7"
            >
                {/* Welcome Narrative */}
                <div className="space-y-1.5 text-center lg:text-left">
                    <h1 className="text-3xl md:text-[32px] font-black text-slate-900 tracking-[-0.03em] leading-tight">
                        {institute?.name ? `Welcome to ${institute.name}` : "Welcome Back"}
                    </h1>
                    <p className="text-slate-500 font-normal text-sm md:text-base tracking-[-0.01em]">
                        {institute ? "Enter your credentials to access your institute portal." : "Please enter your details to continue to your workspace."}
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="space-y-4">
                        {/* Email Field */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                                {institute?.parentMobileLoginEnabled ? "Mobile Number + Child Letter" : "Email Address"}
                            </label>
                            <input
                                type={institute?.parentMobileLoginEnabled ? "text" : "email"}
                                inputMode={institute?.parentMobileLoginEnabled ? "text" : "email"}
                                autoCapitalize="characters"
                                placeholder={institute?.parentMobileLoginEnabled ? "9876543210A" : "name@institute.com"}
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                disabled={loading}
                                className="w-full bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200/90 focus:border-blue-500 rounded-xl px-4 py-3.5 text-sm font-medium text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 transition-all placeholder:text-slate-400 shadow-sm"
                            />
                        </div>

                        {/* Password Field with Morphing Eye Toggle */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                                    Password
                                </label>
                                <button 
                                    type="button" 
                                    onClick={() => setShowForgotModal(true)}
                                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors"
                                >
                                    Forgot Password?
                                </button>
                            </div>
                            <div className="relative">
                                <input
                                    type={showPassword ? "text" : "password"}
                                    placeholder="••••••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                    disabled={loading}
                                    className="w-full bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200/90 focus:border-blue-500 rounded-xl px-4 py-3.5 pr-11 text-sm font-medium text-slate-900 outline-none focus:ring-4 focus:ring-blue-500/10 transition-all placeholder:text-slate-400 shadow-sm"
                                />
                                
                                {/* Micro-animated Eye Toggle */}
                                <motion.button
                                    type="button"
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.88 }}
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 active:text-blue-600 rounded-lg hover:bg-slate-100/80 transition-colors cursor-pointer"
                                    tabIndex={-1}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    <AnimatePresence mode="wait" initial={false}>
                                        <motion.span
                                            key={showPassword ? "eye-off" : "eye-on"}
                                            initial={{ opacity: 0, scale: 0.5, rotate: showPassword ? 35 : -35 }}
                                            animate={{ opacity: 1, scale: 1, rotate: 0 }}
                                            exit={{ opacity: 0, scale: 0.5, rotate: showPassword ? -35 : 35 }}
                                            transition={{ type: "spring", stiffness: 500, damping: 22 }}
                                            className="flex items-center justify-center"
                                        >
                                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </motion.span>
                                    </AnimatePresence>
                                </motion.button>
                            </div>
                        </div>
                    </div>

                    {/* Terms & Conditions Agreement Checkbox */}
                    <div className="flex items-start gap-2.5 pt-0.5 select-none">
                        <button
                            type="button"
                            role="checkbox"
                            aria-checked={agreedToTerms}
                            onClick={toggleAgreement}
                            className={`mt-0.5 h-4 w-4 rounded-[5px] border flex items-center justify-center transition-all duration-150 cursor-pointer shrink-0 ${
                                agreedToTerms
                                    ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                                    : "bg-white border-slate-300 hover:border-slate-400"
                            }`}
                        >
                            <AnimatePresence>
                                {agreedToTerms && (
                                    <motion.span
                                        initial={{ scale: 0.5, opacity: 0 }}
                                        animate={{ scale: 1, opacity: 1 }}
                                        exit={{ scale: 0.5, opacity: 0 }}
                                        transition={{ type: "spring", stiffness: 500, damping: 25 }}
                                    >
                                        <Check size={11} strokeWidth={3} />
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </button>
                        <label
                            onClick={toggleAgreement}
                            className="text-[12px] leading-relaxed text-slate-500 cursor-pointer"
                        >
                            I agree to the{" "}
                            <Link
                                href="/terms"
                                onClick={(e) => e.stopPropagation()}
                                className="font-semibold text-slate-800 hover:text-blue-600 hover:underline"
                            >
                                Terms &amp; Conditions
                            </Link>
                            {" "}and{" "}
                            <Link
                                href="/privacy"
                                onClick={(e) => e.stopPropagation()}
                                className="font-semibold text-slate-800 hover:text-blue-600 hover:underline"
                            >
                                Privacy Policy
                            </Link>
                        </label>
                    </div>

                    <AnimatePresence mode="wait">
                        {error && (
                            <motion.div
                                initial={{ opacity: 0, y: -6, height: 0 }}
                                animate={{ opacity: 1, y: 0, height: "auto" }}
                                exit={{ opacity: 0, y: -6, height: 0 }}
                                transition={{ duration: 0.2 }}
                                className="text-xs text-rose-700 bg-rose-50/80 border border-rose-200/70 p-3.5 rounded-xl font-medium text-center shadow-sm"
                            >
                                {error}
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <div className="space-y-3 pt-1">
                        <motion.button
                            type="submit"
                            whileTap={agreedToTerms && !loading ? { scale: 0.985 } : {}}
                            whileHover={agreedToTerms && !loading ? { translateY: -1 } : {}}
                            disabled={loading || !agreedToTerms}
                            className={`w-full flex items-center justify-center gap-2 font-bold text-sm md:text-base py-3.5 rounded-xl shadow-md transition-all duration-150 ${
                                agreedToTerms && !loading
                                    ? "bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:from-blue-700 active:to-indigo-700 text-white shadow-blue-500/20 hover:shadow-lg hover:shadow-blue-500/25 cursor-pointer"
                                    : "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                            }`}
                        >
                            {loading ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                                <>
                                    <span>Sign In</span>
                                    <LogIn size={18} />
                                </>
                            )}
                        </motion.button>
                    </div>
                </form>
            </motion.div>

            {/* Forgot Password Modal */}
            <AnimatePresence>
                {showForgotModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            transition={{ type: "spring", stiffness: 300, damping: 25 }}
                            className="relative w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-slate-100"
                        >
                            <button
                                type="button"
                                onClick={() => setShowForgotModal(false)}
                                className="absolute right-4 top-4 p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
                            >
                                <X size={18} />
                            </button>

                            <div className="flex items-center gap-3 mb-4">
                                <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100/60">
                                    <HelpCircle size={22} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-slate-900 text-base">Reset Password</h3>
                                    <p className="text-xs text-slate-500">Account Recovery Assistance</p>
                                </div>
                            </div>

                            <p className="text-xs text-slate-600 leading-relaxed mb-5">
                                For security reasons, please contact your institution administrator or IT department to reset your account password.
                            </p>

                            <div className="space-y-2">
                                <a
                                    href="mailto:admin@quantechinfosystemllp.com?subject=Password%20Reset%20Request"
                                    className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs py-2.5 rounded-xl transition-colors"
                                >
                                    <Mail size={14} />
                                    <span>Contact Platform Support</span>
                                </a>
                                <button
                                    type="button"
                                    onClick={() => setShowForgotModal(false)}
                                    className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-700 transition-colors text-center"
                                >
                                    Close
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center min-h-[400px]"><Loader2 className="animate-spin text-premium-blue" size={32} /></div>}>
            <LoginForm />
        </Suspense>
    );
}

