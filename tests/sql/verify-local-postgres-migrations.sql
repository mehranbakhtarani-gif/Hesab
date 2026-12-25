-- Verify that the complete shared-workspace migration chain bootstraps cleanly.
do $$
declare
  v_devices integer;
  v_keys integer;
  v_rls integer;
begin
  select count(*) into v_devices from public.hesab_devices;
  if v_devices <> 3 then
    raise exception 'expected 3 approved devices, found %', v_devices;
  end if;

  select count(*) into v_keys
  from pg_constraint
  where conrelid = 'public.hesab_records'::regclass
    and conname = 'hesab_records_record_key_check';
  if v_keys <> 1 then
    raise exception 'shared record-key constraint is missing';
  end if;

  if to_regprocedure('public.hesab_apply_record_batch(text,uuid,jsonb)') is null then
    raise exception 'atomic shared apply RPC is missing';
  end if;
  if to_regprocedure('public.hesab_initialize_shared_password_once(text,text,text)') is null then
    raise exception 'one-time shared setup RPC is missing';
  end if;
  if to_regprocedure('public.hesab_apply_bank_reconciliation_batch(text,uuid,jsonb)') is null then
    raise exception 'bank reconciliation cloud apply RPC is missing';
  end if;
  if to_regprocedure('public.hesab_cleanup_bank_reconciliation_test_session(text,text)') is null then
    raise exception 'synthetic bank reconciliation cleanup RPC is missing';
  end if;
  if to_regclass('public.hesab_bank_reconciliation_sessions') is null
     or to_regclass('public.hesab_bank_reconciliation_review_events') is null
     or to_regclass('public.hesab_bank_reconciliation_operations') is null
     or to_regclass('public.hesab_bank_reconciliation_change_events') is null then
    raise exception 'bank reconciliation cloud tables are incomplete';
  end if;

  select count(*) into v_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in (
      'hesab_workspace_config','hesab_devices','hesab_device_sessions',
      'hesab_records','hesab_operation_receipts','hesab_change_events',
      'hesab_audit_events','hesab_sync_cursors','hesab_sync_conflicts',
      'hesab_auth_rate_limits',
      'hesab_bank_reconciliation_sessions','hesab_bank_reconciliation_review_events',
      'hesab_bank_reconciliation_operations','hesab_bank_reconciliation_change_events'
    )
    and c.relrowsecurity;
  if v_rls <> 14 then
    raise exception 'expected RLS on 14 shared tables, found %', v_rls;
  end if;
end
$$;


-- Exercise the dedicated bank-reconciliation RPC with synthetic, non-financial rows.
do $$
declare
  v_payload jsonb;
  v_result jsonb;
  v_changed_payload jsonb;
  v_failed boolean := false;
begin
  v_payload := jsonb_build_object(
    'sessions', jsonb_build_array(jsonb_build_object(
      'session_id', 'phase4-live-acceptance-sql-test',
      'schema_version', 1,
      'baseline', jsonb_build_object(
        'sessionId', 'phase4-live-acceptance-sql-test',
        'bankAccountCode', 'test-account',
        'rows', jsonb_build_array(jsonb_build_object(
          'statementLine', jsonb_build_object('id', 'phase4-sql-bank-row')
        )),
        'summary', jsonb_build_object('statementLineCount', 1)
      ),
      'review_events', jsonb_build_array(jsonb_build_object(
        'version', 1,
        'eventId', 'phase4-sql-bank-review-event',
        'sessionId', 'phase4-live-acceptance-sql-test',
        'statementRowId', 'phase4-sql-bank-row',
        'reviewStatus', 'confirmed',
        'linkedVoucherId', 'phase4-sql-voucher',
        'reviewedBy', 'CI synthetic reviewer',
        'reviewedAt', '2026-12-25T00:00:00Z',
        'resolvesEventIds', jsonb_build_array()
      ))
    ))
  );

  v_result := public.hesab_apply_bank_reconciliation_batch(
    'mehran_mobile',
    'a7100000-0000-4000-8000-000000000001',
    v_payload
  );
  if v_result->>'status' <> 'applied'
     or (v_result->>'new_sessions')::integer <> 1
     or (v_result->>'new_review_events')::integer <> 1 then
    raise exception 'bank reconciliation RPC did not create one baseline and one review event';
  end if;

  v_result := public.hesab_apply_bank_reconciliation_batch(
    'mehran_mobile',
    'a7100000-0000-4000-8000-000000000001',
    v_payload
  );
  if v_result->>'idempotent_replay' <> 'true' then
    raise exception 'bank reconciliation operation retry was not idempotent';
  end if;

  v_result := public.hesab_apply_bank_reconciliation_batch(
    'shop_laptop',
    'a7100000-0000-4000-8000-000000000002',
    v_payload
  );
  if (v_result->>'new_sessions')::integer <> 0
     or (v_result->>'new_review_events')::integer <> 0 then
    raise exception 'duplicate bank review event created a second journal entry';
  end if;

  v_changed_payload := jsonb_set(
    v_payload,
    '{sessions,0,review_events,0,reviewNote}',
    '"changed payload"',
    true
  );
  begin
    perform public.hesab_apply_bank_reconciliation_batch(
      'shop_laptop',
      'a7100000-0000-4000-8000-000000000003',
      v_changed_payload
    );
  exception when others then
    if position('HESAB_BANK_EVENT_ID_REUSED' in sqlerrm) = 0 then raise; end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'reusing a bank event id with changed content was accepted';
  end if;

  v_failed := false;
  v_changed_payload := jsonb_set(
    v_payload,
    '{sessions,0,baseline,bankAccountCode}',
    '"different-account"',
    true
  );
  begin
    perform public.hesab_apply_bank_reconciliation_batch(
      'shop_laptop',
      'a7100000-0000-4000-8000-000000000004',
      v_changed_payload
    );
  exception when others then
    if position('HESAB_BANK_BASELINE_MISMATCH' in sqlerrm) = 0 then raise; end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'a changed immutable bank baseline was accepted';
  end if;

  if not public.hesab_cleanup_bank_reconciliation_test_session(
    'mehran_mobile',
    'phase4-live-acceptance-sql-test'
  ) then
    raise exception 'synthetic bank reconciliation cleanup did not remove the test session';
  end if;
  if exists (select 1 from public.hesab_bank_reconciliation_sessions where session_id = 'phase4-live-acceptance-sql-test')
     or exists (select 1 from public.hesab_bank_reconciliation_review_events where session_id = 'phase4-live-acceptance-sql-test')
     or exists (select 1 from public.hesab_bank_reconciliation_change_events where session_id = 'phase4-live-acceptance-sql-test')
     or exists (select 1 from public.hesab_bank_reconciliation_operations where request_payload->'sessions' @> jsonb_build_array(jsonb_build_object('session_id','phase4-live-acceptance-sql-test'))) then
    raise exception 'synthetic bank reconciliation cleanup left test records behind';
  end if;
end
$$;
