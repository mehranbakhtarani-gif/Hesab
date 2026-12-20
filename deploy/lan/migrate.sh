#!/bin/sh
set -eu

: "${HESAB_BOOTSTRAP_TOKEN:?HESAB_BOOTSTRAP_TOKEN must be set}"
if [ "${#HESAB_BOOTSTRAP_TOKEN}" -lt 32 ]; then
  echo "HESAB_BOOTSTRAP_TOKEN must contain at least 32 characters" >&2
  exit 1
fi

psql --set=ON_ERROR_STOP=1 <<'SQL'
create schema if not exists hesab_internal;
revoke all on schema hesab_internal from public, anon, authenticated;
create table if not exists hesab_internal.schema_migrations (
  migration_name text primary key,
  checksum text not null,
  applied_at timestamptz not null default now()
);
revoke all on all tables in schema hesab_internal from public, anon, authenticated;
SQL

for migration in /migrations/*.sql; do
  [ -f "$migration" ] || continue
  name="$(basename "$migration")"
  checksum="$(sha256sum "$migration" | awk '{print $1}')"
  applied="$(psql --set=ON_ERROR_STOP=1 --tuples-only --no-align \
    --set=migration_name="$name" \
    -c "select checksum from hesab_internal.schema_migrations where migration_name = :'migration_name'")"
  if [ -n "$applied" ]; then
    if [ "$applied" != "$checksum" ]; then
      echo "Migration checksum mismatch: $name" >&2
      exit 1
    fi
    echo "Already applied: $name"
    continue
  fi
  echo "Applying: $name"
  psql --set=ON_ERROR_STOP=1 --single-transaction --file "$migration"
  psql --set=ON_ERROR_STOP=1 --set=migration_name="$name" --set=checksum="$checksum" \
    -c "insert into hesab_internal.schema_migrations(migration_name, checksum) values (:'migration_name', :'checksum')"
done

bootstrap_hash="$(printf '%s' "$HESAB_BOOTSTRAP_TOKEN" | sha256sum | awk '{print $1}')"
psql --set=ON_ERROR_STOP=1 --set=bootstrap_hash="$bootstrap_hash" \
  -c "update public.hesab_workspace_config set bootstrap_token_hash = :'bootstrap_hash', updated_at = now() where singleton = true and setup_completed = false"
