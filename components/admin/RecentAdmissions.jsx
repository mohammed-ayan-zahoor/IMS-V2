"use client";

import Link from "next/link";

const toTitleCase = (s = "") =>
  s.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

// "Bachelor of Computer Applications (BCA)" -> "BCA"
const shortProgram = (p = "") => p.match(/\(([^)]+)\)\s*$/)?.[1] ?? p;

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

function admittedLabel(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function Avatar({ name, photoUrl }) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        className="h-9 w-9 shrink-0 rounded-full object-cover bg-slate-100"
      />
    );
  }
  return (
    <span
      aria-hidden
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-500"
    >
      {initials(name)}
    </span>
  );
}

export default function RecentAdmissions({ items = [], total, href = "/admin/students" }) {
  return (
    <section className="flex h-full min-h-0 flex-col rounded-2xl border border-slate-200 bg-white">
      {/* Header: title + count on the left, single link on the right */}
      <header className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-4 shrink-0">
        <h2 className="text-[15px] font-semibold text-slate-900">
          Recent admissions
          {total != null && (
            <span className="ml-2 text-xs font-normal tabular-nums text-slate-400">
              {items.length} of {total.toLocaleString("en-IN")}
            </span>
          )}
        </h2>
        <Link href={href} className="text-xs font-medium text-blue-600 hover:underline shrink-0">
          View all students
        </Link>
      </header>

      {items.length === 0 ? (
        <div className="grid flex-1 place-items-center px-6 text-center">
          <div>
            <p className="text-sm text-slate-500">No admissions this semester yet.</p>
            <Link
              href={`${href}?add=true`}
              className="mt-1 inline-block text-sm font-medium text-blue-600 hover:underline"
            >
              Add a student
            </Link>
          </div>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
          {items.map((s) => (
            <li key={s.id}>
              <Link
                href={`${href}/${s.id}`}
                className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
              >
                <Avatar name={s.name} photoUrl={s.photoUrl} />

                {/* Name + ID */}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {toTitleCase(s.name)}
                  </p>
                  <p className="text-xs tabular-nums text-slate-400">{s.studentId}</p>
                </div>

                {/* Program: hidden on narrow panels */}
                {s.program && (
                  <p className="hidden shrink-0 text-xs font-medium text-slate-600 xl:block">
                    {shortProgram(s.program)}
                  </p>
                )}

                {/* When + exceptions only */}
                <div className="flex w-24 shrink-0 flex-col items-end gap-0.5 text-right">
                  <span className="text-xs text-slate-500">{admittedLabel(s.admittedAt)}</span>
                  {s.feePending && (
                    <span className="text-[11px] font-medium text-amber-700">Fee pending</span>
                  )}
                  {s.status && s.status.toUpperCase() !== "ACTIVE" && (
                    <span className="text-[11px] font-medium text-rose-700">
                      {toTitleCase(s.status)}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
