-- Return materialized records and their event cursor from one MVCC snapshot.
-- A single SQL statement prevents a concurrent apply from being skipped during bootstrap/reset.
create or replace function public.hesab_shared_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'records', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.record_key)
      from public.hesab_records r
    ), '[]'::jsonb),
    'latest_event_id', coalesce((
      select max(e.event_id) from public.hesab_change_events e
    ), 0)
  );
$$;

revoke all on function public.hesab_shared_snapshot() from public, anon, authenticated;
grant execute on function public.hesab_shared_snapshot() to service_role;
