-- Lets Harry switch on a setter's view of their OWN KPI card (never another setter's).
alter table public.staff add column if not exists sees_own_kpis boolean not null default false;
-- Harry, 1 Dec 2026: Wisdom gets access to his own setter KPIs so he can work on them.
update public.staff set sees_own_kpis = true where full_name = 'Wisdom Tambula' and role = 'setter';
