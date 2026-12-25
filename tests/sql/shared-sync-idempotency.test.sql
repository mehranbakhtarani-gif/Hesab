-- Disposable PostgreSQL integration test for the shared-sync payload-hash migration.
-- Run with: psql -v ON_ERROR_STOP=1 -f tests/sql/shared-sync-idempotency.test.sql

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.hesab_devices (
  device_id text primary key,
  active boolean not null default true,
  enrolled_at timestamptz,
  last_seen_at timestamptz
);
insert into public.hesab_devices(device_id, active) values
  ('mehran_mobile', true), ('ehsan_mobile', true), ('shop_laptop', true);

create table public.hesab_device_sessions (
  session_id uuid primary key,
  device_id text not null references public.hesab_devices(device_id),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table public.hesab_records (
  record_key text primary key,
  record_data jsonb not null,
  version bigint not null default 1,
  updated_by_device text not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint hesab_records_record_key_check check (record_key in (
    'journals','invoices','cheques','assets','inventory','movements','bankTxs',
    'auditLogs','notifications','company','invoiceSettings','currencies',
    'filterPresets','parties','costCenters','accounts','employees','importDossiers',
    'voucherTemplates','pettyCash','recurringVouchers','bankLoans','dyeLots',
    'warehouseSlips','bomFormulas','installments','pinnedInvoices','lockedFiscalYears'
  ))
);

create table public.hesab_operation_receipts (
  operation_id uuid primary key,
  device_id text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table public.hesab_change_events (
  event_id bigint generated always as identity primary key,
  operation_id uuid not null,
  record_key text not null,
  record_version bigint not null,
  device_id text not null,
  event_type text not null,
  record_data jsonb not null,
  created_at timestamptz not null default now()
);

create table public.hesab_audit_events (
  audit_id bigint generated always as identity primary key,
  device_id text not null,
  action text not null,
  entity_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

\ir ../../supabase/migrations/20261219170000_hesab_shared_sync_payload_hash.sql
\ir ../../supabase/migrations/20261219173000_hesab_shared_record_key_allowlist.sql
\ir ../../supabase/migrations/20261219180000_hesab_atomic_shared_snapshot.sql
\ir ../../supabase/migrations/20261219183000_hesab_atomic_device_session.sql
\ir ../../supabase/migrations/20261219190000_hesab_order_shared_event_commits.sql
\\ir ../../supabase/migrations/20261225023000_hesab_exclude_device_local_pinned_invoices.sql

do $$
declare
  v_result jsonb;
  v_failed boolean;
  v_id uuid := '11111111-1111-4111-8111-111111111111';
  v_legacy_id uuid := '22222222-2222-4222-8222-222222222222';
begin
  v_result := public.hesab_apply_record_batch(
    'mehran_mobile', v_id,
    '[{"record_key":"journals","expected_version":0,"data":{"id":"journal-1","amount":100}}]'::jsonb
  );
  if v_result->>'status' <> 'applied' then raise exception 'first apply did not succeed'; end if;
  if (select version from public.hesab_records where record_key='journals') <> 1 then
    raise exception 'first apply did not write version 1';
  end if;

  v_result := public.hesab_apply_record_batch(
    'mehran_mobile', v_id,
    '[{"data":{"amount":100,"id":"journal-1"},"expected_version":0,"record_key":"journals"}]'::jsonb
  );
  if v_result->>'status' <> 'applied' then raise exception 'identical retry did not return applied result'; end if;
  if (select count(*) from public.hesab_change_events where operation_id=v_id) <> 1 then
    raise exception 'identical retry duplicated change events';
  end if;

  v_failed := false;
  begin
    perform public.hesab_apply_record_batch(
      'mehran_mobile', v_id,
      '[{"record_key":"journals","expected_version":0,"data":{"id":"journal-1","amount":999}}]'::jsonb
    );
  exception when others then
    v_failed := sqlerrm = 'HESAB_IDEMPOTENCY_KEY_REUSED';
  end;
  if not v_failed then raise exception 'different payload was not rejected with the expected code'; end if;

  v_failed := false;
  begin
    perform public.hesab_apply_record_batch(
      'ehsan_mobile', v_id,
      '[{"record_key":"journals","expected_version":0,"data":{"id":"journal-1","amount":100}}]'::jsonb
    );
  exception when others then
    v_failed := sqlerrm = 'HESAB_OPERATION_DEVICE_MISMATCH';
  end;
  if not v_failed then raise exception 'cross-device replay was not rejected'; end if;

  insert into public.hesab_operation_receipts(operation_id, device_id, result)
  values (v_legacy_id, 'mehran_mobile', '{"status":"applied"}'::jsonb);
  v_failed := false;
  begin
    perform public.hesab_apply_record_batch(
      'mehran_mobile', v_legacy_id,
      '[{"record_key":"accounts","expected_version":0,"data":{"id":"account-1"}}]'::jsonb
    );
  exception when others then
    v_failed := sqlerrm = 'HESAB_LEGACY_RECEIPT_UNVERIFIABLE';
  end;
  if not v_failed then raise exception 'legacy receipt was not rejected safely'; end if;

  perform public.hesab_apply_record_batch(
    'mehran_mobile', '33333333-3333-4333-8333-333333333333',
    '[{"record_key":"purchaseOrders","expected_version":0,"data":{"id":"po-1"}}]'::jsonb
  );
  perform public.hesab_apply_record_batch(
    'mehran_mobile', '44444444-4444-4444-8444-444444444444',
    '[{"record_key":"fifoLayers","expected_version":0,"data":{"id":"fifo-1"}}]'::jsonb
  );
  v_failed := false;
  begin
    perform public.hesab_apply_record_batch(
      'mehran_mobile', '66666666-6666-4666-8666-666666666666',
      '[{"record_key":"pinnedInvoices","expected_version":0,"data":["invoice-1"]}]'::jsonb
    );
  exception when others then
    v_failed := sqlerrm = 'Unsupported record key';
  end;
  if not v_failed then raise exception 'device-local pinnedInvoices was accepted by the shared sync RPC'; end if;

  perform public.hesab_apply_record_batch(
    'mehran_mobile', '55555555-5555-4555-8555-555555555555',
    '[{"record_key":"subcontractJobs","expected_version":0,"data":{"id":"job-1"}}]'::jsonb
  );
  if (select count(*) from public.hesab_records where record_key in ('purchaseOrders','fifoLayers','subcontractJobs')) <> 3 then
    raise exception 'new shared record keys were not persisted';
  end if;

  insert into public.hesab_operation_receipts(operation_id, device_id, result, payload_hash)
  select gen_random_uuid(), 'shop_laptop', '{"status":"applied"}'::jsonb, repeat('a',64)
  from generate_series(1,12);
  perform public.hesab_prune_history();
  if (select count(*) from public.hesab_operation_receipts) <> 17 then
    raise exception 'history pruning deleted durable operation receipts';
  end if;

  if (public.hesab_shared_snapshot()->>'latest_event_id')::bigint <>
     (select max(event_id) from public.hesab_change_events) then
    raise exception 'atomic snapshot cursor does not match the event stream';
  end if;
  if jsonb_array_length(public.hesab_shared_snapshot()->'records') <>
     (select count(*) from public.hesab_records) then
    raise exception 'atomic snapshot record set is incomplete';
  end if;

  if not public.hesab_create_device_session(
    'mehran_mobile', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', repeat('a',64),
    now() + interval '30 days'
  ) then raise exception 'first device session creation failed'; end if;
  if not public.hesab_create_device_session(
    'mehran_mobile', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', repeat('b',64),
    now() + interval '30 days'
  ) then raise exception 'replacement device session creation failed'; end if;
  if (select count(*) from public.hesab_device_sessions
      where device_id = 'mehran_mobile' and revoked_at is null) <> 1 then
    raise exception 'device session replacement left multiple active sessions';
  end if;
  if (select session_id from public.hesab_device_sessions
      where device_id = 'mehran_mobile' and revoked_at is null) <>
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid then
    raise exception 'newest device session is not the active session';
  end if;
  if (select count(*) from public.hesab_audit_events
      where device_id = 'mehran_mobile' and action = 'session_created') <> 2 then
    raise exception 'session creation audit events missing';
  end if;

  raise notice 'PASS: idempotency, record allowlist, durable receipts, atomic snapshot, atomic sessions, ordered event commits';
end $$;
