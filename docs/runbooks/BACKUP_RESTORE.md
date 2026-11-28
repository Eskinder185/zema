# Backup and restore runbook

What must be backed up: **PostgreSQL** (all accounts, history, content, audit log), the **media store** (imported recordings and
derived playback files — the `media` volume, or the S3/R2 bucket), and **Redis** (queue; recoverable from PostgreSQL, so Redis
loss delays work but does not lose it). Secrets (`.env.production`) are backed up separately in the operator's secret manager —
never inside these archives.

## Routine backup

Linux (cron, daily 03:17):

```bash
17 3 * * *  cd /srv/zema && ./scripts/backup.sh /srv/backups >> /var/log/zema-backup.log 2>&1
```

Windows (Task Scheduler action, from the repository directory):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1 -Dest D:\zema-backups
```

Each run writes `zema-<stamp>.dump` (PostgreSQL custom format, verified listable), `media-<stamp>.tar.gz` and `redis-<stamp>.tar.gz`
and keeps the newest 14 of each. Copy them **off the host** and **encrypt** them first
(`gpg --symmetric --cipher-algo AES256 <file>`); keep the passphrase somewhere else. With S3/R2 media, enable bucket versioning
or replication instead of the media archive (the archive step then backs up an almost empty directory).

Deleted-account data remains in backups until they rotate out (14 days at the default schedule) — say so in the privacy policy.

## Restore (full)

1. Stop traffic and note the incident: `docker compose --env-file .env.production -f docker-compose.prod.yml stop caddy web api worker`.
2. Choose the backup (`ls -1t /srv/backups/zema-*.dump | head`). Decrypt it if needed.
3. Run `./scripts/restore.sh /srv/backups/zema-<stamp>.dump /srv/backups/media-<stamp>.tar.gz` and type `RESTORE` when asked.
   The script drops and recreates the `zema` database owned by the non-superuser role, restores with `--no-owner --role=zema_app`
   (so forced row-level security and policies survive), restores the media, and starts the stack.
4. Verify: `curl -fsS https://$ZEMA_DOMAIN/api/health/ready` is 200 (migrations at head); sign in; open a recording and play it;
   check the administrator *Operations* page for a live worker and an empty or draining queue.
5. If the dump is older than the running code, run migrations: the `migrate` service does this on `up`.

Restoring only media: `docker compose ... run --rm --no-deps -T --entrypoint sh api -c 'tar -xzf - -C /app/.storage' < media-<stamp>.tar.gz`.
Restoring only the database to a scratch copy for inspection: create a separate database and `pg_restore -d scratch --no-owner <dump>`.

## Restore drill (do this routinely — an untested backup is not a backup)

`node scripts/backup-drill.mjs [database]` dumps a database from the local development cluster, restores it into a scratch database
and checks: dump listable, row counts equal for ten key tables, migration revision identical, forced row-level security on every
table that had it, policy count, the content-workflow trigger, and that the application role still cannot bypass RLS. On
2026-11-28 it passed 17 checks against the development database (`zema`). For production, repeat the same steps manually with the
latest real backup in a scratch Compose project at least quarterly and record the date and result in `CHECKPOINT.md`.

## Targets (proposed — the operator must confirm they meet their needs)

RPO ≤ 24 h (daily backups; shorten the cron interval or add WAL archiving for less). RTO ≈ 1 h for a single-host restore.
Neither has been measured on production-sized data.

## Data-loss scenarios

| Scenario | Action |
| --- | --- |
| Bad deploy corrupts data | Roll back images (`scripts/rollback.sh <tag>`); if data changed incorrectly restore the pre-deploy backup that `scripts/deploy.sh` takes automatically |
| Disk lost | Provision a host, restore secrets, run the stack, restore the latest off-host backup |
| Redis lost | Restart; the worker's reconciler re-delivers queued rows from PostgreSQL |
| Accidental deletion by a user | Not recoverable from the application (deletion is real); restore from backup only with the user's consent and only into a scratch database to extract their data |
