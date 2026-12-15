import { METRIC_LABEL, type TargetMetric, type TargetRow } from "@/lib/staff/types";
import { money, type Stats } from "@/lib/staff/metrics";

export function metricValue(s: Stats, m: TargetMetric): number {
  switch (m) {
    case "calls_booked":
      return s.booked;
    case "calls_taken":
      return s.taken;
    case "show_rate":
      return s.showRate ?? 0;
    case "close_rate":
      return s.closeRate ?? 0;
    case "closes":
      return s.closed;
    case "cash_collected":
      return s.cash;
  }
}

function fmt(m: TargetMetric, n: number) {
  if (m === "show_rate" || m === "close_rate") return `${Math.round(n)}%`;
  if (m === "cash_collected") return money(n);
  return String(Math.round(n));
}

export function TargetBars({
  targets,
  stats,
  title,
}: {
  targets: TargetRow[];
  stats: Stats;
  title: string;
}) {
  if (targets.length === 0) {
    return <p className="text-sm font-medium text-amber-300">No {title.toLowerCase()} targets set.</p>;
  }
  return (
    <div className="space-y-4">
      {targets.map((t) => {
        const value = metricValue(stats, t.metric);
        const ratio = t.target > 0 ? value / Number(t.target) : 0;
        const tone = ratio >= 1 ? "emerald" : ratio >= 0.6 ? "amber" : "rose";
        const bar = { emerald: "bg-emerald-400", amber: "bg-amber-400", rose: "bg-rose-400" }[tone];
        const text = { emerald: "text-emerald-400", amber: "text-amber-400", rose: "text-rose-400" }[tone];
        return (
          <div key={t.id}>
            <p className="text-xs text-zinc-400">{METRIC_LABEL[t.metric].replace(" %", "").replace(" £", "")}</p>
            <p className="tabular-nums">
              <span className={`text-2xl font-semibold ${text}`}>{fmt(t.metric, value)}</span>
              <span className="text-sm text-zinc-400"> of {fmt(t.metric, Number(t.target))}</span>
            </p>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
