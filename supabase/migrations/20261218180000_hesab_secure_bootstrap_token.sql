drop function if exists public.hesab_initialize_shared_password_once(text, text);

create or replace function public.hesab_initialize_shared_password_once(
  p_bootstrap_token_hash text,
  p_salt text,
  p_password_hash text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  if length(p_bootstrap_token_hash) <> 64
     or length(p_salt) <> 32
     or length(p_password_hash) <> 128 then
    raise exception 'Invalid setup material';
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

revoke all on function public.hesab_initialize_shared_password_once(text, text, text)
  from public, anon, authenticated;
grant execute on function public.hesab_initialize_shared_password_once(text, text, text)
  to service_role;
