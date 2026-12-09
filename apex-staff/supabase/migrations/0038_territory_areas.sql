-- Territories page: a territory is one or more circles (centre + radius in km, the way Meta ad
-- targeting works) and/or hand-drawn shapes. One firm per trade per area.
-- Nothing is deleted or changed: the old public.territories table (one postcode circle per retainer,
-- written by the Clients pages) is left exactly as it is. The page shows those old circles as
-- "not confirmed" until the client has a row here.
create table if not exists public.territory_areas (
  id uuid primary key default gen_random_uuid(),
  client_name text not null,                    -- the firm (a client, or a prospect on a sales call)
  profile_client text references public.ad_client_profiles (client_name) on update cascade on delete set null,
  trade text not null check (trade in ('tree_surgery', 'roofing', 'landscaping', 'other')),
  status text not null default 'proposed' check (status in ('active', 'reserved', 'proposed')),
  reserved_until date,                          -- a reservation lapses after this day
  legacy boolean not null default false,        -- signed before the 250,000 minimum: exempt from it
  circles jsonb not null default '[]'::jsonb check (jsonb_typeof(circles) = 'array' and jsonb_array_length(circles) <= 12),
                                                -- [{ "label": "Leeds", "lat": 53.8, "lng": -1.55, "radius_km": 12, "population": 412000 }]
  polygons jsonb not null default '[]'::jsonb check (jsonb_typeof(polygons) = 'array' and jsonb_array_length(polygons) <= 6),
                                                -- hand-drawn shapes: [{ "label": "Shape", "points": [[lng, lat], ...], "population": 300000 }]
  constraint territory_areas_has_shape check (jsonb_array_length(circles) + jsonb_array_length(polygons) >= 1),
  population integer,                           -- people inside the shapes, each counted once (Census 2021/2022)
  notes text,
  created_by uuid references public.staff (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists territory_areas_trade_idx on public.territory_areas (trade, status);

alter table public.territory_areas enable row level security;
-- All staff can see the map (no pay data here). Only the admin writes directly; setters, closers and
-- managers can add a proposed or short reserved area through the portal's server, which checks who
-- they are and refuses an area that cuts into one already taken in the same trade.
drop policy if exists "Staff read territory areas" on public.territory_areas;
create policy "Staff read territory areas" on public.territory_areas for select to authenticated using (public.is_staff());
drop policy if exists "Admin writes territory areas" on public.territory_areas;
create policy "Admin writes territory areas" on public.territory_areas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
