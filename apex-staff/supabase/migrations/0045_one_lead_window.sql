-- One lead window everywhere: "last 7 days" is the seven full days ending yesterday (UK time), the same as
-- Meta's own last 7 days and the client care desk. The first version ran from today - 7 to today: eight days,
-- with today only part-finished.
create or replace function public.ads_overview()
returns table (client_name text, leads_7d integer, spend_7d numeric, last_lead date, first_spend date, leads_all integer, spend_all numeric)
language sql stable security definer set search_path = public as $$
  select d.client_name,
         coalesce(sum(d.leads) filter (where d.day >= (now() at time zone 'Europe/London')::date - 7 and d.day < (now() at time zone 'Europe/London')::date), 0)::integer,
         coalesce(sum(d.spend) filter (where d.day >= (now() at time zone 'Europe/London')::date - 7 and d.day < (now() at time zone 'Europe/London')::date), 0),
         max(d.day) filter (where d.leads > 0),
         min(d.day) filter (where d.spend > 0),
         coalesce(sum(d.leads), 0)::integer,
         coalesce(sum(d.spend), 0)
  from public.ad_daily d
  where public.is_manager_or_admin()
  group by d.client_name
$$;
