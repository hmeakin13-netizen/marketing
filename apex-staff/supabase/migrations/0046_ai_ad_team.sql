-- AI Ad Team ("the agent army"): five rulebook-driven agents that compete for points.
-- Each weekday a scheduled run writes decision cards here; Harry approves, rejects or asks why on the
-- portal; approved cards go to the Ad Operator as an order; the Friday scorer adds points.
-- Rules live in the claude.ai "Apex leads" project: claude/meta-ads-rulebook.md and claude/ad-agent-prompts.md.

create table if not exists public.army_agents (
  key text primary key,
  num integer not null,
  name text not null,
  question text not null,
  icon text not null default '🤖',
  sort integer not null default 100
);

create table if not exists public.army_runs (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default now(),
  tracking jsonb not null default '{}'::jsonb,   -- {"Sovereign": "GREEN", ...}
  summary text,
  cards integer not null default 0,
  at_risk numeric not null default 0
);

create table if not exists public.army_cards (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  run_id bigint references public.army_runs (id) on delete set null,
  agent_key text not null references public.army_agents (key),
  rank integer,
  client_name text not null,
  ad_ref text,                 -- ad / ad set name (+ id)
  title text not null,         -- one line, the action
  at_risk numeric not null default 0,   -- £ over the next 7 days if nothing changes
  rule_id text,
  rule_quote text,
  evidence text,
  fix text,
  judged_by text,
  judge_after date,
  confidence text not null default 'MEDIUM' check (confidence in ('HIGH', 'MEDIUM', 'LOW', 'WATCH')),
  stake integer not null default 30,    -- HIGH 50 / MEDIUM 30 / LOW 10 / WATCH 0
  status text not null default 'proposed'
    check (status in ('proposed', 'asked', 'approved', 'rejected', 'done', 'failed', 'hit', 'miss', 'withdrawn')),
  why_answer text,
  decided_at timestamptz,
  decided_by uuid references public.staff (id),
  order_id bigint references public.harry_orders (id) on delete set null,
  result text
);
create index if not exists army_cards_status_idx on public.army_cards (status, created_at desc);

create table if not exists public.army_points (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  agent_key text not null references public.army_agents (key),
  card_id bigint references public.army_cards (id) on delete set null,
  points integer not null,
  reason text not null
);
create index if not exists army_points_agent_idx on public.army_points (agent_key, created_at desc);

-- Each agent's memory: written by the scorer after every miss, read by the agent before every run.
create table if not exists public.army_lessons (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  agent_key text not null references public.army_agents (key),
  lesson text not null,
  card_id bigint references public.army_cards (id) on delete set null
);

create table if not exists public.army_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.army_agents enable row level security;
alter table public.army_runs enable row level security;
alter table public.army_cards enable row level security;
alter table public.army_points enable row level security;
alter table public.army_lessons enable row level security;
alter table public.army_settings enable row level security;
create policy "Managers read army agents" on public.army_agents for select to authenticated using (public.is_manager_or_admin());
create policy "Managers read army runs" on public.army_runs for select to authenticated using (public.is_manager_or_admin());
create policy "Managers read army cards" on public.army_cards for select to authenticated using (public.is_manager_or_admin());
create policy "Managers read army points" on public.army_points for select to authenticated using (public.is_manager_or_admin());
create policy "Managers read army lessons" on public.army_lessons for select to authenticated using (public.is_manager_or_admin());
create policy "Managers read army settings" on public.army_settings for select to authenticated using (public.is_manager_or_admin());

insert into public.army_agents (key, num, name, question, icon, sort) values
  ('tracking', 1, 'Tracking', 'Is the data telling the truth?', '📡', 10),
  ('budget', 2, 'Structure & Budget', 'Is every pound bid well?', '💷', 20),
  ('audience', 3, 'Audience', 'Are we reaching buyers?', '🎯', 30),
  ('creative', 4, 'Creative', 'Do the ads earn the click?', '🎨', 40),
  ('quality', 5, 'Lead Quality', 'Do leads become booked visits?', '📞', 50)
on conflict (key) do nothing;

insert into public.army_settings (key, value) values
  ('rulebook_version', 'v1.2 · 16 Dec 2026'),
  ('next_review', 'Fri 18 Dec, 4pm'),
  ('next_retrain', 'Picked by Friday''s scores')
on conflict (key) do nothing;
