#!/usr/bin/env node
/** Lists translation keys used in apps/web/src (static t('…') calls) that are missing from en.ts. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const files = [];
const walk = (d) =>
  readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f) && !f.includes('.test.')) files.push(p);
  });
walk(join(ROOT, 'apps/web/src'));
const used = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([a-zA-Z0-9_.-]+)'/g)) used.add(m[1]);
const src = readFileSync(join(ROOT, 'packages/i18n/src/locales/en.ts'), 'utf8');
// Crude evaluation of the base object literal, then merge the JSON phase files.
const start = src.indexOf('{', src.indexOf('const base ='));
const end = src.indexOf('} as const;');
const obj = new Function(`return ${src.slice(start, end + 1)}`)();
const merge = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = a[k] && typeof a[k] === 'object' && typeof v === 'object' ? merge(a[k], v) : v; return a; };
for (const f of readdirSync(join(ROOT, 'packages/i18n/src/locales')).filter((f) => /^phase\d+\.en\.json$/.test(f))) {
  merge(obj, JSON.parse(readFileSync(join(ROOT, 'packages/i18n/src/locales', f), 'utf8')));
}
const has = (key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj) !== undefined;
const missing = [...used].filter((k) => !has(k)).sort();
console.log(missing.join('\n') || 'all keys present');
process.exit(missing.length ? 1 : 0);
