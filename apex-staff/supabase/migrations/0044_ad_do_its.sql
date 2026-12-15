-- "Do it" on the Ad tracker: Harry confirms a recommendation, it goes to the AI ad team as an order
-- (the same route as a Yes/No answer on the Questions page) and is tracked here so the button can
-- show Queued, Done or the error, and so every click is logged with who and when.
create table if not exists public.ad_do_its (
  id bigint generated always as identity primary key,
  client_name text not null,
  ad_id text,
  ad_name text,
  action text not null check (action in ('pause', 'resume', 'swap', 'budget')),
  summary text not null,                -- exactly what Harry confirmed, e.g. "Pause A3 voiceover"
  detail jsonb not null default '{}'::jsonb,   -- evidence shown in the confirm box, old and new daily spend
  order_id bigint references public.harry_orders (id) on delete set null,
  undo_of bigint references public.ad_do_its (id) on delete set null,
  requested_by uuid references public.staff (id),
  created_at timestamptz not null default now()
);
create index if not exists ad_do_its_client_idx on public.ad_do_its (client_name, created_at desc);
alter table public.ad_do_its enable row level security;
drop policy if exists "Managers read ad do-its" on public.ad_do_its;
create policy "Managers read ad do-its" on public.ad_do_its for select to authenticated using (public.is_manager_or_admin());
