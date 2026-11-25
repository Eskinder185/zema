#!/usr/bin/env node
/**
 * Validates docs/feature-registry.json: unique IDs, valid statuses, referenced
 * source/test files exist, and every route's requirement IDs are registered
 * with a consistent status (planned routes ⇒ pending requirements).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const registry = JSON.parse(readFileSync(join(ROOT, 'docs', 'feature-registry.json'), 'utf8'));
const errors = [];
const ids = new Map();

for (const r of registry.requirements) {
  if (ids.has(r.id)) errors.push(`duplicate id ${r.id}`);
  ids.set(r.id, r);
  if (!registry.statuses.includes(r.status)) errors.push(`${r.id}: invalid status ${r.status}`);
  if (![1, 2, 3, 4, 5].includes(r.phase)) errors.push(`${r.id}: invalid phase ${r.phase}`);
  for (const f of [...r.sourceFiles, ...r.tests]) if (!existsSync(join(ROOT, f))) errors.push(`${r.id}: missing file ${f}`);
  if (r.status === 'implemented' && r.phase === 1 && r.tests.length === 0 && r.knownLimitations.length === 0) {
    errors.push(`${r.id}: implemented without tests must document a limitation`);
  }
}

// Cross-check the route table (parsed textually to stay dependency-free).
const routesSrc = readFileSync(join(ROOT, 'apps', 'web', 'src', 'app', 'routes.ts'), 'utf8');
const routeRe = /\{ id: '(\w+)', path: '([^']+)'[^}]*status: '(\w+)'[^}]*requirementIds: \[([^\]]*)\]/g;
let count = 0;
for (const m of routesSrc.matchAll(routeRe)) {
  count++;
  const [, id, , status, reqList] = m;
  for (const req of reqList.split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean)) {
    const r = ids.get(req);
    if (!r) errors.push(`route ${id}: unknown requirement ${req}`);
    else if (status === 'planned' && r.status !== 'pending') errors.push(`route ${id} is planned but ${req} is ${r.status}`);
  }
}
if (count < 20) errors.push(`expected ≥20 routes in routes.ts, parsed ${count}`);

if (errors.length) {
  console.error(`Feature registry check failed:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
const by = (s) => registry.requirements.filter((r) => r.status === s).length;
console.log(`Feature registry OK: ${ids.size} requirements (${by('implemented')} implemented, ${by('partial')} partial, ${by('pending')} pending), ${count} routes cross-checked.`);
