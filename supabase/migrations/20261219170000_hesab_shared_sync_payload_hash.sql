-- Bind every shared-sync idempotency key to its canonical JSON payload.
-- jsonb::text normalizes object-key ordering while preserving array order.
alter table public.hesab_operation_receipts
  add column if not exists payload_hash text;

create index if not exists hesab_operation_receipts_device_created_idx
  on public.hesab_operation_receipts (device_id, created_at desc);

create or replace function public.hesab_apply_record_batch(
  p_device_id text,
  p_operation_id uuid,
  p_changes jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_change jsonb;
  v_key text;
  v_expected bigint;
  v_actual bigint;
  v_new_version bigint;
  v_deleted boolean;
  v_result jsonb := '[]'::jsonb;
  v_existing jsonb;
  v_existing_hash text;
  v_payload_hash text;
begin
  if p_device_id not in ('mehran_mobile','ehsan_mobile','shop_laptop') then raise exception 'Unknown device'; end if;
  if not exists (select 1 from public.hesab_devices where device_id = p_device_id and active) then raise exception 'Device is inactive'; end if;
  if p_operation_id is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) < 1 or jsonb_array_length(p_changes) > 100 then raise exception 'Invalid batch'; end if;

  -- Hash the normalized JSONB payload. Object key order is canonicalized by
  -- PostgreSQL JSONB; array order remains significant.
  v_payload_hash := encode(extensions.digest(convert_to(p_changes::text, 'UTF8'), 'sha256'), 'hex');

  -- Serialize concurrent requests sharing the same idempotency key.
  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text, 1));

  if exists (select 1 from public.hesab_operation_receipts where operation_id = p_operation_id and device_id <> p_device_id) then
    raise exception 'Operation ID belongs to another device';
  end if;

  select result, payload_hash into v_existing, v_existing_hash
  from public.hesab_operation_receipts
  where operation_id = p_operation_id and device_id = p_device_id;
  if found then
    if v_existing_hash is null then
      raise exception 'Legacy operation receipt has no payload hash; submit this batch with a new operation ID';
    end if;
    if v_existing_hash <> v_payload_hash then
      raise exception 'Idempotency key reused with a different payload';
    end if;
    return v_existing;
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) order by value->>'record_key'
  loop
    v_key := v_change->>'record_key';
    if v_key is null or v_key not in (
      'journals','invoices','cheques','assets','inventory','movements','bankTxs','auditLogs','notifications',
      'company','invoiceSettings','currencies','filterPresets','parties','costCenters','accounts','employees',
      'importDossiers','voucherTemplates','pettyCash','recurringVouchers','bankLoans','dyeLots','warehouseSlips',
      'bomFormulas','installments','pinnedInvoices','lockedFiscalYears','purchaseOrders','fifoLayers','subcontractJobs'
    ) then raise exception 'Unsupported record key'; end if;
    if (select count(*) from jsonb_array_elements(p_changes) x where x.value->>'record_key' = v_key) <> 1 then raise exception 'Duplicate record key in batch'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  end loop;

  for v_change in select value from jsonb_array_elements(p_changes)
  loop
    v_key := v_change->>'record_key';
    v_expected := coalesce((v_change->>'expected_version')::bigint, 0);
    select version into v_actual from public.hesab_records where record_key = v_key;
    v_actual := coalesce(v_actual, 0);
    if v_actual <> v_expected then
      return jsonb_build_object('status','conflict','record_key',v_key,'expected_version',v_expected,'actual_version',v_actual);
    end if;
  end loop;

  for v_change in select value from jsonb_array_elements(p_changes)
  loop
    v_key := v_change->>'record_key';
    v_expected := coalesce((v_change->>'expected_version')::bigint, 0);
    v_deleted := coalesce((v_change->>'deleted')::boolean, false);
    v_new_version := v_expected + 1;
    insert into public.hesab_records(record_key,record_data,version,updated_by_device,updated_at,deleted_at)
    values(v_key,coalesce(v_change->'data','null'::jsonb),v_new_version,p_device_id,now(),case when v_deleted then now() else null end)
    on conflict(record_key) do update set record_data=excluded.record_data,version=excluded.version,updated_by_device=excluded.updated_by_device,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at;
    insert into public.hesab_change_events(operation_id,record_key,record_version,device_id,event_type,record_data)
    values(p_operation_id,v_key,v_new_version,p_device_id,case when v_deleted then 'delete' else 'upsert' end,coalesce(v_change->'data','null'::jsonb));
    v_result := v_result || jsonb_build_array(jsonb_build_object('record_key',v_key,'version',v_new_version));
  end loop;

  v_result := jsonb_build_object('status','applied','operation_id',p_operation_id,'records',v_result);
  insert into public.hesab_operation_receipts(operation_id,device_id,result,payload_hash)
  values(p_operation_id,p_device_id,v_result,v_payload_hash);
  return v_result;
end;
$$;

-- Keep receipts indefinitely for retry safety. Prune only the event stream;
-- current materialized records and idempotency receipts remain intact.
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

  delete from public.hesab_audit_events a
  where a.audit_id not in (
    select keep.audit_id
    from (
      select audit_id from public.hesab_audit_events
      order by audit_id desc limit 10
    ) keep
  );
end;
$$;

revoke all on function public.hesab_apply_record_batch(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.hesab_apply_record_batch(text, uuid, jsonb) to service_role;
revoke all on function public.hesab_prune_history() from public, anon, authenticated;
grant execute on function public.hesab_prune_history() to service_role;
