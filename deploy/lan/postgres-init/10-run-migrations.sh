#!/bin/sh
set -eu
: "${POSTGRES_DB:?POSTGRES_DB is required}"
for migration in /migrations/*.sql; do
  [ -f "$migration" ] || continue
  echo "Applying Hesab migration: $(basename "$migration")"
  psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 --file "$migration"
done
