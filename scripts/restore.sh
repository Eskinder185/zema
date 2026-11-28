#!/usr/bin/env bash
# Restores a database dump (and optionally the media archive) into the production stack.
#   ./scripts/restore.sh backups/zema-20261128T031700Z.dump [backups/media-20261128T031700Z.tar.gz]
# DESTRUCTIVE: replaces the current database. Stop traffic first:  docker compose ... stop api worker web caddy
set -euo pipefail
DUMP="${1:?usage: restore.sh <dump> [media-archive]}"
MEDIA="${2:-}"
COMPOSE=(docker compose --env-file .env.production -f docker-compose.prod.yml)
read -r -p "This REPLACES the production database with $DUMP. Type RESTORE to continue: " answer
[ "$answer" = "RESTORE" ] || { echo "aborted"; exit 1; }

"${COMPOSE[@]}" stop api worker web caddy
"${COMPOSE[@]}" exec -T postgres psql -U postgres -d postgres -c "DROP DATABASE IF EXISTS zema WITH (FORCE)" -c "CREATE DATABASE zema OWNER zema_app ENCODING 'UTF8'"
"${COMPOSE[@]}" exec -T postgres pg_restore -U postgres -d zema --no-owner --role=zema_app --exit-on-error < "$DUMP"
if [ -n "$MEDIA" ]; then
  "${COMPOSE[@]}" run --rm --no-deps -T --entrypoint sh api -c 'rm -rf /app/.storage/* && tar -xzf - -C /app/.storage' < "$MEDIA"
fi
"${COMPOSE[@]}" up -d
echo "Restored. Verify: curl -fsS https://\$ZEMA_DOMAIN/api/health/ready"
