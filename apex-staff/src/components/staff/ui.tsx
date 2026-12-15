import Link from "next/link";
import type { ReactNode } from "react";
import { RANGES, type Range } from "@/lib/staff/dates";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-zinc-600">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-600">
      {children}
    </h2>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const color = {
    default: "text-zinc-900",
    good: "text-emerald-600",
    warn: "text-amber-600",
    bad: "text-rose-600",
  }[tone];
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wider text-zinc-600">{label}</p>
      <p className={`mt-2 text-3xl font-semibold tabular-nums ${color}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-zinc-600">{hint}</p> : null}
    </div>
  );
}

export function Notice({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <div
      className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
        error
          ? "border-rose-300 bg-rose-50 text-rose-800"
          : "border-emerald-300 bg-emerald-50 text-emerald-800"
      }`}
    >
      {error ?? ok}
    </div>
  );
}

export function RangeTabs({ base, range, back = 0 }: { base: string; range: Range; back?: number }) {
  const href = (r: Range, b: number) => `${base}?range=${r}${b > 0 ? `&back=${b}` : ""}`;
  const arrow = "rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition hover:text-zinc-900";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-full border border-zinc-200 bg-white p-1">
        {RANGES.map((r) => (
          <Link
            key={r.value}
            href={href(r.value, 0)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              r.value === range
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            {r.label}
          </Link>
        ))}
      </div>
      <Link href={href(range, back + 1)} className={arrow} aria-label="Earlier">
        ← Earlier
      </Link>
      {back > 0 ? (
        <Link href={href(range, back - 1)} className={arrow} aria-label="Later">
          Later →
        </Link>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "good" | "warn" | "bad" | "info";
}) {
  const c = {
    default: "bg-zinc-100 text-zinc-700",
    good: "bg-emerald-100 text-emerald-700",
    warn: "bg-amber-100 text-amber-700",
    bad: "bg-rose-100 text-rose-700",
    info: "bg-sky-100 text-sky-700",
  }[tone];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${c}`}>
      {children}
    </span>
  );
}

export const inputCls =
  "block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/30";
export const labelCls = "mb-1 block text-xs font-medium text-zinc-600";
export const btnPrimary =
  "rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60";
export const btnGhost =
  "rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-100";

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

/** Long lists show 20 at a time. `?show=40` in the address asks for more. */
export const PAGE_STEP = 20;
export const pageOf = (value: string | undefined, step = PAGE_STEP) => Math.max(step, Math.min(1000, Math.floor(Number(value)) || step));

/** "Load more" under a long list: a plain link, so the page only ever sends what is on show. */
export function LoadMore({ href, shown, total, step = PAGE_STEP }: { href: (show: number) => string; shown: number; total: number; step?: number }) {
  if (total <= shown) return null;
  return (
    <p className="mt-3 text-sm">
      <Link href={href(shown + step)} scroll={false} className="font-medium text-emerald-700 hover:text-emerald-800">
        Load {Math.min(step, total - shown)} more
      </Link>
      <span className="text-zinc-600"> · showing {shown} of {total}</span>
    </p>
  );
}
