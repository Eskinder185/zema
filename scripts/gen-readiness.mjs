#!/usr/bin/env node
/**
 * Regenerates the requirement table of docs/PRODUCTION_READINESS.md from docs/feature-registry.json.
 *   node scripts/gen-readiness.mjs          rewrite the generated block
 *   node scripts/gen-readiness.mjs --check  fail if it is stale (CI)
 * The classification is deliberately conservative and uses explicit lists (below) rather than guessing from prose.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const registry = JSON.parse(readFileSync(resolve(root, 'docs/feature-registry.json'), 'utf8'));
const FILE = resolve(root, 'docs/PRODUCTION_READINESS.md');

/** Verified only with synthetic signals, fake capture devices, local fakes or a single browser. */
const INSUFFICIENT = {
  'AUD-MIC-001': 'Chrome fake capture device only; no physical microphones, Bluetooth or phones',
  'AUD-LAT-002': 'Reported and click-calibrated latency; no acoustic loopback rig',
  'RT-001': 'Synthetic signals and analytic latency bound; no loopback measurement',
  'COACH-001': 'Rule thresholds not tested with real learners',
  'LEAK-001': 'Synthetic leakage only; real speaker/room paths untested',
  'STUDIO-001': 'Synthetic fixtures; no real singing recordings',
  'AUD-PITCH-002': 'Synthetic tones, vibrato and noise; no recorded voices',
  'AUD-ONSET-001': 'Synthetic percussion; no physical instruments',
  'INST-PERC-001': 'Synthetic strikes; head classification unverified on a real kebero',
  'INST-SHAKE-001': 'Synthetic shakes; device motion untested on hardware',
  'INST-STR-001': 'Synthetic plucks; real begena/krar strings unverified, chords unsupported',
  'BENCH-001': 'Synthetic benchmark',
  'BENCH-002': 'Synthetic benchmark',
  'PWA-001': 'Verified in Chrome only (not Safari/iOS/Firefox)',
  'AI-001': 'Tested against local fakes; no real provider contacted',
  'JOB-001': 'Redis backend verified with a fake only; Postgres queue verified for real',
};
/** Cannot be completed without an external service or credential. */
const BLOCKED = {
  'AUTH-002': 'Supabase project and credentials needed (JWT verification and the email/password client are unit-tested with mocks; never exercised against a live project)',
  'STO-001': 'S3/R2 adapter untested against a real bucket',
  'DEP-001': 'Docker engine unavailable: images were not built; compose files only validated with `docker compose config`',
  'DEP-002': 'No Cloudflare account/credentials: deployment adapter unexercised',
  'SEP-001': 'No separation model bundled (licence and necessity)',
  'GPU-001': 'No GPU hardware available',
};
/** Needs knowledgeable instructors or native speakers. */
const REVIEW = {
  'I18N-002': 'Native-speaker review of Amharic strings',
  'MUS-002': 'Liturgical modes need expert definition',
  'INST-AUTH-001': 'Imported/authored patterns are unverified drafts until reviewed',
  'SRC-001': 'Sources are secondary and unverified',
  'ACAD-001': 'Curriculum content awaits instructor review',
};

const classify = (r) => {
  if (BLOCKED[r.id]) return ['Blocked by an external dependency', BLOCKED[r.id], 'Not eligible until the dependency exists'];
  if (REVIEW[r.id]) return ['Awaiting human content review', REVIEW[r.id], 'Software eligible; content not publishable'];
  if (r.status === 'pending') return ['Not implemented', 'Pending', 'Not eligible'];
  if (r.status === 'partial') return ['Partially implemented', r.knownLimitations[0] ?? '', 'Eligible only with the limitation shown'];
  if (INSUFFICIENT[r.id]) return ['Implemented but insufficiently verified', INSUFFICIENT[r.id], 'Eligible as software; accuracy claims withheld'];
  if (!r.tests.length) return ['Implemented but insufficiently verified', 'No dedicated automated test is registered', 'Eligible with documented limitation'];
  return ['Fully implemented and verified', r.knownLimitations.length ? 'See limitations' : '', r.knownLimitations.length ? 'Eligible with documented limitations' : 'Eligible'];
};

const rows = registry.requirements.map((r) => ({ r, c: classify(r) }));
const counts = {};
for (const { c } of rows) counts[c[0]] = (counts[c[0]] ?? 0) + 1;
const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const cell = (r) => `${r.sourceFiles.length} files`;
const generated = [
  '<!-- GENERATED:BEGIN (scripts/gen-readiness.mjs) -->',
  '',
  '| Classification | Requirements |',
  '| --- | --- |',
  ...Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`),
  `| **Total** | **${rows.length}** |`,
  '',
  '| ID | Requirement | Phase | Classification | Implementation | Tests | Limitation / evidence note | Release eligibility |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...rows.map(({ r, c }) => `| ${r.id} | ${esc(r.title)} | ${r.phase} | ${c[0]} | ${cell(r)} | ${r.tests.length} | ${esc(c[1] || r.knownLimitations.join('; '))} | ${c[2]} |`),
  '',
  '<!-- GENERATED:END -->',
].join('\n');

const current = readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
const next = current.replace(/<!-- GENERATED:BEGIN[\s\S]*?<!-- GENERATED:END -->/, generated);
if (process.argv.includes('--check')) {
  if (next !== current) {
    console.error('docs/PRODUCTION_READINESS.md is out of date: run `node scripts/gen-readiness.mjs`.');
    process.exit(1);
  }
  console.log('Production readiness matrix is up to date.');
} else {
  writeFileSync(FILE, next);
  console.log(`Matrix written for ${rows.length} requirements:`, counts);
}
