-- Serialize session replacement per device. A row lock on the device row
-- ensures concurrent logins cannot leave multiple active sessions.
create or replace function public.hesab_create_device_session(
  p_device_id text,
  p_session_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
begin
  if p_device_id not in ('mehran_mobile', 'ehsan_mobile', 'shop_laptop')
     or p_session_id is null
     or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at <= v_now
     or p_expires_at > v_now + interval '31 days' then
    raise exception 'Invalid device session parameters';
  end if;

  perform 1
  from public.hesab_devices
  where device_id = p_device_id and active = true
  for update;

  if not found then
    return false;
  end if;

  update public.hesab_devices
  set enrolled_at = coalesce(enrolled_at, v_now),
      last_seen_at = v_now
  where device_id = p_device_id;

  update public.hesab_device_sessions
  set revoked_at = v_now
  where device_id = p_device_id and revoked_at is null;

  insert into public.hesab_device_sessions (
    session_id, device_id, token_hash, expires_at, last_seen_at
  ) values (
    p_session_id, p_device_id, p_token_hash, p_expires_at, v_now
  );

  insert into public.hesab_audit_events (
    device_id, action, entity_key, metadata
  ) values (
    p_device_id, 'session_created', p_device_id,
    jsonb_build_object('session_id', p_session_id)
  );

  return true;
end;
$$;

revoke all on function public.hesab_create_device_session(text, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.hesab_create_device_session(text, uuid, text, timestamptz)
  to service_role;
