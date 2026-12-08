"use client";

import { useState } from "react";
import Link from "next/link";

/**
 * Enrollment by program (replaces "Top Performing Programs / Courses").
 *
 * items: [{
 *   id,
 *   name,        // "Bachelor of Computer Applications (BCA)"
 *   count,       // students enrolled
 *   capacity,    // optional: total seats. If present, bars show seat occupancy
 *   detail,      // optional string, e.g. "Year 1: 280 · Year 2: 230 · Year 3: 145"
 * }]
 *
 * noun: "programs" or "courses" (the term differs per institute)
 *
 * The parent cell must have min-h-0. Only the list scrolls.
 */

const stripCode = (name = "") => name.replace(/\s*\([^)]*\)\s*$/, "");
const fmt = (n) => Number(n).toLocaleString("en-IN");

export default function ProgramEnrollment({
  items = [],
  noun = "programs",
  href = "/admin/courses",
}) {
  const [order, setOrder] = useState("top");

  const total = items.reduce((sum, i) => sum + i.count, 0);
  const sorted = [...items].sort((a, b) =>
    order === "top" ? b.count - a.count : a.count - b.count
  );
  const max = Math.max(...items.map((i) => i.count), 1);
  // Top/Least only earns its place when there are enough rows to make it useful
  const showToggle = items.length > 6;
  const singularNoun = noun === "classes" ? "class" : noun.replace(/s$/, "");

  return (
    <section className="flex h-full min-h-0 flex-col rounded-2xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
        <h2 className="text-[15px] font-semibold text-slate-900">
          Enrollment by {singularNoun}
          <span className="ml-2 text-xs font-normal tabular-nums text-slate-400">
            {fmt(total)} students
          </span>
        </h2>

        {showToggle ? (
          <div role="group" aria-label="Sort order" className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {[
              ["top", "Most"],
              ["least", "Fewest"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={order === key}
                onClick={() => setOrder(key)}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  order === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <Link href={href} className="text-xs font-medium text-blue-600 hover:underline">
            Manage {noun}
          </Link>
        )}
      </header>

      {items.length === 0 ? (
        <div className="grid flex-1 place-items-center border-t border-slate-100 px-6 text-center">
          <div>
            <p className="text-sm text-slate-500">No {noun} have students yet.</p>
            <Link href={href} className="mt-1 inline-block text-sm font-medium text-blue-600 hover:underline">
              Set up {noun}
            </Link>
          </div>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
          {sorted.map((p) => {
            const hasCapacity = p.capacity > 0;
            const fill = hasCapacity ? p.count / p.capacity : p.count / max;
            const share = total ? Math.round((p.count / total) * 100) : 0;
            const nearlyFull = hasCapacity && fill >= 0.9;

            return (
              <li key={p.id} className="px-5 py-3.5">
                <div className="flex items-baseline justify-between gap-4">
                  <p
                    className="min-w-0 truncate text-sm font-medium text-slate-900"
                    title={p.name}
                  >
                    {stripCode(p.name)}
                  </p>
                  <p className="shrink-0 text-sm tabular-nums text-slate-900">
                    <span className="font-semibold">{fmt(p.count)}</span>
                    {hasCapacity ? (
                      <span className="text-slate-400"> / {fmt(p.capacity)} seats</span>
                    ) : (
                      <span className="ml-1.5 text-xs text-slate-400">{share}%</span>
                    )}
                  </p>
                </div>

                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"
                  role="img"
                  aria-label={`${stripCode(p.name)}: ${fmt(p.count)} students`}
                >
                  <div
                    className={`h-full rounded-full ${nearlyFull ? "bg-amber-500" : "bg-blue-600"}`}
                    style={{ width: `${Math.min(fill, 1) * 100}%` }}
                  />
                </div>

                {(p.detail || nearlyFull) && (
                  <p className="mt-1.5 flex justify-between gap-3 text-xs text-slate-500">
                    <span className="truncate">{p.detail}</span>
                    {nearlyFull && (
                      <span className="shrink-0 font-medium text-amber-700">
                        {fill >= 1 ? "Full" : `${Math.round(fill * 100)}% full`}
                      </span>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
