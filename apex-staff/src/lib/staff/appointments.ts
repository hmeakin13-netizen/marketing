import type { SupabaseClient } from "@supabase/supabase-js";

export interface AppointmentProgress {
  client_name: string;
  since: string | null;
  booked: number;
  attended: number;
  upcoming: number;
  this_month: number;
  won: number;
  won_value: number;
  /** Visits that have happened with no won / not won recorded yet: ask the client. */
  awaiting_outcome: number;
  spend: number;
  leads: number;
}
export interface ClientAppointment {
  id: number;
  client_name: string;
  visit_at: string;
  homeowner: string | null;
  job: string | null;
  status: "booked" | "attended" | "no_show" | "cancelled";
  outcome: "won" | "lost" | null;
  job_value: number | null;
  notes: string | null;
}
export const APPOINTMENT_STATUS: Record<ClientAppointment["status"], string> = { booked: "Booked", attended: "Went ahead", no_show: "No-show", cancelled: "Cancelled" };

/** Clients we book appointments for, with their numbers and their latest appointments. Empty if there are none. */
export async function loadAppointmentClients(supabase: SupabaseClient): Promise<{ progress: AppointmentProgress[]; rows: ClientAppointment[] }> {
  const { data } = await supabase.rpc("appointment_progress");
  const progress = ((data ?? []) as AppointmentProgress[]).map((p) => ({ ...p, booked: Number(p.booked), attended: Number(p.attended), upcoming: Number(p.upcoming), this_month: Number(p.this_month), won: Number(p.won), won_value: Number(p.won_value), awaiting_outcome: Number(p.awaiting_outcome), spend: Number(p.spend), leads: Number(p.leads) }));
  if (progress.length === 0) return { progress, rows: [] };
  const { data: rows } = await supabase
    .from("client_appointments")
    .select("id, client_name, visit_at, homeowner, job, status, outcome, job_value, notes")
    .in("client_name", progress.map((p) => p.client_name))
    .order("visit_at", { ascending: false })
    .limit(60);
  return { progress, rows: (rows ?? []) as ClientAppointment[] };
}
