#!/usr/bin/env node
/** Checks required tools and installs dependencies. `pnpm bootstrap` (or scripts/bootstrap.ps1 / .sh). */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const shell = process.platform === 'win32';
const tools = [
  ['node', ['--version'], true, 'https://nodejs.org (22 LTS)'],
  ['pnpm', ['--version'], true, 'corepack enable'],
  ['uv', ['--version'], true, 'https://docs.astral.sh/uv/'],
  ['git', ['--version'], true, 'https://git-scm.com'],
  ['docker', ['--version'], false, 'optional: Docker Desktop for Postgres/Redis'],
  ['psql', ['--version'], false, 'optional: PostgreSQL client (pnpm db:local needs PostgreSQL binaries)'],
  ['ffmpeg', ['-version'], false, 'optional locally (decoding compressed uploads, Phase 3); included in Docker image'],
];
let missing = 0;
for (const [cmd, args, required, hint] of tools) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell });
  const ok = r.status === 0;
  console.log(`${ok ? '✔' : required ? '✖' : '–'} ${cmd.padEnd(7)} ${ok ? r.stdout.split(/\r?\n/)[0] : hint}`);
  if (!ok && required) missing++;
}
if (missing) {
  console.error(`\n${missing} required tool(s) missing.`);
  process.exit(1);
}
if (!existsSync(resolve(ROOT, '.env'))) {
  copyFileSync(resolve(ROOT, '.env.example'), resolve(ROOT, '.env'));
  console.log('\nCreated .env from .env.example (edit database/redis URLs as needed).');
}
execFileSync('pnpm', ['install', '--frozen-lockfile'], { cwd: ROOT, stdio: 'inherit', shell });
execFileSync('uv', ['sync', '--frozen'], { cwd: ROOT, stdio: 'inherit', shell });
console.log('\nDone. Next: pnpm docker:up (or pnpm db:local init), pnpm db:migrate, pnpm db:seed, pnpm dev');
