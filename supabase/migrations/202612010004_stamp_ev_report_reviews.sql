create or replace function public.stamp_ev_charger_report_review()
returns trigger language plpgsql security definer set search_path=public,auth
as $$
begin
  if new.status is distinct from old.status and new.status in ('approved','rejected','needs_info') then
    new.reviewed_at=now();
    new.reviewed_by=auth.uid();
  elsif new.status='pending' then
    new.reviewed_at=null;
    new.reviewed_by=null;
    new.review_note=null;
  end if;
  return new;
end;
$$;
drop trigger if exists stamp_ev_charger_report_review on public.ev_charger_reports;
create trigger stamp_ev_charger_report_review before update on public.ev_charger_reports
for each row execute function public.stamp_ev_charger_report_review();
revoke all on function public.stamp_ev_charger_report_review() from public,anon,authenticated;
