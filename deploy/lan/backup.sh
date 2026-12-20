#!/bin/sh
set -eu
umask 077

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"
ENV_FILE="${HESAB_ENV_FILE:-.env.lan}"
COMPOSE_FILE="${HESAB_COMPOSE_FILE:-docker-compose.lan.yml}"
[ -f "$ENV_FILE" ] || { echo "Missing environment file: $ENV_FILE" >&2; exit 1; }

OUTPUT="${1:-backups/hesab-$(date -u +%Y%m%dT%H%M%SZ).dump}"
case "$OUTPUT" in
  /*) ;;
  *) OUTPUT="$ROOT/$OUTPUT" ;;
esac
[ ! -e "$OUTPUT" ] || { echo "Refusing to overwrite existing backup: $OUTPUT" >&2; exit 1; }
mkdir -p "$(dirname "$OUTPUT")"
cleanup() { rm -f "$OUTPUT" "$OUTPUT.sha256"; }
trap cleanup EXIT HUP INT TERM

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_dump --format=custom --no-owner -U hesab_admin -d hesab > "$OUTPUT"

if ! docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_restore --list - < "$OUTPUT" > /dev/null; then
  rm -f "$OUTPUT"
  echo "Backup archive validation failed." >&2
  exit 1
fi

sha256sum "$OUTPUT" > "$OUTPUT.sha256"
chmod 600 "$OUTPUT" "$OUTPUT.sha256"
trap - EXIT HUP INT TERM
printf 'Backup verified: %s\nChecksum: %s\n' "$OUTPUT" "$OUTPUT.sha256"
