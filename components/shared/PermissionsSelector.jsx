"use client";

import { useState } from "react";
import { Shield, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { PERMISSION_CATEGORIES, ALL_PERMISSIONS, hasUserPermission } from "@/lib/permissions";

/**
 * Normalizes legacy and granular permission keys into current granular permission IDs
 * while preserving any unrecognized custom keys.
 */
export function normalizePermissions(rawPermissions) {
    const rawPerms = Array.isArray(rawPermissions) ? rawPermissions : [];
    const granularPerms = ALL_PERMISSIONS
        .filter((p) => hasUserPermission(rawPerms, p.id))
        .map((p) => p.id);
    const unknownPerms = rawPerms.filter(
        (rp) => !ALL_PERMISSIONS.some((ap) => ap.id === rp || ap.legacyKeys?.includes(rp))
    );
    return Array.from(new Set([...granularPerms, ...unknownPerms]));
}

/**
 * Shared searchable, categorized permissions grid backed by lib/permissions.js.
 */
export default function PermissionsSelector({ value = [], onChange }) {
    const [permissionSearch, setPermissionSearch] = useState("");
    const currentPerms = Array.isArray(value) ? value : [];
    const q = permissionSearch.trim().toLowerCase();

    const filteredCategories = PERMISSION_CATEGORIES.map((category) => {
        const matchesCategory =
            category.label.toLowerCase().includes(q) ||
            category.description.toLowerCase().includes(q);

        const matchingPermissions = category.permissions.filter((p) => {
            if (matchesCategory) return true;
            return (
                p.label.toLowerCase().includes(q) ||
                p.description.toLowerCase().includes(q) ||
                p.id.toLowerCase().includes(q)
            );
        });

        return {
            ...category,
            permissions: matchingPermissions,
        };
    }).filter((cat) => cat.permissions.length > 0);

    const totalPermCount = ALL_PERMISSIONS.length;
    const selectedCount = ALL_PERMISSIONS.filter((p) => currentPerms.includes(p.id)).length;

    const handleTogglePermission = (permissionId) => {
        const updated = currentPerms.includes(permissionId)
            ? currentPerms.filter((p) => p !== permissionId)
            : [...currentPerms, permissionId];
        onChange?.(updated);
    };

    const handleToggleCategory = (categoryObj) => {
        const categoryPermIds = categoryObj.permissions.map((p) => p.id);
        const allSelected = categoryPermIds.every((id) => currentPerms.includes(id));
        const updated = allSelected
            ? currentPerms.filter((id) => !categoryPermIds.includes(id))
            : Array.from(new Set([...currentPerms, ...categoryPermIds]));
        onChange?.(updated);
    };

    const handleSelectAll = (selectAll = true) => {
        onChange?.(selectAll ? ALL_PERMISSIONS.map((p) => p.id) : []);
    };

    return (
        <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3.5">
            {/* Header with Title and Global Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                            Accessible Modules & Permissions
                        </h4>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                            {selectedCount} of {totalPermCount} selected
                        </span>
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                        Select which modules and operations this staff member can access.
                    </p>
                </div>
                <div className="flex items-center gap-2 text-xs shrink-0">
                    <button
                        type="button"
                        onClick={() => handleSelectAll(true)}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors"
                    >
                        Select All
                    </button>
                    <button
                        type="button"
                        onClick={() => handleSelectAll(false)}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    >
                        Clear All
                    </button>
                </div>
            </div>

            {/* Real-time Search Filter */}
            <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                    type="text"
                    value={permissionSearch}
                    onChange={(e) => setPermissionSearch(e.target.value)}
                    placeholder="Search modules or permissions (e.g. 'visitor', 'fees', 'exam', 'attendance')..."
                    className="w-full text-xs pl-8 pr-8 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                {permissionSearch && (
                    <button
                        type="button"
                        onClick={() => setPermissionSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xs font-bold"
                    >
                        ✕
                    </button>
                )}
            </div>

            {/* Categorized Permissions Grid Container */}
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                {filteredCategories.length === 0 ? (
                    <div className="text-center py-8 text-xs text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800/40 rounded-lg border border-dashed border-gray-200 dark:border-gray-700">
                        No permissions match &ldquo;{permissionSearch}&rdquo;.
                    </div>
                ) : (
                    filteredCategories.map((category) => {
                        const allCatIds = category.permissions.map((p) => p.id);
                        const catSelectedCount = allCatIds.filter((id) => currentPerms.includes(id)).length;
                        const isAllCatSelected = allCatIds.length > 0 && catSelectedCount === allCatIds.length;

                        return (
                            <div
                                key={category.id}
                                className="bg-white dark:bg-gray-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-2xs space-y-2.5"
                            >
                                {/* Category Header */}
                                <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100 dark:border-gray-700/50">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <h5 className="text-xs font-bold text-gray-900 dark:text-white truncate">
                                                {category.label}
                                            </h5>
                                            <span
                                                className={cn(
                                                    "text-[10px] font-semibold px-2 py-0.5 rounded-full border",
                                                    catSelectedCount > 0
                                                        ? "bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300 border-teal-200 dark:border-teal-800"
                                                        : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-700"
                                                )}
                                            >
                                                {catSelectedCount} / {category.permissions.length}
                                            </span>
                                        </div>
                                        <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
                                            {category.description}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleToggleCategory(category)}
                                        className={cn(
                                            "text-[11px] font-semibold px-2.5 py-1 rounded-md transition-colors shrink-0 border",
                                            isAllCatSelected
                                                ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 hover:bg-rose-100"
                                                : "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800 hover:bg-teal-100"
                                        )}
                                    >
                                        {isAllCatSelected ? "Deselect Category" : "Select Category"}
                                    </button>
                                </div>

                                {/* Permissions Grid */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {category.permissions.map((perm) => {
                                        const isChecked = currentPerms.includes(perm.id);
                                        return (
                                            <label
                                                key={perm.id}
                                                className={cn(
                                                    "flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-all text-xs select-none",
                                                    isChecked
                                                        ? "bg-teal-50/80 dark:bg-teal-950/40 border-teal-300 dark:border-teal-700 text-teal-950 dark:text-teal-100 shadow-2xs"
                                                        : "bg-gray-50/60 dark:bg-gray-900/40 border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-700"
                                                )}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => handleTogglePermission(perm.id)}
                                                    className="mt-0.5 rounded border-gray-300 dark:border-gray-600 text-teal-600 focus:ring-teal-500 shrink-0 h-4 w-4"
                                                />
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-gray-900 dark:text-white leading-tight">
                                                        {perm.label}
                                                    </div>
                                                    <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                                                        {perm.description}
                                                    </div>
                                                </div>
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}
