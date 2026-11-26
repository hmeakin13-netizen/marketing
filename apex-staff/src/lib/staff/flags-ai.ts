import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** A flag an AI desk raised (ad_activity kind 'flag') that nobody has ticked off yet. */
export interface AiFlag {
  id: number;
  created_at: string;
  client_name: string | null;
  summary: string;
  reason: string | null;
}

const STALE_DAYS = 7;

/**
 * Housekeeping, run each time the Flags page or the sidebar count loads:
 * - a flag nobody has touched for 7 days is closed as stale;
 * - when a desk raises the same flag again (same client and same reason), only the newest stays open.
 * Both are written with a reason so nothing disappears without a trace.
 */
export async function tidyAiFlags(db: SupabaseClient) {
  const now = new Date().toISOString();
  const staleBefore = new Date(Date.now() - STALE_DAYS * 86400000).toISOString();
  await db
    .from("ad_activity")
    .update({ handled_at: now, harry_reply: `Auto-closed: over ${STALE_DAYS} days old` })
    .eq("kind", "flag")
    .is("handled_at", null)
    .lt("created_at", staleBefore);

  const { data } = await db
    .from("ad_activity")
    .select("id, client_name, reason, created_at")
    .eq("kind", "flag")
    .is("handled_at", null)
    .order("created_at", { ascending: false })
    .limit(500);
  const seen = new Map<string, number>();
  const repeats: { id: number; newer: number }[] = [];
  for (const r of data ?? []) {
    const key = `${r.client_name ?? ""}|${r.reason ?? ""}`;
    const newer = seen.get(key);
    if (newer === undefined) seen.set(key, r.id);
    else repeats.push({ id: r.id, newer });
  }
  for (const r of repeats) {
    await db
      .from("ad_activity")
      .update({ handled_at: now, harry_reply: `Auto-closed: replaced by newer flag #${r.newer}` })
      .eq("id", r.id)
      .is("handled_at", null);
  }
}

export async function loadOpenAiFlags(db: SupabaseClient) {
  await tidyAiFlags(db);
  const { data } = await db
    .from("ad_activity")
    .select("id, created_at, client_name, summary, reason")
    .eq("kind", "flag")
    .is("handled_at", null)
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<AiFlag[]>();
  return data ?? [];
}

export async function countOpenAiFlags(db: SupabaseClient) {
  const { count } = await db
    .from("ad_activity")
    .select("id", { count: "exact", head: true })
    .eq("kind", "flag")
    .is("handled_at", null);
  return count ?? 0;
}
