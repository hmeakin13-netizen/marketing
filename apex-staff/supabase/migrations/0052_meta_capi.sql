-- Meta Conversions API: one row per outcome event sent back to Meta, so each is sent once.
-- Filled by /api/cron/meta-capi (src/lib/metaCapi.ts). Server only: no policies, so only the
-- service role reads or writes it.
create table if not exists public.meta_capi_events (
  id bigserial primary key,
  event_name text not null check (event_name in ('Contacted', 'Booked call', 'Showed', 'Client')),
  source text not null check (source in ('calls', 'setter_calls')),
  source_id uuid not null,
  event_time timestamptz not null,
  status text not null default 'sent',
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_name, source, source_id)
);
alter table public.meta_capi_events enable row level security;

-- Hourly, at 23 minutes past. Uses the same secret key as the GoHighLevel webhook, read from the
-- saved settings at run time, so no secret is written here. Does nothing until the Meta token is
-- saved on the Settings page.
select cron.unschedule(jobid) from cron.job where jobname = 'meta-capi-sync';
select cron.schedule(
  'meta-capi-sync',
  '23 * * * *',
  $$select net.http_post(
      url := 'https://team.apex-leads.co.uk/api/cron/meta-capi?key=' || (select config->>'webhook_key' from public.integrations where provider = 'ghl'),
      body := '{}'::jsonb,
      timeout_milliseconds := 25000
    )$$
);
