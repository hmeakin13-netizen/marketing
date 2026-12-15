-- One row per client for the Ads page and the dashboard's clients table: leads and spend in the last
-- 7 days (ending yesterday, the last full day the monitor has), when the last lead came in and when
-- the ads first spent. One definition of these numbers for every page. Nothing existing is changed.
create or replace function public.ads_overview()
returns table (client_name text, leads_7d integer, spend_7d numeric, last_lead date, first_spend date, leads_all integer, spend_all numeric)
language sql
stable
security definer
set search_path to 'public'
as $$
  select d.client_name,
         coalesce(sum(d.leads) filter (where d.day >= (now() at time zone 'Europe/London')::date - 7), 0)::integer,
         coalesce(sum(d.spend) filter (where d.day >= (now() at time zone 'Europe/London')::date - 7), 0),
         max(d.day) filter (where d.leads > 0),
         min(d.day) filter (where d.spend > 0),
         coalesce(sum(d.leads), 0)::integer,
         coalesce(sum(d.spend), 0)
  from public.ad_daily d
  where public.is_manager_or_admin()
  group by d.client_name
$$;
revoke all on function public.ads_overview() from public, anon;
grant execute on function public.ads_overview() to authenticated;
