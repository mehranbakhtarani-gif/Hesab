-- Dedicated, append-only cloud contract for bank reconciliation.
-- Source statement files remain device-local; only structured baselines and review events sync.
create table public.hesab_bank_reconciliation_sessions (
  session_id text primary key check (length(session_id) between 1 and 200),
  schema_version integer not null check (schema_version = 1),
  baseline jsonb not null check (jsonb_typeof(baseline) = 'object'),
  version bigint not null default 1 check (version > 0),
  created_by_device text not null references public.hesab_devices(device_id),
  updated_by_device text not null references public.hesab_devices(device_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (baseline->>'sessionId' = session_id)
);

create table public.hesab_bank_reconciliation_review_events (
  event_id text primary key check (length(event_id) between 1 and 200),
  session_id text not null references public.hesab_bank_reconciliation_sessions(session_id),
  statement_row_id text not null check (length(statement_row_id) between 1 and 200),
  review_status text not null check (review_status in ('pending_review','confirmed','rejected','adjusted')),
  linked_voucher_id text,
  reviewed_by text not null check (length(reviewed_by) between 1 and 200),
  reviewed_at timestamptz not null,
  review_note text,
  resolves_event_ids text[] not null default '{}',
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_by_device text not null references public.hesab_devices(device_id),
  created_at timestamptz not null default now(),
  check (review_status <> 'confirmed' or nullif(btrim(linked_voucher_id), '') is not null),
  check (payload->>'eventId' = event_id and payload->>'sessionId' = session_id)
);

create index hesab_bank_reconciliation_events_session_idx
  on public.hesab_bank_reconciliation_review_events(session_id, created_at, event_id);

create table public.hesab_bank_reconciliation_operations (
  operation_id uuid primary key,
  device_id text not null references public.hesab_devices(device_id),
  request_payload jsonb not null check (jsonb_typeof(request_payload) = 'object'),
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table public.hesab_bank_reconciliation_change_events (
  event_id bigint generated always as identity primary key,
  operation_id uuid not null references public.hesab_bank_reconciliation_operations(operation_id),
  session_id text not null,
  event_type text not null check (event_type in ('baseline','review_event','tombstone')),
  event_key text not null,
  payload jsonb not null,
  device_id text not null references public.hesab_devices(device_id),
  created_at timestamptz not null default now(),
  unique(operation_id, event_type, event_key)
);

create index hesab_bank_reconciliation_change_cursor_idx
  on public.hesab_bank_reconciliation_change_events(event_id);

alter table public.hesab_bank_reconciliation_sessions enable row level security;
alter table public.hesab_bank_reconciliation_review_events enable row level security;
alter table public.hesab_bank_reconciliation_operations enable row level security;
alter table public.hesab_bank_reconciliation_change_events enable row level security;

revoke all on public.hesab_bank_reconciliation_sessions,
  public.hesab_bank_reconciliation_review_events,
  public.hesab_bank_reconciliation_operations,
  public.hesab_bank_reconciliation_change_events
from public, anon, authenticated;

grant all on public.hesab_bank_reconciliation_sessions,
  public.hesab_bank_reconciliation_review_events,
  public.hesab_bank_reconciliation_operations,
  public.hesab_bank_reconciliation_change_events
to service_role;
grant usage, select on sequence public.hesab_bank_reconciliation_change_events_event_id_seq to service_role;

create or replace function public.hesab_apply_bank_reconciliation_batch(
  p_device_id text,
  p_operation_id uuid,
  p_payload jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing public.hesab_bank_reconciliation_operations%rowtype;
  v_session jsonb;
  v_event jsonb;
  v_session_id text;
  v_event_id text;
  v_baseline jsonb;
  v_existing_baseline jsonb;
  v_result jsonb;
  v_new_sessions integer := 0;
  v_new_events integer := 0;
  v_session_new_events integer := 0;
  v_event_record public.hesab_bank_reconciliation_review_events%rowtype;
begin
  if p_device_id not in ('mehran_mobile','ehsan_mobile','shop_laptop')
     or not exists (select 1 from public.hesab_devices where device_id = p_device_id and active) then
    raise exception 'HESAB_BANK_DEVICE_INVALID';
  end if;
  if p_operation_id is null or jsonb_typeof(p_payload) is distinct from 'object'
     or jsonb_typeof(p_payload->'sessions') is distinct from 'array'
     or jsonb_array_length(p_payload->'sessions') < 1
     or jsonb_array_length(p_payload->'sessions') > 50 then
    raise exception 'HESAB_BANK_BATCH_INVALID';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text, 0));
  select * into v_existing from public.hesab_bank_reconciliation_operations
   where operation_id = p_operation_id;
  if found then
    if v_existing.device_id <> p_device_id or v_existing.request_payload <> p_payload then
      raise exception 'HESAB_BANK_OPERATION_ID_REUSED';
    end if;
    return v_existing.result || jsonb_build_object('idempotent_replay', true);
  end if;

  if exists (
    select event_item.value->>'eventId'
    from jsonb_array_elements(p_payload->'sessions') session_item
    cross join lateral jsonb_array_elements(session_item.value->'review_events') event_item
    group by event_item.value->>'eventId'
    having count(*) > 1
  ) then
    raise exception 'HESAB_BANK_EVENT_ID_REUSED';
  end if;

  -- Validate all session baselines before writing any event.
  for v_session in select value from jsonb_array_elements(p_payload->'sessions') order by value->>'session_id'
  loop
    v_session_id := v_session->>'session_id';
    v_baseline := v_session->'baseline';
    if (select count(*) from jsonb_array_elements(p_payload->'sessions') x where x.value->>'session_id' = v_session_id) <> 1 then
      raise exception 'HESAB_BANK_SESSION_INVALID';
    end if;
    if v_session_id is null or length(v_session_id) not between 1 and 200
       or v_session->>'schema_version' is distinct from '1'
       or jsonb_typeof(v_baseline) is distinct from 'object'
       or jsonb_typeof(v_baseline->'rows') is distinct from 'array'
       or jsonb_typeof(v_baseline->'summary') is distinct from 'object'
       or jsonb_typeof(v_session->'review_events') is distinct from 'array'
       or v_baseline->>'sessionId' is distinct from v_session_id
       or jsonb_array_length(v_session->'review_events') > 10000 then
      raise exception 'HESAB_BANK_SESSION_INVALID';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_session_id, 0));
    select baseline into v_existing_baseline from public.hesab_bank_reconciliation_sessions
      where session_id = v_session_id for update;
    if found and v_existing_baseline <> v_baseline then
      raise exception 'HESAB_BANK_BASELINE_MISMATCH';
    end if;
    for v_event in select value from jsonb_array_elements(v_session->'review_events')
    loop
      v_event_id := v_event->>'eventId';
      if v_event_id is null or length(v_event_id) not between 1 and 200
         or v_event->>'sessionId' <> v_session_id
         or nullif(btrim(v_event->>'statementRowId'), '') is null
         or v_event->>'reviewStatus' is null
         or v_event->>'reviewStatus' not in ('pending_review','confirmed','rejected','adjusted')
         or (v_event ? 'resolvesEventIds' and jsonb_typeof(v_event->'resolvesEventIds') is distinct from 'array')
         or (select count(*) from jsonb_array_elements_text(coalesce(v_event->'resolvesEventIds','[]'::jsonb))) <>
            (select count(distinct value) from jsonb_array_elements_text(coalesce(v_event->'resolvesEventIds','[]'::jsonb)))
         or exists (select 1 from jsonb_array_elements_text(coalesce(v_event->'resolvesEventIds','[]'::jsonb)) r where r.value = v_event_id)
         or exists (
           select 1 from jsonb_array_elements_text(coalesce(v_event->'resolvesEventIds','[]'::jsonb)) r
           where not exists (select 1 from public.hesab_bank_reconciliation_review_events e where e.event_id = r.value and e.session_id = v_session_id)
             and not exists (select 1 from jsonb_array_elements(v_session->'review_events') e where e.value->>'eventId' = r.value and e.value->>'sessionId' = v_session_id)
         )
         or not exists (
           select 1 from jsonb_array_elements(coalesce(v_baseline->'rows','[]'::jsonb)) r
           where r.value->'statementLine'->>'id' = v_event->>'statementRowId'
         )
         or nullif(btrim(v_event->>'reviewedBy'), '') is null
         or nullif(btrim(v_event->>'reviewedAt'), '') is null
         or (v_event->>'reviewStatus' = 'confirmed' and nullif(btrim(v_event->>'linkedVoucherId'), '') is null) then
        raise exception 'HESAB_BANK_REVIEW_EVENT_INVALID';
      end if;
      if exists (
        select 1 from public.hesab_bank_reconciliation_review_events
         where event_id = v_event_id and payload <> v_event
      ) then
        raise exception 'HESAB_BANK_EVENT_ID_REUSED';
      end if;
    end loop;
  end loop;

  -- Record receipt first inside the transaction so the journal can reference it.
  insert into public.hesab_bank_reconciliation_operations(operation_id, device_id, request_payload, result)
  values (p_operation_id, p_device_id, p_payload, '{}'::jsonb);

  for v_session in select value from jsonb_array_elements(p_payload->'sessions')
  loop
    v_session_new_events := 0;
    v_session_id := v_session->>'session_id';
    v_baseline := v_session->'baseline';
    insert into public.hesab_bank_reconciliation_sessions(
      session_id, schema_version, baseline, created_by_device, updated_by_device
    ) values (v_session_id, 1, v_baseline, p_device_id, p_device_id)
    on conflict(session_id) do nothing;
    if found then
      v_new_sessions := v_new_sessions + 1;
      insert into public.hesab_bank_reconciliation_change_events(
        operation_id, session_id, event_type, event_key, payload, device_id
      ) values (p_operation_id, v_session_id, 'baseline', v_session_id, v_baseline, p_device_id);
    end if;

    for v_event in select value from jsonb_array_elements(v_session->'review_events')
    loop
      v_event_id := v_event->>'eventId';
      insert into public.hesab_bank_reconciliation_review_events(
        event_id, session_id, statement_row_id, review_status, linked_voucher_id,
        reviewed_by, reviewed_at, review_note, resolves_event_ids, payload, created_by_device
      ) values (
        v_event_id, v_session_id, v_event->>'statementRowId', v_event->>'reviewStatus',
        nullif(v_event->>'linkedVoucherId',''), v_event->>'reviewedBy',
        (v_event->>'reviewedAt')::timestamptz, v_event->>'reviewNote',
        coalesce(array(select jsonb_array_elements_text(coalesce(v_event->'resolvesEventIds','[]'::jsonb))), '{}'),
        v_event, p_device_id
      ) on conflict(event_id) do nothing;
      if found then
        v_new_events := v_new_events + 1;
        v_session_new_events := v_session_new_events + 1;
        insert into public.hesab_bank_reconciliation_change_events(
          operation_id, session_id, event_type, event_key, payload, device_id
        ) values (p_operation_id, v_session_id, 'review_event', v_event_id, v_event, p_device_id);
      end if;
    end loop;
    if v_session_new_events > 0 then
      update public.hesab_bank_reconciliation_sessions
         set version = version + 1, updated_by_device = p_device_id, updated_at = now()
       where session_id = v_session_id;
    end if;
  end loop;

  v_result := jsonb_build_object(
    'status','applied',
    'operation_id',p_operation_id,
    'new_sessions',v_new_sessions,
    'new_review_events',v_new_events
  );
  update public.hesab_bank_reconciliation_operations set result = v_result
   where operation_id = p_operation_id;
  return v_result;
end;
$$;

revoke all on function public.hesab_apply_bank_reconciliation_batch(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.hesab_apply_bank_reconciliation_batch(text, uuid, jsonb) to service_role;


-- Test-only cleanup is intentionally limited to the synthetic acceptance namespace.
-- It is used by the controlled live acceptance workflow and cannot target business sessions.
create or replace function public.hesab_cleanup_bank_reconciliation_test_session(
  p_device_id text,
  p_session_id text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer := 0;
begin
  if p_session_id is null or length(p_session_id) > 200
     or p_session_id not like 'phase4-live-acceptance-%' then
    raise exception 'HESAB_BANK_TEST_CLEANUP_SCOPE_INVALID';
  end if;
  if not exists (
    select 1 from public.hesab_devices
     where device_id = p_device_id and active
  ) then
    raise exception 'HESAB_BANK_DEVICE_INVALID';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_session_id, 0));
  -- The journal references operation receipts; remove only rows for this exact synthetic session.
  delete from public.hesab_bank_reconciliation_change_events
   where session_id = p_session_id;
  delete from public.hesab_bank_reconciliation_review_events
   where session_id = p_session_id;
  delete from public.hesab_bank_reconciliation_sessions
   where session_id = p_session_id;
  get diagnostics v_deleted = row_count;
  delete from public.hesab_bank_reconciliation_operations
   where request_payload->'sessions' @> jsonb_build_array(
     jsonb_build_object('session_id', p_session_id)
   );
  return v_deleted > 0;
end;
$$;

revoke all on function public.hesab_cleanup_bank_reconciliation_test_session(text, text)
  from public, anon, authenticated;
grant execute on function public.hesab_cleanup_bank_reconciliation_test_session(text, text)
  to service_role;
