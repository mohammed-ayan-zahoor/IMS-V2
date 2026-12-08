"use client";

import { Search } from "lucide-react";

export default function StudentSearch() {
    const handleOpen = () => {
        window.dispatchEvent(new CustomEvent("open-spotlight"));
    };

    return (
        <button
            type="button"
            onClick={handleOpen}
            className="flex items-center justify-center xl:justify-between w-9 h-9 xl:w-full xl:h-auto xl:px-3.5 xl:py-1.5 bg-[#f3f4f6] hover:bg-[#e5e7eb] text-slate-500 rounded-full text-[13px] font-medium transition-colors cursor-pointer group"
            aria-label="Open Spotlight Search (⌘K)"
            title="Search anything... (⌘K)"
        >
            <div className="flex items-center gap-2">
                <Search size={16} className="text-slate-400 group-hover:text-slate-600 transition-colors shrink-0" />
                <span className="hidden xl:inline text-slate-400 group-hover:text-slate-600 transition-colors">Search anything...</span>
            </div>
            <kbd className="hidden xl:inline-flex items-center text-[10px] font-semibold text-slate-400 bg-white border border-slate-200 rounded px-1.5 py-0.5 shadow-2xs">
                ⌘K
            </kbd>
        </button>
    );
}
