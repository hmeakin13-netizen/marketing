import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** AI Ad Team ("the agent army"): five agents competing for points. Tables from migration 0046. */

export interface ArmyAgent {
  key: string;
  num: number;
  name: string;
  question: string;
  icon: string;
  sort: number;
}

export type CardStatus = "proposed" | "asked" | "approved" | "rejected" | "done" | "failed" | "hit" | "miss" | "withdrawn";
export type Confidence = "HIGH" | "MEDIUM" | "LOW" | "WATCH";

export interface ArmyCard {
  id: number;
  created_at: string;
  agent_key: string;
  rank: number | null;
  client_name: string;
  ad_ref: string | null;
  title: string;
  at_risk: number;
  rule_id: string | null;
  rule_quote: string | null;
  evidence: string | null;
  fix: string | null;
  judged_by: string | null;
  judge_after: string | null;
  confidence: Confidence;
  stake: number;
  status: CardStatus;
  why_answer: string | null;
  decided_at: string | null;
  result: string | null;
}

export interface ArmyPoint {
  id: number;
  created_at: string;
  agent_key: string;
  card_id: number | null;
  points: number;
  reason: string;
}

export interface ArmyRun {
  id: number;
  run_at: string;
  tracking: Record<string, string>;
  summary: string | null;
  cards: number;
  at_risk: number;
}

export interface Standing {
  agent: ArmyAgent;
  total: number;
  week: number;
  rank: number;
}

/**
 * The points week runs Friday 4pm to Friday 4pm (London), so it resets right after the Friday scoring.
 * Weekly points decide the rank, Captain and retrain; the all-time total is kept for history.
 */
function weekStart(): Date {
  const now = new Date();
  const london = new Date(now.toLocaleString("en-US", { timeZone: "Europe/London" }));
  const offsetMs = london.getTime() - now.getTime(); // London minus UTC (0 or 1 hour)
  const start = new Date(london);
  const back = (london.getDay() - 5 + 7) % 7; // days since Friday
  start.setDate(london.getDate() - back);
  start.setHours(16, 0, 0, 0);
  if (start.getTime() > london.getTime()) start.setDate(start.getDate() - 7); // Friday before 4pm: last week's
  return new Date(start.getTime() - offsetMs);
}

export async function loadArmy(db: SupabaseClient) {
  const [agentsRes, queueRes, doneRes, pointsRes, runRes, settingsRes] = await Promise.all([
    db.from("army_agents").select("*").order("sort"),
    db.from("army_cards").select("*").in("status", ["proposed", "asked"]).order("rank", { ascending: true, nullsFirst: false }).order("at_risk", { ascending: false }).limit(60),
    db.from("army_cards").select("*").not("status", "in", "(proposed,asked)").order("decided_at", { ascending: false, nullsFirst: false }).limit(20),
    db.from("army_points").select("*").order("created_at", { ascending: false }).limit(2000),
    db.from("army_runs").select("*").order("run_at", { ascending: false }).limit(1),
    db.from("army_settings").select("key, value"),
  ]);

  const agents = (agentsRes.data ?? []) as ArmyAgent[];
  const points = (pointsRes.data ?? []) as ArmyPoint[];
  const since = weekStart().getTime();

  const standings: Standing[] = agents
    .map((agent) => {
      const mine = points.filter((p) => p.agent_key === agent.key);
      return {
        agent,
        total: mine.reduce((n, p) => n + p.points, 0),
        week: mine.filter((p) => new Date(p.created_at).getTime() >= since).reduce((n, p) => n + p.points, 0),
        rank: 0,
      };
    })
    .sort((a, b) => b.week - a.week || b.total - a.total || a.agent.sort - b.agent.sort)
    .map((s, i) => ({ ...s, rank: i + 1 }));

  const settings = Object.fromEntries(((settingsRes.data ?? []) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
  const all = (queueRes.data ?? []) as ArmyCard[];

  return {
    agents,
    standings,
    queue: all.filter((c) => c.confidence !== "WATCH"),
    watch: all.filter((c) => c.confidence === "WATCH"),
    decided: (doneRes.data ?? []) as ArmyCard[],
    results: points.slice(0, 8),
    lastRun: ((runRes.data ?? [])[0] ?? null) as ArmyRun | null,
    settings,
    error: agentsRes.error?.message ?? queueRes.error?.message ?? pointsRes.error?.message ?? null,
  };
}
