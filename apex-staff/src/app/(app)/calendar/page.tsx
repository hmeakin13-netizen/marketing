import Link from "next/link";
import { requireStaff } from "@/lib/staff/auth";
import { fmtDateTime, rangeBounds, ukParts, ukWallClockToUtc } from "@/lib/staff/dates";
import { nameOf } from "@/lib/staff/metrics";
import { OUTCOME_LABEL, type CallRow, type StaffRow } from "@/lib/staff/types";
import { Badge, Card, PageHeader } from "@/components/staff/ui";

export const metadata = { title: "Calendar | Apex Team" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const pill = "rounded-full border border-zinc-300 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100";

/** The default view: what is coming up, soonest first, in cards big enough to read on a phone. */
async function UpcomingList() {
  const { supabase } = await requireStaff();
  const now = new Date();
  const [{ data: callData }, { data: staffData }] = await Promise.all([
    supabase.from("calls").select("*").eq("outcome", "scheduled").gte("call_at", new Date(now.getTime() - 3600e3).toISOString()).order("call_at").limit(60),
    supabase.from("staff").select("*"),
  ]);
  const calls = (callData ?? []) as CallRow[];
  const staff = (staffData ?? []) as StaffRow[];
  const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });
  const today = dayOf(now.toISOString());
  const tomorrow = dayOf(new Date(now.getTime() + 864e5).toISOString());
  const days: { day: string; calls: CallRow[] }[] = [];
  for (const c of calls) {
    const d = dayOf(c.call_at);
    const last = days[days.length - 1];
    if (last && last.day === d) last.calls.push(c);
    else days.push({ day: d, calls: [c] });
  }
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle={`${calls.length} call${calls.length === 1 ? "" : "s"} coming up · all times UK`}
        action={<Link href="/calendar?view=week" className={pill}>Week grid</Link>}
      />
      {days.length === 0 ? <Card className="text-sm text-zinc-600">No calls booked.</Card> : null}
      <div className="space-y-6">
        {days.map(({ day, calls: list }) => (
          <section key={day}>
            <h2 className={`mb-2 text-sm font-semibold ${day === today ? "text-emerald-700" : "text-zinc-700"}`}>
              {day === today ? "Today" : day === tomorrow ? "Tomorrow" : day} <span className="font-normal text-zinc-600">· {list.length}</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {list.map((c) => (
                <Card key={c.id} className="flex items-center gap-4 p-4">
                  <p className="w-16 shrink-0 text-2xl font-semibold tabular-nums text-zinc-900">{time(c.call_at)}</p>
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-zinc-900">{c.lead_name}</p>
                    <p className="truncate text-sm text-zinc-600">
                      {c.closer_id ? `With ${nameOf(staff, c.closer_id)}` : "No closer yet"}
                      {c.setter_id ? ` · set by ${nameOf(staff, c.setter_id)}` : ""}
                    </p>
                  </div>
                  {c.closer_id ? null : <Badge tone="warn">Unassigned</Badge>}
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export default async function CalendarPage({ searchParams }: { searchParams: { w?: string; view?: string } }) {
  if (searchParams.view !== "week" && !searchParams.w) return <UpcomingList />;
  const { supabase } = await requireStaff();
  const offset = Math.max(-26, Math.min(26, parseInt(searchParams.w ?? "0", 10) || 0));

  const monday = rangeBounds("week").from;
  const anchor = new Date(monday.getTime() + 12 * 3600e3 + offset * 7 * 864e5);
  const p = ukParts(anchor);
  const dayStarts = Array.from({ length: 8 }, (_, i) => ukWallClockToUtc(p.year, p.month, p.day + i));

  const [{ data: callData }, { data: staffData }] = await Promise.all([
    supabase
      .from("calls")
      .select("*")
      .gte("call_at", dayStarts[0].toISOString())
      .lt("call_at", dayStarts[7].toISOString())
      .order("call_at"),
    supabase.from("staff").select("*"),
  ]);
  const calls = (callData ?? []) as CallRow[];
  const staff = (staffData ?? []) as StaffRow[];
  const todayStart = rangeBounds("today").from.getTime();

  const label = (d: Date) =>
    d.toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle={`${label(dayStarts[0])} – ${label(new Date(dayStarts[7].getTime() - 3600e3))} · all times UK`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/calendar" className={pill}>Upcoming list</Link>
            <Link href={`/calendar?view=week&w=${offset - 1}`} className={pill}>← Prev</Link>
            <Link href="/calendar?view=week" className={pill}>This week</Link>
            <Link href={`/calendar?view=week&w=${offset + 1}`} className={pill}>Next →</Link>
          </div>
        }
      />
      <div className="grid gap-3 md:grid-cols-7">
        {WEEKDAYS.map((name, i) => {
          const start = dayStarts[i].getTime();
          const end = dayStarts[i + 1].getTime();
          const day = calls.filter((c) => {
            const t = new Date(c.call_at).getTime();
            return t >= start && t < end;
          });
          const isToday = start === todayStart;
          return (
            <Card key={name} className={`min-h-[8rem] p-3 ${isToday ? "border-emerald-500" : ""}`}>
              <p className={`mb-2 text-xs font-semibold uppercase tracking-wider ${isToday ? "text-emerald-700" : "text-zinc-600"}`}>
                {name} {label(dayStarts[i])}
              </p>
              {day.length === 0 ? <p className="text-xs text-zinc-500">–</p> : null}
              <div className="space-y-2">
                {day.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-lg border p-2 text-xs ${
                      c.outcome === "cancelled" ? "border-zinc-200 opacity-50" : "border-zinc-200 bg-zinc-50"
                    }`}
                    title={fmtDateTime(c.call_at)}
                  >
                    <p className="font-semibold tabular-nums text-zinc-900">{time(c.call_at)}</p>
                    <p className="truncate text-zinc-800">{c.lead_name}</p>
                    <p className="truncate text-zinc-600">{nameOf(staff, c.closer_id)}</p>
                    {c.outcome !== "scheduled" ? (
                      <div className="mt-1">
                        <Badge tone={c.outcome === "closed" ? "good" : c.outcome === "no_show" ? "bad" : "default"}>
                          {OUTCOME_LABEL[c.outcome]}
                        </Badge>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
