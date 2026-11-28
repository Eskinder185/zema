#!/usr/bin/env node
/**
 * Restore drill against the LOCAL development cluster (`pnpm db:local`): dumps a database in custom format, restores it into a
 * scratch database and proves the restore is faithful — row counts match, migrations are at the same revision, row-level
 * security and forced RLS survived, and the application role still cannot bypass it. Uses the same pg_dump/pg_restore flags as
 * scripts/backup.sh. Usage: node scripts/backup-drill.mjs [sourceDb=zema_test]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = process.env.ZEMA_LOCAL_PG_PORT ?? '54329';
const source = process.argv[2] ?? 'zema_test';
const scratch = 'zema_restore_drill';
const isWin = process.platform === 'win32';

function bin(name) {
  const exe = isWin ? `${name}.exe` : name;
  const dirs = [];
  if (process.env.PG_BIN) dirs.push(process.env.PG_BIN);
  if (isWin && existsSync('C:/Program Files/PostgreSQL')) for (const v of readdirSync('C:/Program Files/PostgreSQL').sort((a, b) => Number(b) - Number(a))) dirs.push(`C:/Program Files/PostgreSQL/${v}/bin`);
  for (const v of ['17', '16', '15']) dirs.push(`/usr/lib/postgresql/${v}/bin`);
  for (const d of dirs) if (existsSync(join(d, exe))) return join(d, exe);
  return exe;
}
const env = { ...process.env, PGPASSWORD: 'zema' };
const common = ['-h', '127.0.0.1', '-p', PORT, '-U', 'zema'];
const sh = (name, args) => execFileSync(bin(name), [...common, ...args], { env, encoding: 'utf8' }).trim();
const sql = (db, q) => sh('psql', ['-d', db, '-tAc', q]);

const dir = mkdtempSync(join(tmpdir(), 'zema-drill-'));
const dump = join(dir, 'drill.dump');
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

try {
  sh('pg_dump', ['-d', source, '--format=custom', '--no-owner', '--compress=6', '-f', dump]);
  check('dump created', existsSync(dump) && statSync(dump).size > 1000, `${Math.round(statSync(dump).size / 1024)} KiB`);
  check('dump is listable', sh('pg_restore', ['--list', dump]).includes('TABLE'));

  sql('postgres', `DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)`);
  sql('postgres', `CREATE DATABASE ${scratch} OWNER zema_app ENCODING 'UTF8'`);
  sh('pg_restore', ['-d', scratch, '--no-owner', '--role=zema_app', '--exit-on-error', dump]);

  const tables = ['users', 'user_roles', 'library_items', 'practice_sessions', 'content_items', 'content_versions', 'audit_events', 'shares', 'lyrics_documents', 'analysis_algorithms'];
  for (const t of tables) {
    const a = sql(source, `SELECT count(*) FROM ${t}`);
    const b = sql(scratch, `SELECT count(*) FROM ${t}`);
    check(`rows match: ${t}`, a === b, `${a} → ${b}`);
  }
  check('migration revision matches', sql(source, 'SELECT version_num FROM alembic_version') === sql(scratch, 'SELECT version_num FROM alembic_version'), sql(scratch, 'SELECT version_num FROM alembic_version'));
  const rls = sql(scratch, "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity");
  const rlsSource = sql(source, "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity");
  check('forced row-level security preserved', rls === rlsSource && Number(rls) > 15, `${rls} tables`);
  check('policies preserved', sql(scratch, 'SELECT count(*) FROM pg_policies') === sql(source, 'SELECT count(*) FROM pg_policies'), `${sql(scratch, 'SELECT count(*) FROM pg_policies')} policies`);
  check('workflow guard trigger preserved', sql(scratch, "SELECT count(*) FROM pg_trigger WHERE tgname='content_items_guard'") === '1');
  check('app role still cannot bypass RLS', sql(scratch, "SELECT NOT (rolsuper OR rolbypassrls) FROM pg_roles WHERE rolname='zema_app'") === 't');
} finally {
  try {
    sql('postgres', `DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)`);
  } catch {
    /* best effort */
  }
  rmSync(dir, { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(failed ? `\nRestore drill FAILED (${failed} checks)` : `\nRestore drill passed (${results.length} checks)`);
process.exit(failed ? 1 : 0);
