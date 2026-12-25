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
