-- Reconstruct legacy idempotency hashes only when the immutable event stream
-- exactly matches the receipt's record keys, versions and original order.
-- The client serializer sends record_key, expected_version, data, and deleted
-- only when true (see toSharedChange in src/data/localDatabase.ts).
with candidates as (
  select
    r.operation_id,
    r.result,
    jsonb_agg(
      jsonb_build_object(
        'record_key', e.record_key,
        'expected_version', e.record_version - 1,
        'data', e.record_data
      ) || case when e.event_type = 'delete' then jsonb_build_object('deleted', true) else '{}'::jsonb end
      order by e.event_id
    ) as changes,
    count(*) as event_count,
    count(distinct e.record_key) as unique_record_count,
    bool_and(e.event_type in ('upsert', 'delete')) as event_types_valid,
    bool_and(
      e.record_version = (
        select (item.value->>'version')::bigint
        from jsonb_array_elements(r.result->'records') item(value)
        where item.value->>'record_key' = e.record_key
      )
    ) as versions_match,
    array_agg(e.record_key order by e.event_id) as event_keys,
    array(
      select item.value->>'record_key'
      from jsonb_array_elements(r.result->'records') with ordinality item(value, ordinality)
      order by item.ordinality
    ) as result_keys,
    jsonb_array_length(r.result->'records') as result_count
  from public.hesab_operation_receipts r
  join public.hesab_change_events e on e.operation_id = r.operation_id
  where r.payload_hash is null
    and r.result->>'status' = 'applied'
  group by r.operation_id, r.result
),
eligible as (
  select operation_id, changes
  from candidates
  where event_count = result_count
    and unique_record_count = event_count
    and event_types_valid
    and versions_match
    and event_keys = result_keys
)
update public.hesab_operation_receipts receipt
set payload_hash = encode(
  extensions.digest(convert_to(eligible.changes::text, 'UTF8'), 'sha256'),
  'hex'
)
from eligible
where receipt.operation_id = eligible.operation_id
  and receipt.payload_hash is null;

do $$
begin
  if exists (
    select 1 from public.hesab_operation_receipts where payload_hash is null
  ) then
    raise exception 'Some legacy operation receipts could not be reconstructed safely; keep them blocked for manual recovery.';
  end if;
end;
$$;
