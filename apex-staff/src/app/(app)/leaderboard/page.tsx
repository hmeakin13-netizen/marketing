import { requireStaff } from "@/lib/staff/auth";
import { loadCore } from "@/lib/staff/data";
import { parseBack, parseRange, rangeBounds, rangeLabel } from "@/lib/staff/dates";
import { computeStats, money, type Stats } from "@/lib/staff/metrics";
import type { StaffRow } from "@/lib/staff/types";
import { Card, PageHeader, RangeTabs, SectionTitle } from "@/components/staff/ui";

export const metadata = { title: "Leaderboard | Apex Team" };

const medal = ["🥇", "🥈", "🥉"];

interface Row {
  p: StaffRow;
  s: Stats;
}
interface Col {
  label: string;
  /** Shown under the heading so nobody has to guess what the number counts. */
  how?: string;
  cell: (s: Stats) => string;
  /** A column where nobody has a number is left out. */
  empty: (s: Stats) => boolean;
  tone?: (s: Stats) => string;
  strong?: boolean;
}

// A rate always shows the count it came from ("25% · 1 of 4"), so a wrong-looking number can be checked on sight.
const rate = (part: number, whole: number) => (whole > 0 ? `${Math.min(100, Math.round((part / whole) * 100))}% · ${part} of ${whole}` : "–");
const rateTone = (part: number, whole: number, good: number, ok: number) => {
  if (whole === 0) return "text-zinc-600";
  const r = (part / whole) * 100;
  return r >= good ? "text-emerald-700" : r >= ok ? "text-amber-700" : "text-rose-600";
};

const SHOW: Col = {
  label: "Show rate",
  how: "showed ÷ (showed + no-shows)",
  cell: (s) => rate(s.showed, s.taken),
  empty: (s) => s.taken === 0,
  tone: (s) => rateTone(s.showed, s.taken, 70, 50),
};
const CLOSER_COLS: Col[] = [
  { label: "Calls due", how: "showed or no-show", cell: (s) => String(s.taken), empty: (s) => s.taken === 0 },
  SHOW,
  { label: "Closes", cell: (s) => String(s.closed), empty: (s) => s.closed === 0 },
  { label: "Close rate", how: "closes ÷ calls that showed", cell: (s) => rate(s.closed, s.showed), empty: (s) => s.showed === 0, tone: (s) => rateTone(s.closed, s.showed, 30, 15) },
  { label: "Cash", cell: (s) => money(s.cash), empty: (s) => s.cash === 0, strong: true },
];
const SETTER_COLS: Col[] = [
  { label: "Booked", cell: (s) => String(s.booked), empty: (s) => s.booked === 0 },
  SHOW,
  { label: "Closes", cell: (s) => String(s.closed), empty: (s) => s.closed === 0 },
  { label: "Cash from their calls", cell: (s) => money(s.cash), empty: (s) => s.cash === 0, strong: true },
];

function Board({ rows, cols, who, meId }: { rows: Row[]; cols: Col[]; who: string; meId: string }) {
  const used = cols.filter((c) => rows.some((r) => !c.empty(r.s)));
  const quiet = rows.filter((r) => cols.every((c) => c.empty(r.s)));
  const active = rows.filter((r) => !quiet.includes(r));
  if (rows.length === 0) return <Card className="mb-8 text-sm text-zinc-600">No {who.toLowerCase()}s yet.</Card>;
  if (active.length === 0) return <Card className="mb-8 text-sm text-zinc-600">Nothing logged in this period yet.</Card>;
  return (
    <Card className="mb-8 overflow-x-auto p-0">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-xs text-zinc-600">
          <tr>
            <th className="px-5 py-3 font-medium">#</th>
            <th className="py-3 font-medium">{who}</th>
            {used.map((c, i) => (
              <th key={c.label} className={`py-3 text-right align-top font-medium ${i === used.length - 1 ? "px-5" : "pl-3"}`}>
                {c.label}
                {c.how ? <span className="block text-[11px] font-normal text-zinc-600">{c.how}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200">
          {active.map(({ p, s }, i) => (
            <tr key={p.id} className={p.id === meId ? "bg-emerald-50" : ""}>
              <td className="px-5 py-3 text-lg">{medal[i] ?? i + 1}</td>
              <td className="py-3 font-medium text-zinc-900">{p.full_name}</td>
              {used.map((c, k) => (
                <td key={c.label} className={`py-3 text-right tabular-nums ${k === used.length - 1 ? "px-5" : "pl-3"} ${c.strong ? "font-semibold text-emerald-700" : c.tone ? c.tone(s) : "text-zinc-800"}`}>
                  {c.empty(s) ? "–" : c.cell(s)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {quiet.length ? <p className="border-t border-zinc-200 px-5 py-3 text-xs text-zinc-600">Nothing logged yet: {quiet.map((r) => r.p.full_name).join(", ")}.</p> : null}
    </Card>
  );
}

export default async function LeaderboardPage({ searchParams }: { searchParams: { range?: string; back?: string } }) {
  const { supabase, me } = await requireStaff();
  const range = parseRange(searchParams.range);
  const back = parseBack(searchParams.back);
  const { from, to } = rangeBounds(range, new Date(), back);
  const { staff, calls, closes } = await loadCore(supabase, from);

  const closers = staff
    .filter((s) => s.active && (s.role === "closer" || s.role === "admin"))
    .map((p) => ({ p, s: computeStats(calls, closes, from, to, { staffId: p.id, role: "closer" }) }))
    .sort((a, b) => b.s.cash - a.s.cash || b.s.closed - a.s.closed || b.s.showed - a.s.showed);
  const setters = staff
    .filter((s) => s.active && s.role === "setter")
    .map((p) => ({ p, s: computeStats(calls, closes, from, to, { staffId: p.id, role: "setter", name: p.full_name }) }))
    .sort((a, b) => b.s.booked - a.s.booked || b.s.cash - a.s.cash);

  return (
    <>
      <PageHeader title="Leaderboard" subtitle={`${rangeLabel(range, back)}. Cancelled and still-to-come calls are not counted.`} action={<RangeTabs base="/leaderboard" range={range} back={back} />} />
      <SectionTitle>Closers, by cash collected</SectionTitle>
      <Board rows={closers} cols={CLOSER_COLS} who="Closer" meId={me.id} />
      <SectionTitle>Setters, by calls booked</SectionTitle>
      <Board rows={setters} cols={SETTER_COLS} who="Setter" meId={me.id} />
    </>
  );
}
