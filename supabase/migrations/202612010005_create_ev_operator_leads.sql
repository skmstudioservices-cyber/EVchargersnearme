-- Operator claim and enquiry leads. Separate from ev_charger_reports because a
-- lead is commercial intent, not a data correction, and must never be published
-- on the map.
create table if not exists public.ev_operator_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  station_or_network text not null check (char_length(btrim(station_or_network)) between 2 and 120),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  contact_email text not null check (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(contact_email) <= 160),
  note text null check (note is null or char_length(note) <= 1000),
  source_url text null check (source_url is null or (source_url like 'https://%' and char_length(source_url) <= 500)),
  status text not null default 'new' check (status in ('new','contacted','won','lost','spam')),
  handled_by uuid null references auth.users(id) on delete set null
);

alter table public.ev_operator_leads enable row level security;

-- Anyone may submit a lead; nobody anonymous may read one back.
grant insert on table public.ev_operator_leads to anon, authenticated;
grant select, update on table public.ev_operator_leads to authenticated;

create policy ev_operator_leads_public_insert on public.ev_operator_leads
  for insert to anon, authenticated with check (status = 'new');

create policy ev_operator_leads_super_admin_read on public.ev_operator_leads
  for select to authenticated using (public.is_super_admin());

create policy ev_operator_leads_super_admin_update on public.ev_operator_leads
  for update to authenticated using (public.is_super_admin());
