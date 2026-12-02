alter table public.ev_station_observations
  add column if not exists rate_limit_hash text null;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='ev_station_observations_rate_limit_hash_check'
      and conrelid='public.ev_station_observations'::regclass
  ) then
    alter table public.ev_station_observations
      add constraint ev_station_observations_rate_limit_hash_check
      check (rate_limit_hash is null or rate_limit_hash ~ '^[0-9a-f]{64}$');
  end if;
end
$$;
create index if not exists ev_station_observations_rate_limit_idx
  on public.ev_station_observations(rate_limit_hash, created_at desc);
