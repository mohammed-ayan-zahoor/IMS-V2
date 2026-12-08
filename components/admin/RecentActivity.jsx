"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  CalendarCheck,
  CircleDot,
  CreditCard,
  GraduationCap,
  MessageSquare,
  Trash2,
  UserPlus,
} from "lucide-react";

/**
 * Recent activity panel with pinned quick actions.
 *
 * events: [{
 *   id,
 *   type,      // "Hr Payslip Delete" | "hr_payslip_delete" | "Fee Payment Received"
 *   title,     // optional: if the API already sends a readable title, it wins
 *   detail,    // optional but important: WHAT changed, e.g. "Rahul K · Nov 2026"
 *   actor,     // "Angela"
 *   count,     // how many times it repeated (already collapsed by the API)
 *   at,        // ISO timestamp of the latest occurrence
 * }]
 *
 * The parent cell needs min-h-0. Only the list scrolls; the actions stay pinned.
 */

// ---------- helpers ----------

const NOISE = /login|logout|search|student[._\s]?fetch/i; // hidden by default, one click to show

const PAST = {
  update: "updated",
  delete: "deleted",
  create: "created",
  generate: "generated",
  add: "added",
  edit: "edited",
};

function describe(type = "") {
  const words = type
    .replace(/[._-]+/g, " ")
    .trim()
    .toLowerCase()
    .split(/\s+/);
  if (words[0] === "hr" && words.length > 1) words.shift(); // "Hr Payslip Delete" -> "Payslip deleted"
  const last = words.length - 1;
  if (PAST[words[last]]) words[last] = PAST[words[last]];
  const s = words.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function iconFor(type = "") {
  const t = type.toLowerCase();
  if (/delete/.test(t)) return { Icon: Trash2, tone: "text-rose-500" };
  if (/fee|payment|income|expense/.test(t)) return { Icon: CreditCard, tone: "text-emerald-600" };
  if (/attendance/.test(t)) return { Icon: CalendarCheck, tone: "text-violet-600" };
  if (/payroll|payslip|staff|\bhr\b/.test(t)) return { Icon: Briefcase, tone: "text-amber-600" };
  if (/student|admission|enquiry/.test(t)) return { Icon: GraduationCap, tone: "text-blue-600" };
  return { Icon: CircleDot, tone: "text-slate-400" };
}

const dayKey = (d) => d.toDateString();

function dayLabel(d) {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (dayKey(d) === dayKey(today)) return "Today";
  if (dayKey(d) === dayKey(yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

const timeLabel = (d) =>
  d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).toLowerCase();

const DEFAULT_ACTIONS = [
  { label: "Add student", href: "/admin/students?add=true", Icon: UserPlus },
  { label: "Attendance", href: "/admin/attendance", Icon: CalendarCheck },
  { label: "Fee report", href: "/admin/fees", Icon: CreditCard },
  { label: "Message all", href: "/admin/chat", Icon: MessageSquare },
];

// ---------- component ----------

export default function RecentActivity({
  events = [],
  actions = DEFAULT_ACTIONS,
  href = "/admin/audit-logs",
}) {
  const [showNoise, setShowNoise] = useState(false);

  const { groups, hiddenCount } = useMemo(() => {
    const noisy = events.filter((e) => NOISE.test(e.type));
    const visible = showNoise ? events : events.filter((e) => !NOISE.test(e.type));
    const multiActor = new Set(events.map((e) => e.actor).filter(Boolean)).size > 1;

    const byDay = new Map();
    for (const e of visible) {
      const d = new Date(e.at);
      const key = dayKey(d);
      if (!byDay.has(key)) byDay.set(key, { label: dayLabel(d), rows: [] });
      byDay.get(key).rows.push({ ...e, d, multiActor });
    }
    return { groups: [...byDay.values()], hiddenCount: showNoise ? 0 : noisy.length };
  }, [events, showNoise]);

  return (
    <section className="flex h-full min-h-0 flex-col rounded-2xl border border-slate-200 bg-white">
      <header className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-4">
        <h2 className="text-[15px] font-semibold text-slate-900">Recent activity</h2>
        <Link href={href} className="text-xs font-medium text-blue-600 hover:underline">
          View all
        </Link>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-slate-100">
        {groups.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing to show yet.</p>
        ) : (
          groups.map((g) => (
            <div key={g.label}>
              <h3 className="sticky top-0 z-10 bg-white/95 px-5 pb-1 pt-3 text-xs font-medium text-slate-400 backdrop-blur">
                {g.label}
              </h3>
              <ul>
                {g.rows.map((e) => {
                  const { Icon, tone } = iconFor(e.type);
                  // Only name the person when more than one person is in the list
                  const sub = [e.detail, e.multiActor && e.actor ? `by ${e.actor}` : null]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={e.id} className="flex items-start gap-3 px-5 py-2">
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-900">
                          {e.title ?? describe(e.type)}
                          {e.count > 1 && (
                            <span className="ml-1.5 text-xs tabular-nums text-slate-400">
                              ×{e.count}
                            </span>
                          )}
                        </p>
                        {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
                      </div>
                      <time
                        dateTime={e.d.toISOString()}
                        className="shrink-0 pt-0.5 text-xs tabular-nums text-slate-400"
                      >
                        {timeLabel(e.d)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}

        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowNoise(true)}
            className="w-full px-5 py-3 text-left text-xs text-slate-500 hover:text-slate-800"
          >
            Show {hiddenCount} login and search {hiddenCount === 1 ? "event" : "events"}
          </button>
        )}
      </div>

      {/* Pinned quick actions: no label, neutral icons, one row height each */}
      <footer className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50/60 p-3">
        {actions.map(({ label, href: to, Icon }) => (
          <Link
            key={label}
            href={to}
            className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <Icon className="h-4 w-4 text-slate-500" aria-hidden />
            {label}
          </Link>
        ))}
      </footer>
    </section>
  );
}
