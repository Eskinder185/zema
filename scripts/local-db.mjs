#!/usr/bin/env node
/**
 * Project-local PostgreSQL cluster for development without Docker.
 * Uses the PostgreSQL binaries already installed on the machine (initdb, pg_ctl).
 * Data lives in .data/pg (git-ignored); listens on 127.0.0.1 only.
 *
 *   pnpm db:local init     # create cluster + zema and zema_test databases
 *   pnpm db:local start | stop | status
 *   pnpm db:local reset    # DROP and recreate both databases (destroys local data)
 *
 * Development credentials (admin zema/zema, app zema_app/zema) must never be used elsewhere.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const DATA = join(ROOT, '.data', 'pg');
const LOG = join(ROOT, '.data', 'pg.log');
const PORT = process.env.ZEMA_LOCAL_PG_PORT ?? '54329';
const isWin = process.platform === 'win32';

function findBin(name) {
  const exe = isWin ? `${name}.exe` : name;
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(join(process.env.PG_BIN, exe));
  if (isWin) {
    const base = 'C:/Program Files/PostgreSQL';
    if (existsSync(base)) {
      for (const v of readdirSync(base).sort((a, b) => Number(b) - Number(a))) candidates.push(join(base, v, 'bin', exe));
    }
  } else {
    for (const v of ['17', '16', '15']) candidates.push(`/usr/lib/postgresql/${v}/bin/${exe}`);
  }
  for (const c of candidates) if (existsSync(c)) return c;
  const which = spawnSync(isWin ? 'where' : 'which', [name], { encoding: 'utf8' });
  if (which.status === 0) return which.stdout.split(/\r?\n/)[0].trim();
  throw new Error(`Cannot find ${name}. Install PostgreSQL 15+ or set PG_BIN.`);
}

const run = (bin, args, opts = {}) => execFileSync(findBin(bin), args, { stdio: 'inherit', ...opts });
const env = { ...process.env, PGPASSWORD: 'zema' };

function init() {
  if (existsSync(join(DATA, 'PG_VERSION'))) {
    console.log(`Cluster already initialised at ${DATA}`);
  } else {
    mkdirSync(DATA, { recursive: true });
    const pwfile = join(tmpdir(), `zema-pw-${process.pid}`);
    writeFileSync(pwfile, 'zema\n');
    try {
      run('initdb', ['-D', DATA, '-U', 'zema', '--pwfile', pwfile, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C']);
    } finally {
      rmSync(pwfile, { force: true });
    }
  }
  start();
  ensureAppRole();
  for (const db of ['zema', 'zema_test']) createDatabase(db);
  console.log(`
Local PostgreSQL ready (application role zema_app — not a superuser, so RLS applies):
  ZEMA_DATABASE_URL=postgresql+psycopg://zema_app:zema@127.0.0.1:${PORT}/zema
  ZEMA_TEST_DATABASE_URL=postgresql+psycopg://zema_app:zema@127.0.0.1:${PORT}/zema_test`);
}

const psql = (sql, db = 'postgres') =>
  execFileSync(findBin('psql'), ['-h', '127.0.0.1', '-p', PORT, '-U', 'zema', '-d', db, '-v', 'ON_ERROR_STOP=1', '-tAc', sql], { env, encoding: 'utf8' }).trim();

/** The API/migrations role must NOT be a superuser or have BYPASSRLS, otherwise RLS is silently skipped. */
function ensureAppRole() {
  if (psql("SELECT 1 FROM pg_roles WHERE rolname='zema_app'") !== '1') {
    psql("CREATE ROLE zema_app LOGIN PASSWORD 'zema' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB");
  }
}

function createDatabase(db) {
  if (psql(`SELECT 1 FROM pg_database WHERE datname='${db}'`) !== '1') {
    psql(`CREATE DATABASE ${db} OWNER zema_app ENCODING 'UTF8'`);
  }
  psql(`ALTER DATABASE ${db} OWNER TO zema_app`);
  psql('ALTER SCHEMA public OWNER TO zema_app', db);
}

function reset() {
  start();
  ensureAppRole();
  for (const db of ['zema', 'zema_test']) {
    psql(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
    createDatabase(db);
  }
  console.log('Local databases recreated (all data removed).');
}

function status() {
  const r = spawnSync(findBin('pg_ctl'), ['status', '-D', DATA], { encoding: 'utf8' });
  return r.status === 0;
}

function start() {
  if (status()) return console.log('Local PostgreSQL is already running.');
  // stdio must not be inherited: on Windows the server would keep our pipes open and hang the caller.
  run('pg_ctl', ['start', '-D', DATA, '-l', LOG, '-w', '-o', `-p ${PORT} -c listen_addresses=127.0.0.1`], { stdio: 'ignore' });
  console.log(`Local PostgreSQL started on 127.0.0.1:${PORT} (log: ${LOG})`);
}

function stop() {
  if (!status()) return console.log('Local PostgreSQL is not running.');
  run('pg_ctl', ['stop', '-D', DATA, '-m', 'fast', '-w']);
}

const cmd = process.argv[2] ?? 'status';
try {
  if (cmd === 'init') init();
  else if (cmd === 'reset') reset();
  else if (cmd === 'start') start();
  else if (cmd === 'stop') stop();
  else if (cmd === 'status') console.log(status() ? `running on 127.0.0.1:${PORT}` : 'stopped');
  else throw new Error(`Unknown command ${cmd}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
