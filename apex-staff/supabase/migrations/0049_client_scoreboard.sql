-- Client Scoreboard (17 Dec 2026).
-- 1. client_ghl_stats: the numbers only GoHighLevel has (leads that reached the client's sub-account, the last
--    lead, the last real two-way contact with the client, failed lead alerts). The portal cannot read the client
--    sub-accounts itself, so the Health Scorer desk upserts one row per client on each run (09:00, 14:00, 18:00).
-- 2. scoreboard_daily(): Meta spend and leads per client per day for the last 37 days, summed in the database so
--    the page reads a few hundred rows, not thousands.
create table if not exists public.client_ghl_stats (
  client_name text primary key,
  location_id text,                       -- GHL sub-account the leads land in (null = not reachable)
  leads_7d integer,                       -- the 7 full days ending yesterday, UK time
  leads_prev_7d integer,                  -- the 7 days before that
  daily jsonb not null default '{}',      -- {"2026-12-16": 2, ...} up to 30 days, for the drill-down
  last_lead_at timestamptz,
  last_contact_at timestamptz,            -- last manual message either way between Apex and the client (not automated lead alerts)
  alert_failed_unresent integer not null default 0,  -- client lead alerts GHL marked failed and nobody re-sent
  note text,                              -- e.g. "sub-account not on the connector"
  checked_at timestamptz not null default now(),
  checked_by text
);
alter table public.client_ghl_stats enable row level security;
drop policy if exists "managers read ghl stats" on public.client_ghl_stats;
create policy "managers read ghl stats" on public.client_ghl_stats for select using (public.is_manager_or_admin());

create or replace function public.scoreboard_daily()
returns table (client_name text, day date, leads integer, spend numeric)
language sql stable security definer set search_path = public as $$
  select d.client_name, d.day, coalesce(sum(d.leads), 0)::integer, coalesce(sum(d.spend), 0)
  from public.ad_daily d
  where d.day >= (now() at time zone 'Europe/London')::date - 37 and public.is_manager_or_admin()
  group by d.client_name, d.day
$$;
revoke all on function public.scoreboard_daily() from public, anon;
grant execute on function public.scoreboard_daily() to authenticated;
