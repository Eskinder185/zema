#!/usr/bin/env bash
# Rolls out a published image tag on the production host (run from the repository directory, e.g. /srv/zema).
#   ZEMA_VERSION=0.5.0-rc.1 ./scripts/deploy.sh
# Steps: back up → pull images → migrate → restart → wait for readiness. On failure it prints how to roll back.
set -euo pipefail
: "${ZEMA_VERSION:?set ZEMA_VERSION to a published image tag}"
export ZEMA_VERSION
COMPOSE=(docker compose --env-file .env.production -f docker-compose.prod.yml)
PREVIOUS="$(cat .deployed-version 2>/dev/null || echo none)"

./scripts/backup.sh "${ZEMA_BACKUP_DIR:-./backups}"
"${COMPOSE[@]}" pull
"${COMPOSE[@]}" up -d --no-build migrate
"${COMPOSE[@]}" up -d --no-build
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${ZEMA_LOCAL_PORT:-80}/api/health/ready" -H "Host: ${ZEMA_DOMAIN:-localhost}" > /dev/null 2>&1; then
    [ "$PREVIOUS" != none ] && echo "$PREVIOUS" > .deployed-version.previous
    echo "$ZEMA_VERSION" > .deployed-version
    echo "Deployed $ZEMA_VERSION (previous: $PREVIOUS)"; exit 0
  fi
  sleep 10
done
echo "Readiness check failed. Roll back with:  ./scripts/rollback.sh   (previous version: $PREVIOUS)" >&2
exit 1
