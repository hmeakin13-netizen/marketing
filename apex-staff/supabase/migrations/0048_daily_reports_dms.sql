-- End of day report: Wisdom messages people (WhatsApp, Instagram, Facebook) as well as ringing them.
-- A rough count of DMs sent that day sits next to dials.
alter table public.daily_reports add column if not exists dms integer not null default 0 check (dms >= 0);
