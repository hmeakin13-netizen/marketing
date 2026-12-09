-- "Free trial - 10 leads" plan: £0, ends after 10 leads, then the client upgrades to Growth or Pro.
-- Nothing is deleted or changed for existing clients or tiers.

-- A tier can now be a trial that ends after a number of leads (null = a normal paid tier).
alter table public.offer_tiers add column if not exists trial_leads integer check (trial_leads > 0);

insert into public.offer_tiers
  (key, name, sort, monthly_fee, min_daily_ad_spend, guarantee_leads, guarantee_days, report_every_days, exclusive_radius_km, min_term_months, notice_days, extras, trial_leads)
values
  ('trial', 'Free trial - 10 leads', 0, 0, 10, null, null, 7, null, 0, 7, null, 10)
on conflict (key) do nothing;

-- Leads so far for every client on a trial tier: the leads the ads monitor has recorded (ad_daily)
-- since the client's start date. Managers and the admin only.
create or replace function public.trial_lead_counts()
returns table (client_name text, target integer, leads integer, since date)
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.client_name, t.trial_leads, coalesce(l.leads, 0)::integer, r.since
  from public.ad_client_profiles p
  join public.offer_tiers t on t.key = p.tier and t.trial_leads is not null
  left join lateral (
    select min(rc.start_date) as since from public.retainer_clients rc
    where rc.client_name = p.client_name and rc.end_date is null
  ) r on true
  left join lateral (
    select sum(d.leads) as leads from public.ad_daily d
    where d.client_name = p.client_name and (r.since is null or d.day >= r.since)
  ) l on true
  where p.status <> 'left' and public.is_manager_or_admin()
$$;
revoke all on function public.trial_lead_counts() from public, anon;
grant execute on function public.trial_lead_counts() to authenticated;
