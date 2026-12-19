#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$ROOT"
ENV_FILE=${HESAB_ENV_FILE:-deploy/lan/.env}
BACKUP=${1:-}
if [ -z "$BACKUP" ] || [ ! -f "$BACKUP" ] || [ ! -f "$BACKUP.sha256" ]; then
  echo "Usage: HESAB_CONFIRM_RESTORE=YES sh deploy/lan/restore.sh <backup.dump>" >&2
  echo "The matching <backup.dump.sha256> file is required." >&2
  exit 2
fi
if [ ! -f "$ENV_FILE" ]; then
  echo "Environment file not found: $ENV_FILE" >&2
  exit 1
fi
BACKUP_DIR=$(CDPATH= cd -- "$(dirname -- "$BACKUP")" && pwd)
BACKUP="$BACKUP_DIR/$(basename -- "$BACKUP")"
if [ "${HESAB_CONFIRM_RESTORE:-}" != "YES" ]; then
  echo "Restore is destructive. Set HESAB_CONFIRM_RESTORE=YES to continue." >&2
  exit 2
fi
(cd "$BACKUP_DIR" && sha256sum -c "$(basename -- "$BACKUP").sha256")
echo "Stopping Hesab and PostgREST before replacing the database..."
docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml stop hesab postgrest
docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml exec -T db dropdb -U postgres --if-exists hesab
docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml exec -T db createdb -U postgres -O postgres hesab
cat "$BACKUP" | docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml exec -T db \
  pg_restore -U postgres -d hesab --exit-on-error
docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml up -d postgrest hesab
for attempt in $(seq 1 30); do
  if docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml exec -T hesab \
    node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    echo "Restore completed; Hesab health check passed."
    exit 0
  fi
  sleep 2
done
echo "Restore completed, but Hesab did not become healthy. Inspect Compose logs." >&2
docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml logs --no-color db postgrest hesab >&2
exit 1
