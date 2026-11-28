#!/usr/bin/env bash
# Backs up the production stack: PostgreSQL (custom-format dump), the media volume and the Redis append-only file.
#   ./scripts/backup.sh [backup-dir]        (default ./backups)
# Run from the repository root on the Docker host. Schedule with cron, e.g.:  17 3 * * *  /srv/zema/scripts/backup.sh /srv/backups
# Encrypt before copying off-site (example: gpg --symmetric --cipher-algo AES256 file). Keep the key separate from the backups.
set -euo pipefail
DEST="${1:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
COMPOSE=(docker compose --env-file .env.production -f docker-compose.prod.yml)
mkdir -p "$DEST"
umask 077

echo "[1/3] PostgreSQL → $DEST/zema-$STAMP.dump"
"${COMPOSE[@]}" exec -T postgres pg_dump -U postgres -d zema --format=custom --no-owner --compress=6 > "$DEST/zema-$STAMP.dump"
# A dump that cannot be listed is not a backup.
"${COMPOSE[@]}" exec -T postgres pg_restore --list < "$DEST/zema-$STAMP.dump" > /dev/null

echo "[2/3] Media volume → $DEST/media-$STAMP.tar.gz"
"${COMPOSE[@]}" exec -T api tar -czf - -C /app/.storage . > "$DEST/media-$STAMP.tar.gz"

echo "[3/3] Redis append-only file → $DEST/redis-$STAMP.tar.gz"
"${COMPOSE[@]}" exec -T redis sh -c 'redis-cli BGREWRITEAOF >/dev/null; sleep 2; tar -czf - -C /data .' > "$DEST/redis-$STAMP.tar.gz"

# Retention: keep the newest 14 of each kind.
for kind in zema media redis; do ls -1t "$DEST"/$kind-*.* 2>/dev/null | tail -n +15 | xargs -r rm -f; done
echo "Backup complete: $STAMP"
