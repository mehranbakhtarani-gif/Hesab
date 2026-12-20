#!/bin/sh
set -eu

: "${PGRST_AUTHENTICATOR_PASSWORD:?PGRST_AUTHENTICATOR_PASSWORD must be set}"
case "$PGRST_AUTHENTICATOR_PASSWORD" in
  *[!A-Za-z0-9_-]*|'') echo "PGRST_AUTHENTICATOR_PASSWORD must use URL-safe characters only" >&2; exit 1 ;;
esac

psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=authenticator_password="$PGRST_AUTHENTICATOR_PASSWORD" <<'SQL'
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

do $$
begin
  create role anon nologin;
exception when duplicate_object then null;
end
$$;
do $$
begin
  create role authenticated nologin;
exception when duplicate_object then null;
end
$$;
do $$
begin
  create role service_role nologin bypassrls;
exception when duplicate_object then null;
end
$$;

select format(
  'create role authenticator login noinherit password %L',
  :'authenticator_password'
)
where not exists (select 1 from pg_roles where rolname = 'authenticator')
\gexec

alter role authenticator login noinherit password :'authenticator_password';
alter role service_role bypassrls;
grant anon, authenticated, service_role to authenticator;
revoke create on schema public from public;
grant usage on schema public to anon, service_role;
SQL
