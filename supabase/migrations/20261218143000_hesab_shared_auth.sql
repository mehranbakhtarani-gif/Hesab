alter table public.hesab_workspace_config
  add column bootstrap_token_hash text,
  add column shared_password_salt text,
  add column shared_password_hash text;

create table public.hesab_auth_rate_limits (
  ip_hash text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz
);
alter table public.hesab_auth_rate_limits enable row level security;
revoke all on public.hesab_auth_rate_limits from public, anon, authenticated;
grant all on public.hesab_auth_rate_limits to service_role;

create or replace function public.hesab_initialize_shared_password(
  p_bootstrap_token_hash text, p_salt text, p_password_hash text
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_updated integer;
begin
  if length(p_salt) <> 32 or length(p_password_hash) <> 128 then
    raise exception 'Invalid password hash material';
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
revoke all on function public.hesab_initialize_shared_password(text,text,text) from public, anon, authenticated;
grant execute on function public.hesab_initialize_shared_password(text,text,text) to service_role;

create or replace function public.hesab_allow_auth_attempt(p_ip_hash text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.hesab_auth_rate_limits%rowtype;
begin
  insert into public.hesab_auth_rate_limits(ip_hash) values (p_ip_hash)
  on conflict (ip_hash) do nothing;
  select * into v_row from public.hesab_auth_rate_limits where ip_hash = p_ip_hash for update;
  if v_row.blocked_until is not null and v_row.blocked_until > now() then
    return false;
  end if;
  if v_row.window_started_at < now() - interval '15 minutes' then
    update public.hesab_auth_rate_limits
      set attempts = 1, window_started_at = now(), blocked_until = null
      where ip_hash = p_ip_hash;
    return true;
  end if;
  if v_row.attempts >= 8 then
    update public.hesab_auth_rate_limits
      set blocked_until = now() + interval '15 minutes'
      where ip_hash = p_ip_hash;
    return false;
  end if;
  update public.hesab_auth_rate_limits set attempts = attempts + 1 where ip_hash = p_ip_hash;
  return true;
end;
$$;
revoke all on function public.hesab_allow_auth_attempt(text) from public, anon, authenticated;
grant execute on function public.hesab_allow_auth_attempt(text) to service_role;

create or replace function public.hesab_clear_auth_attempt(p_ip_hash text)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.hesab_auth_rate_limits
  set attempts = 0, window_started_at = now(), blocked_until = null
  where ip_hash = p_ip_hash;
$$;
revoke all on function public.hesab_clear_auth_attempt(text) from public, anon, authenticated;
grant execute on function public.hesab_clear_auth_attempt(text) to service_role;

update public.hesab_workspace_config
set bootstrap_token_hash = 'b151ed483a5c746e1626f96b53b8d8c274f5056a455fe900e445a720ea57814e'
where singleton = true and setup_completed = false and bootstrap_token_hash is null;
