#!/usr/bin/env node
/**
 * Production dependency audit for the JavaScript workspace. `pnpm audit` reports two advisories against the npm package
 * named "content" because OUR workspace importer lives in the directory `content/` (its real name is @zema/content, and
 * pnpm-lock.yaml lists the importer as `content: {}`; there is no dependency on the npm package). Those exact two findings
 * are recognised and ignored; anything else at high or critical severity fails the build.
 */
import { spawnSync } from 'node:child_process';

const r = spawnSync('pnpm', ['audit', '--prod', '--json'], { encoding: 'utf8', shell: process.platform === 'win32' });
let report;
try {
  report = JSON.parse(r.stdout);
} catch {
  console.error('Could not parse `pnpm audit` output (registry unreachable?).\n' + (r.stdout || r.stderr).slice(0, 500));
  process.exit(2);
}
const isWorkspaceNameCollision = (a) => a.module_name === 'content' && (a.findings ?? []).every((f) => (f.paths ?? []).every((p) => p === 'content'));
const bad = Object.values(report.advisories ?? {}).filter((a) => ['high', 'critical'].includes(a.severity) && !isWorkspaceNameCollision(a));
const ignored = Object.values(report.advisories ?? {}).filter(isWorkspaceNameCollision).length;
if (bad.length) {
  for (const a of bad) console.error(`${a.severity.toUpperCase()} ${a.module_name}@${a.vulnerable_versions}: ${a.title} (${a.url})`);
  process.exit(1);
}
console.log(`Dependency audit passed (${ignored} workspace-name false positives ignored; see header of scripts/audit-deps.mjs).`);
