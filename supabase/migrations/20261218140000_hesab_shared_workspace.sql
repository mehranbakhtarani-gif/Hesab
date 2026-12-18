-- Shared workspace foundation for the three approved Hesab devices.
create table public.hesab_workspace_config (
  singleton boolean primary key default true check (singleton),
  workspace_name text not null default 'Hesab',
  schema_version integer not null default 1,
  setup_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.hesab_workspace_config (singleton, workspace_name, schema_version, setup_completed)
values (true, 'Hesab', 1, false)
on conflict (singleton) do nothing;

create table public.hesab_devices (
  device_id text primary key check (device_id in ('mehran_mobile', 'ehsan_mobile', 'shop_laptop')),
  device_label text not null,
  platform text check (platform in ('android', 'ios', 'web')),
  active boolean not null default true,
  enrolled_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

insert into public.hesab_devices (device_id, device_label) values
  ('mehran_mobile', 'موبایل مهران'),
  ('ehsan_mobile', 'موبایل احسان'),
  ('shop_laptop', 'لپ‌تاپ مغازه')
on conflict (device_id) do update set device_label = excluded.device_label;

create table public.hesab_device_sessions (
  session_id uuid primary key default gen_random_uuid(),
  device_id text not null references public.hesab_devices(device_id),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table public.hesab_records (
  record_key text primary key check (record_key in (
    'journals','invoices','cheques','assets','inventory','movements','bankTxs',
    'auditLogs','notifications','company','invoiceSettings','currencies',
    'filterPresets','parties','costCenters','accounts','employees','importDossiers',
    'voucherTemplates','pettyCash','recurringVouchers','bankLoans','dyeLots',
    'warehouseSlips','bomFormulas','installments','pinnedInvoices','lockedFiscalYears'
  )),
  record_data jsonb not null,
  version bigint not null default 1 check (version > 0),
  updated_by_device text not null references public.hesab_devices(device_id),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.hesab_operation_receipts (
  operation_id uuid primary key,
  device_id text not null references public.hesab_devices(device_id),
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table public.hesab_change_events (
  event_id bigint generated always as identity primary key,
  operation_id uuid not null,
  record_key text not null,
  record_version bigint not null,
  device_id text not null references public.hesab_devices(device_id),
  event_type text not null check (event_type in ('upsert','delete')),
  record_data jsonb not null,
  created_at timestamptz not null default now()
);

create index hesab_change_events_device_event_idx
  on public.hesab_change_events (device_id, event_id);

create table public.hesab_audit_events (
  audit_id bigint generated always as identity primary key,
  device_id text not null references public.hesab_devices(device_id),
  action text not null,
  entity_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.hesab_sync_cursors (
  device_id text primary key references public.hesab_devices(device_id),
  last_event_id bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table public.hesab_sync_conflicts (
  conflict_id uuid primary key default gen_random_uuid(),
  operation_id uuid not null,
  device_id text not null references public.hesab_devices(device_id),
  record_key text not null,
  expected_version bigint not null,
  actual_version bigint not null,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.hesab_workspace_config enable row level security;
alter table public.hesab_devices enable row level security;
alter table public.hesab_device_sessions enable row level security;
alter table public.hesab_records enable row level security;
alter table public.hesab_operation_receipts enable row level security;
alter table public.hesab_change_events enable row level security;
alter table public.hesab_audit_events enable row level security;
alter table public.hesab_sync_cursors enable row level security;
alter table public.hesab_sync_conflicts enable row level security;

revoke all on public.hesab_workspace_config, public.hesab_devices, public.hesab_device_sessions,
  public.hesab_records, public.hesab_operation_receipts, public.hesab_change_events,
  public.hesab_audit_events, public.hesab_sync_cursors, public.hesab_sync_conflicts
from public, anon, authenticated;

grant all on public.hesab_workspace_config, public.hesab_devices, public.hesab_device_sessions,
  public.hesab_records, public.hesab_operation_receipts, public.hesab_change_events,
  public.hesab_audit_events, public.hesab_sync_cursors, public.hesab_sync_conflicts
to service_role;

grant usage, select on all sequences in schema public to service_role;

create or replace function public.hesab_apply_record_batch(
  p_device_id text,
  p_operation_id uuid,
  p_changes jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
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
begin
  if p_device_id not in ('mehran_mobile','ehsan_mobile','shop_laptop') then
    raise exception 'Unknown device';
  end if;
  if not exists (select 1 from public.hesab_devices where device_id = p_device_id and active) then
    raise exception 'Device is inactive';
  end if;
  if p_operation_id is null or jsonb_typeof(p_changes) <> 'array'
     or jsonb_array_length(p_changes) < 1 or jsonb_array_length(p_changes) > 100 then
    raise exception 'Invalid batch';
  end if;

  select result into v_existing
  from public.hesab_operation_receipts
  where operation_id = p_operation_id;
  if found then
    return v_existing;
  end if;

  -- Lock keys in a deterministic order, then validate every version before writing anything.
  for v_change in
    select value from jsonb_array_elements(p_changes)
    order by value->>'record_key'
  loop
    v_key := v_change->>'record_key';
    if v_key is null or v_key not in (
      'journals','invoices','cheques','assets','inventory','movements','bankTxs',
      'auditLogs','notifications','company','invoiceSettings','currencies',
      'filterPresets','parties','costCenters','accounts','employees','importDossiers',
      'voucherTemplates','pettyCash','recurringVouchers','bankLoans','dyeLots',
      'warehouseSlips','bomFormulas','installments','pinnedInvoices','lockedFiscalYears'
    ) then
      raise exception 'Unsupported record key';
    end if;
    if (select count(*) from jsonb_array_elements(p_changes) x
        where x.value->>'record_key' = v_key) <> 1 then
      raise exception 'Duplicate record key in batch';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  end loop;

  for v_change in select value from jsonb_array_elements(p_changes)
  loop
    v_key := v_change->>'record_key';
    v_expected := coalesce((v_change->>'expected_version')::bigint, 0);
    select version into v_actual from public.hesab_records where record_key = v_key;
    v_actual := coalesce(v_actual, 0);
    if v_actual <> v_expected then
      return jsonb_build_object(
        'status','conflict',
        'record_key',v_key,
        'expected_version',v_expected,
        'actual_version',v_actual
      );
    end if;
  end loop;

  for v_change in select value from jsonb_array_elements(p_changes)
  loop
    v_key := v_change->>'record_key';
    v_expected := coalesce((v_change->>'expected_version')::bigint, 0);
    v_deleted := coalesce((v_change->>'deleted')::boolean, false);
    v_new_version := v_expected + 1;

    insert into public.hesab_records (
      record_key, record_data, version, updated_by_device, updated_at, deleted_at
    ) values (
      v_key, coalesce(v_change->'data','null'::jsonb), v_new_version,
      p_device_id, now(), case when v_deleted then now() else null end
    )
    on conflict (record_key) do update set
      record_data = excluded.record_data,
      version = excluded.version,
      updated_by_device = excluded.updated_by_device,
      updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at;

    insert into public.hesab_change_events (
      operation_id, record_key, record_version, device_id, event_type, record_data
    ) values (
      p_operation_id, v_key, v_new_version, p_device_id,
      case when v_deleted then 'delete' else 'upsert' end,
      coalesce(v_change->'data','null'::jsonb)
    );

    v_result := v_result || jsonb_build_array(
      jsonb_build_object('record_key',v_key,'version',v_new_version)
    );
  end loop;

  v_result := jsonb_build_object('status','applied','operation_id',p_operation_id,'records',v_result);
  insert into public.hesab_operation_receipts (operation_id, device_id, result)
  values (p_operation_id, p_device_id, v_result);
  return v_result;
end;
$$;

revoke all on function public.hesab_apply_record_batch(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.hesab_apply_record_batch(text, uuid, jsonb) to service_role;
