-- Keep only the ten most recent synchronized operations and audit events.
-- Current materialized records are never pruned by this policy.
create or replace function public.hesab_prune_history()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.hesab_change_events e
  where e.operation_id not in (
    select r.operation_id
    from public.hesab_operation_receipts r
    order by r.created_at desc, r.operation_id desc
    limit 10
  );

  delete from public.hesab_operation_receipts r
  where r.operation_id not in (
    select keep.operation_id
    from (
      select operation_id
      from public.hesab_operation_receipts
      order by created_at desc, operation_id desc
      limit 10
    ) keep
  );

  delete from public.hesab_audit_events a
  where a.audit_id not in (
    select keep.audit_id
    from (
      select audit_id
      from public.hesab_audit_events
      order by audit_id desc
      limit 10
    ) keep
  );
end;
$$;

revoke all on function public.hesab_prune_history() from public, anon, authenticated;
grant execute on function public.hesab_prune_history() to service_role;

create or replace function public.hesab_prune_after_operation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.hesab_prune_history();
  return new;
end;
$$;

revoke all on function public.hesab_prune_after_operation() from public, anon, authenticated;

drop trigger if exists hesab_keep_ten_operations on public.hesab_operation_receipts;
create trigger hesab_keep_ten_operations
after insert on public.hesab_operation_receipts
for each row execute function public.hesab_prune_after_operation();

-- Audit events are diagnostic history, not accounting source data.
create or replace function public.hesab_prune_audit_events()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.hesab_audit_events
  where audit_id not in (
    select audit_id from public.hesab_audit_events
    order by audit_id desc limit 10
  );
  return new;
end;
$$;

revoke all on function public.hesab_prune_audit_events() from public, anon, authenticated;

drop trigger if exists hesab_keep_ten_audit_events on public.hesab_audit_events;
create trigger hesab_keep_ten_audit_events
after insert on public.hesab_audit_events
for each row execute function public.hesab_prune_audit_events();
