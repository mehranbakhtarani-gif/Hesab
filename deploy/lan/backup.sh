#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$ROOT"
ENV_FILE=${HESAB_ENV_FILE:-deploy/lan/.env}
if [ ! -f "$ENV_FILE" ]; then
  echo "Environment file not found: $ENV_FILE" >&2
  exit 1
fi
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BACKUP=${1:-"$ROOT/backups/hesab-$STAMP.dump"}
mkdir -p "$(dirname -- "$BACKUP")"
if [ -e "$BACKUP" ] || [ -e "$BACKUP.sha256" ]; then
  echo "Refusing to overwrite an existing backup: $BACKUP" >&2
  exit 1
fi
umask 077
TMP="$BACKUP.tmp"
trap 'rm -f "$TMP"' EXIT HUP INT TERM
docker compose --env-file "$ENV_FILE" -f docker-compose.lan.yml exec -T db \
  pg_dump -U postgres -d hesab --format=custom > "$TMP"
test -s "$TMP"
mv "$TMP" "$BACKUP"
(
  cd "$(dirname -- "$BACKUP")"
  sha256sum "$(basename -- "$BACKUP")" > "$(basename -- "$BACKUP").sha256"
)
chmod 600 "$BACKUP" "$BACKUP.sha256"
trap - EXIT HUP INT TERM
printf 'Backup created: %s\nChecksum: %s\n' "$BACKUP" "$BACKUP.sha256"
