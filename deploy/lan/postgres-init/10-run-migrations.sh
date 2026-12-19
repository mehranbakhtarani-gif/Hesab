#!/bin/sh
set -eu
: "${POSTGRES_DB:?POSTGRES_DB is required}"
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS hesab_private;
REVOKE ALL ON SCHEMA hesab_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS hesab_private.schema_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

for migration in /migrations/*.sql; do
  [ -f "$migration" ] || continue
  name=$(basename "$migration")
  applied=$(psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --Atq --command="SELECT EXISTS (SELECT 1 FROM hesab_private.schema_migrations WHERE filename = '$name')")
  if [ "$applied" = "t" ]; then
    echo "Skipping applied Hesab migration: $name"
    continue
  fi
  echo "Applying Hesab migration: $name"
  combined=$(mktemp)
  trap 'rm -f "$combined"' EXIT HUP INT TERM
  cat "$migration" > "$combined"
  printf "\\nINSERT INTO hesab_private.schema_migrations(filename) VALUES (:'migration_name');\\n" >> "$combined"
  psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 \\
    --set=migration_name="$name" --single-transaction --file "$combined"
  rm -f "$combined"
  trap - EXIT HUP INT TERM
done

: "${HESAB_BOOTSTRAP_TOKEN:?HESAB_BOOTSTRAP_TOKEN is required for first-time workspace setup}"
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 --set=bootstrap_token="$HESAB_BOOTSTRAP_TOKEN" <<'SQL'
UPDATE public.hesab_workspace_config
SET bootstrap_token_hash = encode(extensions.digest(convert_to(:'bootstrap_token', 'UTF8'), 'sha256'), 'hex')
WHERE singleton = true AND setup_completed = false;
SQL
