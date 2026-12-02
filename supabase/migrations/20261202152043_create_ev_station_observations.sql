create table if not exists public.ev_station_observations (
  id uuid primary key default gen_random_uuid(),
  place_key text not null check (
    place_key ~ '^(node|way|relation)/[1-9][0-9]{0,19}$'
    or place_key ~ '^community/[0-9a-fA-F-]{36}$'
  ),
  place_name text not null check (char_length(btrim(place_name)) between 2 and 120),
  city_slug text null check (city_slug is null or city_slug ~ '^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$'),
  attribute text not null check (attribute in (
    'charger_status','availability','access','cleanliness','soap',
    'drinking_water','restroom','lighting','security'
  )),
  value text not null,
  reporter_hash text not null check (reporter_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  report_day date not null default ((now() at time zone 'utc')::date),
  constraint ev_station_observations_value_check check (
    (attribute = 'charger_status' and value in ('working','not_working','partially_working'))
    or (attribute = 'availability' and value in ('available','occupied','queue'))
    or (attribute = 'access' and value in ('open','restricted','closed'))
    or (attribute = 'cleanliness' and value in ('clean','average','dirty','not_applicable'))
    or (attribute in ('soap','drinking_water','restroom') and value in ('available','unavailable','not_applicable'))
    or (attribute = 'lighting' and value in ('good','poor'))
    or (attribute = 'security' and value in ('feels_safe','concern'))
  ),
  constraint ev_station_observations_one_daily_report
    unique (place_key, attribute, reporter_hash, report_day)
);
create index if not exists ev_station_observations_place_recent_idx
  on public.ev_station_observations (place_key, created_at desc);
create index if not exists ev_station_observations_recent_idx
  on public.ev_station_observations (created_at desc);
alter table public.ev_station_observations enable row level security;
revoke all on table public.ev_station_observations from public, anon, authenticated;
grant select, insert on table public.ev_station_observations to service_role;
comment on table public.ev_station_observations is
  'Anonymous community condition observations for an existing EV charger place. Public clients access only the aggregate Edge Function; raw reporter hashes are never exposed. One report per contributor, place, attribute and UTC day.';
