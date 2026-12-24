/** Wisdom's call tracker: the choices on the log form, and the numbers at the top of the page. */
import { normaliseTrade } from "./territories";

export const OUTCOMES = [
  { key: "closed", label: "Closed" },
  { key: "reserve", label: "Reserve" },
  { key: "callback", label: "Callback" },
  { key: "not_interested", label: "Not interested" },
] as const;
export const OFFERS = [
  { key: "497", label: "£497" },
  { key: "1000", label: "£1,000" },
  { key: "other", label: "Other" },
] as const;
export const OBJECTIONS = [
  { key: "price", label: "Price" },
  { key: "timing", label: "Timing" },
  { key: "trust", label: "Trust" },
  { key: "partner", label: "Partner" },
  { key: "none", label: "None" },
] as const;
export const TRADES = [
  { key: "tree_surgeon", label: "Tree surgeon" },
  { key: "roofer", label: "Roofer" },
  { key: "landscaper", label: "Landscaper" },
  { key: "fencing", label: "Fencing" },
  { key: "windows_doors", label: "Windows & doors" },
  { key: "driveways_patios", label: "Driveways & patios" },
] as const;

/** The website and GoHighLevel say "windows-doors", "Tree surgeon" or free text; the tracker needs one of its own keys. */
export function trackerTrade(text: string | null | undefined): (typeof TRADES)[number]["key"] | null {
  const t = normaliseTrade(text);
  if (t === "tree_surgery") return "tree_surgeon";
  if (t === "roofing") return "roofer";
  if (t === "landscaping") return "landscaper";
  return t === "other" ? null : t;
}
export const RESERVE_AMOUNT = 100;
/** Who rings whom on a callback. Some people insist on being the ones to ring back. */
export const CALLBACK_BY = [
  { key: "us", label: "We ring them" },
  { key: "them", label: "They ring us" },
] as const;

export type Outcome = (typeof OUTCOMES)[number]["key"];
export const label = (list: readonly { key: string; label: string }[], key: string | null | undefined) => list.find((x) => x.key === key)?.label ?? "";

export interface SetterCall {
  id: string;
  staff_id: string;
  ghl_event_id: string | null;
  ghl_contact_id: string | null;
  lead_name: string;
  lead_phone: string | null;
  call_at: string;
  cancelled: boolean;
  booked_by: string | null;
  confirmed: "confirmed" | "unconfirmed" | null;
  is_callback: boolean;
  parent_id: string | null;
  showed: boolean | null;
  outcome: Outcome | null;
  offer: "497" | "1000" | "other" | null;
  offer_other: string | null;
  reserve_paid: boolean | null;
  callback_at: string | null;
  callback_by: "us" | "them" | null;
  /** Messaged first and waiting for a reply: not a no-show, so it stays out of the show rate. */
  dm_sent_at: string | null;
  objection: string | null;
  trade: string | null;
  notes: string | null;
  logged_at: string | null;
  missed_task_at: string | null;
}

/** A call is a 2nd (or later) call when the same person already had one before it. */
export function callNumbers(calls: SetterCall[]): Map<string, number> {
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const c of [...calls].filter((c) => !c.cancelled).sort((a, b) => a.call_at.localeCompare(b.call_at))) {
    const who = c.ghl_contact_id ?? c.lead_phone ?? c.lead_name.toLowerCase();
    const n = (seen.get(who) ?? 0) + 1;
    seen.set(who, n);
    out.set(c.id, n);
  }
  return out;
}

export interface WeekStats {
  held: number; // calls whose time has passed and that Wisdom has logged
  showed: number;
  showRate: number | null;
  won: number; // Closed + Reserve
  closeRate: number | null; // of the people who showed
  topObjection: { key: string; count: number } | null;
  objections: { key: string; count: number }[];
}

/** Show rate, close rate (Closed and Reserve both count) and the top objection for calls in the window. */
export function weekStats(calls: SetterCall[], from: Date, to: Date): WeekStats {
  const logged = calls.filter((c) => !c.cancelled && c.showed !== null && new Date(c.call_at) >= from && new Date(c.call_at) < to);
  const showed = logged.filter((c) => c.showed);
  const won = showed.filter((c) => c.outcome === "closed" || c.outcome === "reserve").length;
  const counts = new Map<string, number>();
  for (const c of showed) if (c.objection && c.objection !== "none") counts.set(c.objection, (counts.get(c.objection) ?? 0) + 1);
  const objections = Array.from(counts, ([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  return {
    held: logged.length,
    showed: showed.length,
    showRate: logged.length ? Math.round((showed.length / logged.length) * 100) : null,
    won,
    closeRate: showed.length ? Math.round((won / showed.length) * 100) : null,
    topObjection: objections[0] ?? null,
    objections,
  };
}

/**
 * Follow-ups: callbacks Wisdom booked that have not been logged yet. Due today, or overdue
 * (their slot was on an earlier day, or more than 15 minutes ago today).
 */
export function followUps(calls: SetterCall[], now: Date, todayUk: string, ukDay: (iso: string) => string) {
  const open = calls.filter((c) => c.is_callback && !c.cancelled && c.showed === null && c.outcome === null && !c.dm_sent_at);
  const due = open.filter((c) => ukDay(c.call_at) <= todayUk).sort((a, b) => a.call_at.localeCompare(b.call_at));
  return due.map((c) => ({ call: c, overdue: new Date(c.call_at).getTime() + 15 * 60000 < now.getTime() }));
}

/** Every open callback, split by who is meant to ring. */
export function openCallbacks(calls: SetterCall[]) {
  const open = calls.filter((c) => c.is_callback && !c.cancelled && c.showed === null && c.outcome === null).sort((a, b) => a.call_at.localeCompare(b.call_at));
  return { us: open.filter((c) => c.callback_by !== "them"), them: open.filter((c) => c.callback_by === "them") };
}
