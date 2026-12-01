create table if not exists public.ev_charger_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  report_type text not null check (report_type in ('new_station','status_issue','location_issue','details_correction')),
  charger_name text not null check (char_length(btrim(charger_name)) between 3 and 120),
  operator text null check (operator is null or char_length(operator) <= 120),
  lat double precision not null check (lat between 6 and 38),
  lon double precision not null check (lon between 68 and 98),
  city_slug text not null check (city_slug ~ '^[a-z0-9-]{2,60}$'),
  address text null check (address is null or char_length(address) <= 240),
  connector_types text[] not null default '{}',
  power_kw numeric(7,2) null check (power_kw is null or power_kw between 1 and 1000),
  opening_hours text null check (opening_hours is null or char_length(opening_hours) <= 160),
  access_info text null check (access_info is null or char_length(access_info) <= 160),
  source_url text null check (source_url is null or (source_url like 'https://%' and char_length(source_url) <= 500)),
  digipin text null check (digipin is null or char_length(digipin) <= 20),
  note text null check (note is null or char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected','needs_info')),
  reviewed_at timestamptz null,
  reviewed_by uuid null references auth.users(id) on delete set null,
  review_note text null check (review_note is null or char_length(review_note) <= 500)
);
create index if not exists ev_charger_reports_status_created_idx on public.ev_charger_reports(status,created_at desc);
create index if not exists ev_charger_reports_city_status_idx on public.ev_charger_reports(city_slug,status);
alter table public.ev_charger_reports enable row level security;
revoke all on table public.ev_charger_reports from anon, authenticated;
grant insert on table public.ev_charger_reports to anon, authenticated;
grant select, update on table public.ev_charger_reports to authenticated;
drop policy if exists ev_charger_reports_public_pending_insert on public.ev_charger_reports;
create policy ev_charger_reports_public_pending_insert on public.ev_charger_reports for insert to anon, authenticated
with check (status='pending' and reviewed_at is null and reviewed_by is null and review_note is null and lat between 6 and 38 and lon between 68 and 98 and char_length(btrim(charger_name)) between 3 and 120 and (source_url is null or source_url like 'https://%'));
drop policy if exists ev_charger_reports_super_admin_read on public.ev_charger_reports;
create policy ev_charger_reports_super_admin_read on public.ev_charger_reports for select to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='super_admin'));
drop policy if exists ev_charger_reports_super_admin_update on public.ev_charger_reports;
create policy ev_charger_reports_super_admin_update on public.ev_charger_reports for update to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='super_admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='super_admin'));
comment on table public.ev_charger_reports is 'Community-submitted EV charger reports. Public submissions stay pending until a super_admin approves them; anonymous reads are disabled.';
