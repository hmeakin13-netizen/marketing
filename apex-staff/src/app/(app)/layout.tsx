import { unstable_cache } from "next/cache";
import { requireStaff, isManager } from "@/lib/staff/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncGhlIfStale } from "@/lib/ghl";
import { StaffNav, type NavItem } from "@/components/staff/StaffNav";
import { loadQuestions } from "@/components/staff/HarryQuestions";

export const dynamic = "force-dynamic";

// The sidebar badge. Counted at most once a minute instead of on every page load (it is four queries).
const waitingQuestions = unstable_cache(async () => (await loadQuestions(createAdminClient())).length, ["waiting-questions"], { revalidate: 60, tags: ["questions"] });

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { me } = await requireStaff();
  const manager = isManager(me.role);
  // Keeps cancellations and reschedules fresh even if a GoHighLevel webhook is missed.
  // Not awaited: a full calendar sync made every page wait several seconds once every 5 minutes.
  // If the server stops it early, last_sync_at isn't updated and the next page load tries again.
  void syncGhlIfStale(createAdminClient());

  // Five sections, in the order Harry works: today's jobs, clients, sales, the team, admin.
  // Only the section you are in is open, so the sidebar is five lines instead of twenty-four.
  const admin = me.role === "admin";
  const TODAY = "🔴 Today", CLIENTS = "👥 Clients", SALES = "📞 Sales", TEAM = "🧑‍💼 Team", ADMIN = "⚙️ Admin";
  const items: NavItem[] = [{ href: "/", label: "Dashboard", icon: "◧", group: TODAY }];
  if (admin) {
    // Questions for Harry live on their own page; the sidebar shows how many are waiting, open or shut.
    items.push({ href: "/questions", label: "Questions", icon: "?", group: TODAY, badge: await waitingQuestions() });
    items.push({ href: "/money", label: "When to move money", icon: "£", group: TODAY });
  }

  if (manager) items.push({ href: "/scoreboard", label: "Scoreboard", icon: "▦", group: CLIENTS });
  if (admin) items.push({ href: "/clients", label: "Clients", icon: "★", group: CLIENTS });
  if (manager) {
    items.push(
      { href: "/ads", label: "Ads", icon: "▤", group: CLIENTS, exact: true },
      { href: "/ads/tracker", label: "Ad tracker", icon: "📈", group: CLIENTS },
      { href: "/care", label: "Client care", icon: "☺", group: CLIENTS },
      { href: "/ad-maker", label: "Rules", icon: "⚖", group: CLIENTS, exact: true },
      { href: "/ad-maker/learnings", label: "Learnings", icon: "✦", group: CLIENTS }
    );
  }

  items.push(
    { href: "/overview", label: "Sales numbers", icon: "▥", group: SALES },
    { href: "/calls", label: "Calls", icon: "☎", group: SALES },
    { href: "/calendar", label: "Calendar", icon: "▦", group: SALES },
    { href: "/deals", label: "Deals and cash", icon: "£", group: SALES },
    { href: "/call-grades", label: "Call grades", icon: "★", group: SALES }
  );
  if (me.role === "setter" || manager) {
    items.push({ href: "/my-calls", label: "Call tracker", icon: "✆", group: SALES }, { href: "/report", label: "End of day report", icon: "✍", group: SALES });
  }
  if (manager) items.push({ href: "/sales", label: "Sales recovery", icon: "☏", group: SALES });

  if (admin) items.push({ href: "/setters", label: "Setter KPIs", icon: "⇄", group: TEAM });
  items.push({ href: "/leaderboard", label: "Leaderboard", icon: "🏆", group: TEAM }, { href: "/targets", label: "Targets", icon: "◎", group: TEAM });
  if (manager) items.push({ href: "/ad-team", label: "AI Ad Team", icon: "🤖", group: TEAM });
  if (admin) items.push({ href: "/team", label: "Team", icon: "☺", group: TEAM }, { href: "/pay", label: "Pay and commission", icon: "◈", group: TEAM });

  if (admin || me.role === "closer") items.push({ href: "/contracts", label: "Contracts", icon: "✒", group: ADMIN });
  if (admin) items.push({ href: "/invoices", label: "Invoices", icon: "🧾", group: ADMIN }, { href: "/settings", label: "Settings", icon: "⚙", group: ADMIN });
  if (manager) items.push({ href: "/audit", label: "Audit trail", icon: "✎", group: ADMIN });
  items.push({ href: "/territories", label: "Territory map", icon: "⌖", group: ADMIN });
  if (manager) items.push({ href: "/marketing", label: "Marketing", icon: "✦", group: ADMIN });

  return (
    <div className={me.role === "setter" ? "theme-dark min-h-screen" : "min-h-screen bg-zinc-50 text-zinc-900"}>
      <StaffNav items={items} name={me.full_name} role={me.role} />
      <main className="relative px-4 py-8 sm:px-8 lg:ml-60">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
