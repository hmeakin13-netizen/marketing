-- When to move money (28 Dec 2026): the owner's dated list of what to move between the business accounts.
-- Admin only, like staff_pay. The rows are added from the database, never from this file.
create table if not exists public.money_moves (
  id uuid primary key default gen_random_uuid(),
  due_on date not null,
  sort integer not null default 0,        -- order within a day
  kind text not null default 'move' check (kind in ('setup', 'money_in', 'keep', 'pay_me', 'move')),
  step text not null,                     -- what to do, in plain words
  amount numeric(10, 2) check (amount >= 0),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists money_moves_due on public.money_moves (due_on, sort);
alter table public.money_moves enable row level security;
drop policy if exists "admin only money moves" on public.money_moves;
create policy "admin only money moves" on public.money_moves for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.money_moves from anon;
