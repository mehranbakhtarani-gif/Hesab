-- Require the one-time bootstrap token hash in the atomic first-device setup RPC.
-- The two-argument predecessor is retained for migration history but is no longer
-- callable by the LAN API, which invokes this three-argument signature.
create or replace function public.hesab_initialize_shared_password_once(
  p_bootstrap_token_hash text,
  p_salt text,
  p_password_hash text,
  p_device_id text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  if length(p_salt) <> 32 or length(p_password_hash) <> 128
     or p_bootstrap_token_hash !~ '^[0-9a-f]{64}
    raise exception 'Invalid first-device setup material';
  end if;

  update public.hesab_workspace_config
  set shared_password_salt = p_salt,
      shared_password_hash = p_password_hash,
      bootstrap_token_hash = null,
      setup_completed = true,
      updated_at = now()
  where singleton = true
    and setup_completed = false
    and bootstrap_token_hash = p_bootstrap_token_hash
    and exists (
      select 1 from public.hesab_devices
      where device_id = p_device_id and active = true
    );

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

revoke all on function public.hesab_initialize_shared_password_once(text,text) from public, anon, authenticated;
do $
begin
  if to_regprocedure('public.hesab_initialize_shared_password_once(text,text,text)') is not null then
    execute 'revoke all on function public.hesab_initialize_shared_password_once(text,text,text) from public, anon, authenticated';
  end if;
end;
$;
revoke all on function public.hesab_initialize_shared_password_once(text,text,text,text) from public, anon, authenticated;
grant execute on function public.hesab_initialize_shared_password_once(text,text,text,text) to service_role;

     or p_device_id not in ('mehran_mobile','ehsan_mobile','shop_laptop') then
    raise exception 'Invalid first-device setup material';
  end if;

  update public.hesab_workspace_config
  set shared_password_salt = p_salt,
      shared_password_hash = p_password_hash,
      bootstrap_token_hash = null,
      setup_completed = true,
      updated_at = now()
  where singleton = true
    and setup_completed = false
    and bootstrap_token_hash = p_bootstrap_token_hash;

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

revoke all on function public.hesab_initialize_shared_password_once(text,text) from public, anon, authenticated;
revoke all on function public.hesab_initialize_shared_password_once(text,text,text) from public, anon, authenticated;
grant execute on function public.hesab_initialize_shared_password_once(text,text,text) to service_role;
