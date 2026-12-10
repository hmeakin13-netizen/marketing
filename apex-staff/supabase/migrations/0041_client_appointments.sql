-- Clients we book appointments for (Efficient Roofing first), instead of handing over leads.
-- A client is on this model when its monitor settings say so:
--   ad_client_profiles.monitor: { "tracks": "appointments", "appointments_from": "2026-12-10" }
-- Nothing existing is changed.
create table if not exists public.client_appointments (
  id bigint generated always as identity primary key,
  client_name text not null references public.ad_client_profiles (client_name) on update cascade,
  visit_at timestamptz not null,                -- when the quote visit is
  homeowner text,
  job text,
  status text not null default 'booked' check (status in ('booked', 'attended', 'no_show', 'cancelled')),
  outcome text check (outcome in ('won', 'lost')),  -- did the client win the job? null = not known yet
  job_value numeric check (job_value >= 0),     -- what the job was worth, when won
  notes text,
  created_by uuid references public.staff (id),
  created_at timestamptz not null default now()
);
create index if not exists client_appointments_client_idx on public.client_appointments (client_name, visit_at desc);

alter table public.client_appointments enable row level security;
drop policy if exists "Managers read client appointments" on public.client_appointments;
create policy "Managers read client appointments" on public.client_appointments for select to authenticated using (public.is_manager_or_admin());
drop policy if exists "Admin writes client appointments" on public.client_appointments;
create policy "Admin writes client appointments" on public.client_appointments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- One row per appointments client: bookings (cancelled ones do not count), jobs won and their value,
-- visits that have happened but have no outcome yet, plus ad spend and leads since the day they
-- moved to appointments.
create or replace function public.appointment_progress()
returns table (client_name text, since date, booked integer, attended integer, upcoming integer, this_month integer, won integer, won_value numeric, awaiting_outcome integer, spend numeric, leads integer)
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.client_name, s.since,
         coalesce(a.booked, 0)::integer, coalesce(a.attended, 0)::integer, coalesce(a.upcoming, 0)::integer, coalesce(a.this_month, 0)::integer,
         coalesce(a.won, 0)::integer, coalesce(a.won_value, 0), coalesce(a.awaiting, 0)::integer,
         coalesce(d.spend, 0), coalesce(d.leads, 0)::integer
  from public.ad_client_profiles p
  cross join lateral (select nullif(p.monitor->>'appointments_from', '')::date as since) s
  left join lateral (
    select count(*) filter (where c.status <> 'cancelled') as booked,
           count(*) filter (where c.status = 'attended') as attended,
           count(*) filter (where c.status = 'booked' and c.visit_at >= now()) as upcoming,
           count(*) filter (where c.status <> 'cancelled'
             and date_trunc('month', c.created_at at time zone 'Europe/London') = date_trunc('month', now() at time zone 'Europe/London')) as this_month
           , count(*) filter (where c.outcome = 'won') as won
           , sum(c.job_value) filter (where c.outcome = 'won') as won_value
           , count(*) filter (where c.outcome is null and c.status in ('booked', 'attended') and c.visit_at < now()) as awaiting
    from public.client_appointments c
    where c.client_name = p.client_name and (s.since is null or (c.created_at at time zone 'Europe/London')::date >= s.since)
  ) a on true
  left join lateral (
    select sum(x.spend) as spend, sum(x.leads) as leads from public.ad_daily x
    where x.client_name = p.client_name and (s.since is null or x.day >= s.since)
  ) d on true
  where p.status <> 'left' and p.monitor->>'tracks' = 'appointments' and public.is_manager_or_admin()
  order by p.client_name
$$;
revoke all on function public.appointment_progress() from public, anon;
grant execute on function public.appointment_progress() to authenticated;
