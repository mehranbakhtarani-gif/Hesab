-- Bind first-device setup to the one-time bootstrap hash and an active device.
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
  if length(p_salt) <> 32
     or length(p_password_hash) <> 128
     or p_bootstrap_token_hash !~ '^[0-9a-f]{64}$'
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
    and bootstrap_token_hash = p_bootstrap_token_hash
    and exists (
      select 1
      from public.hesab_devices
      where device_id = p_device_id
        and active = true
    );

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

-- Retire the earlier two-argument setup RPC; conditionally retire an
-- intermediate three-argument signature if it exists in a pre-release DB.
revoke all on function public.hesab_initialize_shared_password_once(text,text)
  from public, anon, authenticated;

do $revoke$
begin
  if to_regprocedure('public.hesab_initialize_shared_password_once(text,text,text)') is not null then
    execute 'revoke all on function public.hesab_initialize_shared_password_once(text,text,text) from public, anon, authenticated';
  end if;
end;
$revoke$;

revoke all on function public.hesab_initialize_shared_password_once(text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.hesab_initialize_shared_password_once(text,text,text,text)
  to service_role;
