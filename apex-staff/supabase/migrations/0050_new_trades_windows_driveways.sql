-- DRAFT (17 Dec 2026): new trades Windows & doors and Driveways & patios. NOT applied to the live database:
-- Harry checks the whole new-trades change before go-live. Apply with the code, not before (old code would
-- still work, but nothing writes the new values until the new code is live).
alter table public.territory_areas drop constraint if exists territory_areas_trade_check;
alter table public.territory_areas add constraint territory_areas_trade_check
  check (trade in ('tree_surgery', 'roofing', 'landscaping', 'windows_doors', 'driveways_patios', 'other'));

alter table public.setter_calls drop constraint if exists setter_calls_trade_check;
alter table public.setter_calls add constraint setter_calls_trade_check
  check (trade in ('tree_surgeon', 'roofer', 'landscaper', 'windows_doors', 'driveways_patios'));
