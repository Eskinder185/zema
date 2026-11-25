#!/usr/bin/env node
/**
 * Regenerates packages/contracts from the FastAPI OpenAPI schema.
 *   pnpm contracts:generate          # write files
 *   pnpm contracts:generate --check  # fail if committed files are stale (CI)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CONTRACTS = join(ROOT, 'packages', 'contracts');
const check = process.argv.includes('--check');
const outDir = check ? mkdtempSync(join(tmpdir(), 'zema-contracts-')) : CONTRACTS;
const schemaPath = join(outDir, 'openapi.json');
const typesPath = check ? join(outDir, 'api.ts') : join(CONTRACTS, 'src', 'generated', 'api.ts');
const shell = process.platform === 'win32';

execFileSync('uv', ['run', '--package', 'zema-api', 'python', '-m', 'zema_api.cli', 'export-openapi', schemaPath], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, ZEMA_ENV: 'development' },
  shell,
});
execFileSync('pnpm', ['exec', 'openapi-typescript', schemaPath, '-o', typesPath], { cwd: CONTRACTS, stdio: 'inherit', shell });

if (check) {
  const normalize = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  const stale = [
    [schemaPath, join(CONTRACTS, 'openapi.json')],
    [typesPath, join(CONTRACTS, 'src', 'generated', 'api.ts')],
  ].filter(([fresh, committed]) => normalize(fresh) !== normalize(committed));
  rmSync(outDir, { recursive: true, force: true });
  if (stale.length) {
    console.error(`Contracts are stale: ${stale.map(([, c]) => c).join(', ')}\nRun: pnpm contracts:generate`);
    process.exit(1);
  }
  console.log('Contracts are up to date.');
}
