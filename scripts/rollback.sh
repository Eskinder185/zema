#!/usr/bin/env bash
# Returns to the previously deployed image tag (database migrations are backward compatible for one release: expand →
# migrate → contract). A database RESTORE is a separate, deliberate step: ./scripts/restore.sh <dump>.
set -euo pipefail
PREVIOUS="${1:-$(cat .deployed-version.previous 2>/dev/null || true)}"
: "${PREVIOUS:?pass the image tag to return to, e.g. ./scripts/rollback.sh 0.4.2}"
export ZEMA_VERSION="$PREVIOUS"
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --no-build api worker web caddy
echo "$PREVIOUS" > .deployed-version
echo "Rolled back to $PREVIOUS"
