-- Free trial progress for the Ads page: leads, spend and dates from the ads monitor's ad_daily rows,
-- plus a "qualified" count Harry adjusts by hand. Only qualified leads count towards the trial.
-- The target and the qualified count both live in the client's monitor settings
-- (ad_client_profiles.monitor: free_trial_leads, free_trial_qualified), so any later trial works too.
-- Nothing existing is changed; trial_lead_counts() from 0039 is left in place.
create or replace function public.trial_progress()
returns table (client_name text, target integer, leads integer, qualified integer, spend numeric, first_lead date, last_lead date)
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.client_name,
         coalesce(nullif(p.monitor->>'free_trial_leads', '')::integer, t.trial_leads),
         coalesce(d.leads, 0)::integer,
         coalesce(nullif(p.monitor->>'free_trial_qualified', '')::integer, 0),
         coalesce(d.spend, 0),
         d.first_lead,
         d.last_lead
  from public.ad_client_profiles p
  left join public.offer_tiers t on t.key = p.tier
  left join lateral (
    select sum(a.leads) as leads, sum(a.spend) as spend,
           min(a.day) filter (where a.leads > 0) as first_lead,
           max(a.day) filter (where a.leads > 0) as last_lead
    from public.ad_daily a where a.client_name = p.client_name
  ) d on true
  where p.status <> 'left'
    and coalesce(nullif(p.monitor->>'free_trial_leads', '')::integer, t.trial_leads) > 0
    and public.is_manager_or_admin()
  order by p.client_name
$$;
revoke all on function public.trial_progress() from public, anon;
grant execute on function public.trial_progress() to authenticated;
