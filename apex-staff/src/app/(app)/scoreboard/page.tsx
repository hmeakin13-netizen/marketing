import { requireRole } from "@/lib/staff/auth";
import { loadScoreboard } from "@/lib/staff/scoreboard";
import { Scoreboard } from "@/components/staff/Scoreboard";

export const metadata = { title: "Client Scoreboard | Apex Team" };
export const dynamic = "force-dynamic";

/** One place to check every client in ten minutes. Read-only: it never messages anyone or changes anything. */
export default async function ScoreboardPage() {
  const { supabase } = await requireRole("admin", "manager");
  const now = new Date();
  const [rows, { data: fees }] = await Promise.all([loadScoreboard(supabase, now), supabase.from("retainer_clients").select("monthly_fee").is("end_date", null)]);
  const retainerTotal = (fees ?? []).reduce((t, r) => t + Number(r.monthly_fee ?? 0), 0);
  return <Scoreboard rows={rows} retainerTotal={retainerTotal} generatedAt={now.toISOString()} window="the 7 full days ending yesterday" />;
}
