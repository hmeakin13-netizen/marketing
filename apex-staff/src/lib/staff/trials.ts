import type { SupabaseClient } from "@supabase/supabase-js";

export interface TrialProgress {
  client_name: string;
  target: number;
  /** Every lead the ads monitor has recorded from Meta, junk included. */
  leads: number;
  /** The leads Harry has counted as qualified. Only these count towards the trial. */
  qualified: number;
  spend: number;
  first_lead: string | null;
  last_lead: string | null;
}

export const TRIAL_DONE_TEXT = "Trial complete: offer £497 Growth or £1,000 Pro";
export const trialDone = (t: Pick<TrialProgress, "qualified" | "target">) => t.qualified >= t.target;

/** Every client on a free trial, with their progress. Empty for staff who cannot see ads data. */
export async function loadTrials(supabase: SupabaseClient): Promise<TrialProgress[]> {
  const { data } = await supabase.rpc("trial_progress");
  return ((data ?? []) as TrialProgress[]).map((t) => ({ ...t, target: Number(t.target), leads: Number(t.leads), qualified: Number(t.qualified), spend: Number(t.spend) }));
}
