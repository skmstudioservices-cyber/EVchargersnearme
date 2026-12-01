create or replace function public.current_profile_role()
returns text language sql stable security definer set search_path=public,auth
as $$ select p.role from public.profiles p where p.id=auth.uid() limit 1; $$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path=public,auth
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='super_admin'); $$;

create or replace function public.prevent_client_profile_role_change()
returns trigger language plpgsql security definer set search_path=public,auth
as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' and new.role is distinct from old.role then
    raise exception 'Profile roles are managed by the server administrator';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before update on public.profiles
for each row execute function public.prevent_client_profile_role_change();

alter table public.profiles alter column role set default 'visitor';
alter table public.profiles enable row level security;
revoke all on table public.profiles from public,anon,authenticated;
grant select,insert,update on table public.profiles to authenticated;

revoke all on function public.current_profile_role() from public,anon;
revoke all on function public.is_super_admin() from public,anon;
revoke all on function public.prevent_client_profile_role_change() from public,anon;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.is_super_admin() to authenticated;

drop policy if exists own_profile_insert on public.profiles;
create policy own_profile_insert on public.profiles for insert to authenticated
with check(auth.uid()=id and role='visitor');

drop policy if exists own_profile_update on public.profiles;
create policy own_profile_update on public.profiles for update to authenticated
using(auth.uid()=id)
with check(auth.uid()=id and role=public.current_profile_role());

drop policy if exists profiles_owner_read on public.profiles;
create policy profiles_owner_read on public.profiles for select to authenticated
using(public.is_super_admin());

drop policy if exists ev_charger_reports_super_admin_read on public.ev_charger_reports;
create policy ev_charger_reports_super_admin_read on public.ev_charger_reports for select to authenticated
using(public.is_super_admin());

drop policy if exists ev_charger_reports_super_admin_update on public.ev_charger_reports;
create policy ev_charger_reports_super_admin_update on public.ev_charger_reports for update to authenticated
using(public.is_super_admin())
with check(public.is_super_admin());
