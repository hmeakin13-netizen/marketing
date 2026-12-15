-- Wisdom's call tracker: his 20-minute booked calls, read from his GoHighLevel calendar, and what
-- happened on each. Kept apart from public.calls so the closers' numbers, pay and leaderboard are untouched.
-- Nothing existing is changed.
create table if not exists public.setter_calls (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id),      -- whose call it is (Wisdom)
  ghl_event_id text unique,                                  -- the GoHighLevel appointment
  ghl_contact_id text,
  lead_name text not null,
  lead_phone text,
  call_at timestamptz not null,
  cancelled boolean not null default false,
  booked_by text,                                            -- conversations_ai, booking_widget, portal_callback ...
  confirmed text check (confirmed in ('confirmed', 'unconfirmed')),  -- read from GoHighLevel tags; the AI handles confirming
  is_callback boolean not null default false,                -- booked by this tracker when an outcome was "Callback"
  parent_id uuid references public.setter_calls (id) on delete set null,
  -- what Wisdom logs after the call
  showed boolean,
  outcome text check (outcome in ('closed', 'reserve', 'callback', 'not_interested')),
  offer text check (offer in ('497', '1000', 'other')),
  offer_other text,
  reserve_paid boolean,                                      -- the reserve is always £100
  callback_at timestamptz,
  objection text check (objection in ('price', 'timing', 'trust', 'partner', 'none')),
  trade text check (trade in ('tree_surgeon', 'roofer', 'landscaper')),
  notes text,
  logged_at timestamptz,
  logged_by uuid references public.staff (id),
  missed_task_at timestamptz,                                -- when the "callback missed" task was made in GoHighLevel
  close_id uuid references public.closes (id) on delete set null,   -- the deal on Deals & cash, for Closed / Reserve
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists setter_calls_when_idx on public.setter_calls (staff_id, call_at desc);
create index if not exists setter_calls_contact_idx on public.setter_calls (ghl_contact_id);

alter table public.setter_calls enable row level security;
-- The setter sees their own calls; Harry and managers see all. Writes go through the portal's server.
drop policy if exists "Own or manager reads setter calls" on public.setter_calls;
create policy "Own or manager reads setter calls" on public.setter_calls for select to authenticated
  using (public.is_manager_or_admin() or staff_id = public.my_staff_id());

-- Every 5 minutes the database asks the portal to: pull the calendar, raise "callback missed" tasks,
-- and add new WhatsApp leads to the WhatsApp Pipeline. The key is read from the saved GoHighLevel
-- settings at run time, so no secret is written here.
select cron.unschedule(jobid) from cron.job where jobname = 'setter-calls-sync';
select cron.schedule(
  'setter-calls-sync',
  '*/5 * * * *',
  $$select net.http_post(
      url := 'https://team.apex-leads.co.uk/api/cron/setter-calls?key=' || (select config->>'webhook_key' from public.integrations where provider = 'ghl'),
      body := '{}'::jsonb,
      timeout_milliseconds := 25000
    )$$
);
