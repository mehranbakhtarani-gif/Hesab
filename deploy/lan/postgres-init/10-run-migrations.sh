#!/bin/sh
set -eu
: "${POSTGRES_DB:?POSTGRES_DB is required}"
for migration in /migrations/*.sql; do
  [ -f "$migration" ] || continue
  echo "Applying Hesab migration: $(basename "$migration")"
  psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 --file "$migration"
done

: "${HESAB_BOOTSTRAP_TOKEN:?HESAB_BOOTSTRAP_TOKEN is required for first-time workspace setup}"
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 \
  --set=bootstrap_token="$HESAB_BOOTSTRAP_TOKEN" <<'SQL'
UPDATE public.hesab_workspace_config
SET bootstrap_token_hash = encode(extensions.digest(convert_to(:'bootstrap_token', 'UTF8'), 'sha256'), 'hex')
WHERE singleton = true AND setup_completed = false;
SQL
