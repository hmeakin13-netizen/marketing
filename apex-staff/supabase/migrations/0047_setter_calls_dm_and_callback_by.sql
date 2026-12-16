-- Wisdom's call tracker, 16 Dec 2026:
--  * dm_sent_at: he messaged them first and is waiting for a reply. Not a no-show, so it stays out of the
--    show rate until he logs what happened.
--  * callback_by: who rings whom on a callback. 'us' = Wisdom rings them; 'them' = they said they'll ring us.
alter table public.setter_calls
  add column if not exists dm_sent_at timestamptz,
  add column if not exists callback_by text check (callback_by in ('us', 'them'));
