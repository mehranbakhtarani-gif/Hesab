#!/bin/sh
set -eu
umask 077

if [ "${HESAB_RESTORE_CONFIRM:-}" != "YES" ]; then
  echo "Destructive restore blocked. Set HESAB_RESTORE_CONFIRM=YES to continue." >&2
  exit 1
fi

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"
ENV_FILE="${HESAB_ENV_FILE:-.env.lan}"
COMPOSE_FILE="${HESAB_COMPOSE_FILE:-docker-compose.lan.yml}"
[ -f "$ENV_FILE" ] || { echo "Missing environment file: $ENV_FILE" >&2; exit 1; }

BACKUP_FILE="${1:?Usage: HESAB_RESTORE_CONFIRM=YES $0 backups/hesab.dump}"
case "$BACKUP_FILE" in
  /*) ;;
  *) BACKUP_FILE="$ROOT/$BACKUP_FILE" ;;
esac
[ -f "$BACKUP_FILE" ] || { echo "Backup file not found: $BACKUP_FILE" >&2; exit 1; }
[ -f "$BACKUP_FILE.sha256" ] || { echo "Backup checksum file is missing." >&2; exit 1; }
sha256sum -c "$BACKUP_FILE.sha256"
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_restore --list - < "$BACKUP_FILE" > /dev/null

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$ROOT/backups"
SAFETY_BACKUP="$ROOT/backups/pre-restore-$STAMP.dump"

# Stop all writers and the API before capturing the safety snapshot.
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" stop caddy hesab postgrest
if ! docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_dump --format=custom --no-owner -U hesab_admin -d hesab > "$SAFETY_BACKUP"; then
  rm -f "$SAFETY_BACKUP"
  echo "Safety backup failed; attempting to restart the application stack." >&2
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgrest hesab caddy || true
  exit 1
fi
if ! docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_restore --list - < "$SAFETY_BACKUP" > /dev/null; then
  rm -f "$SAFETY_BACKUP"
  echo "Safety backup validation failed; attempting to restart the application stack." >&2
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgrest hesab caddy || true
  exit 1
fi
if ! sha256sum "$SAFETY_BACKUP" > "$SAFETY_BACKUP.sha256"; then
  rm -f "$SAFETY_BACKUP" "$SAFETY_BACKUP.sha256"
  echo "Safety backup checksum failed; attempting to restart the application stack." >&2
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgrest hesab caddy || true
  exit 1
fi
chmod 600 "$SAFETY_BACKUP" "$SAFETY_BACKUP.sha256"

if ! docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_restore --exit-on-error --clean --if-exists --no-owner --role=hesab_admin \
  --username=hesab_admin --dbname=hesab < "$BACKUP_FILE"; then
  echo "Restore failed. Services remain stopped. Safety backup: $SAFETY_BACKUP" >&2
  exit 1
fi

if ! docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" run --rm migrate; then
  echo "Restored database migrations could not be reconciled. Services remain stopped. Safety backup: $SAFETY_BACKUP" >&2
  exit 1
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgrest hesab caddy
READY=0
for attempt in $(seq 1 40); do
  if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T hesab \
    node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" > /dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 2
done
if [ "$READY" -ne 1 ]; then
  echo "Restore completed but the API did not become healthy. Safety backup: $SAFETY_BACKUP" >&2
  exit 1
fi

printf 'Restore completed and API health check passed.\nSafety backup: %s\n' "$SAFETY_BACKUP"
