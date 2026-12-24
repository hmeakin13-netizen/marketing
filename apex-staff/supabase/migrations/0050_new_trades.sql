-- New trades: windows & doors, driveways & patios, fencing. Only widens the allowed values, so the
-- portal that is already live keeps working whether or not the new code has shipped.
alter table public.territory_areas drop constraint if exists territory_areas_trade_check;
alter table public.territory_areas add constraint territory_areas_trade_check
  check (trade in ('tree_surgery', 'roofing', 'landscaping', 'fencing', 'windows_doors', 'driveways_patios', 'other'));

alter table public.setter_calls drop constraint if exists setter_calls_trade_check;
alter table public.setter_calls add constraint setter_calls_trade_check
  check (trade in ('tree_surgeon', 'roofer', 'landscaper', 'fencing', 'windows_doors', 'driveways_patios'));
