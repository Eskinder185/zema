#!/usr/bin/env node
/**
 * Dependency-free secret scan over files tracked by git (CI runs it on every push). It looks for private keys, cloud and
 * token formats, and long literal values assigned to secret-looking names. Known development placeholders are allow-listed
 * in scripts/secret-allowlist.json (value patterns only; never whole files). Exit code 1 if anything is found.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const allow = JSON.parse(readFileSync(resolve(import.meta.dirname, 'secret-allowlist.json'), 'utf8'));
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
const SKIP = /\.(png|jpe?g|gif|webp|woff2?|ico|wav|mp3|zip|lock|map)$|(^|\/)pnpm-lock\.yaml$|(^|\/)uv\.lock$|packages\/contracts\/src\/generated\//;

const rules = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
  ['Stripe key', /\b[sr]k_(?:live|test)_[0-9a-zA-Z]{20,}\b/],
  ['credentials in URL', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:[^\s:/@'"]{6,}@(?!localhost|127\.0\.0\.1|postgres|redis|nobody|\$\{)[^\s/'"]+/i],
  ['secret-looking assignment', /\b(?:secret|password|passwd|api[_-]?key|token|signing[_-]?key)\w*\s*[:=]\s*["']([A-Za-z0-9+/=_-]{24,})["']/i],
];

const findings = [];
for (const f of files) {
  if (SKIP.test(f)) continue;
  let text;
  try {
    text = readFileSync(resolve(root, f), 'utf8');
  } catch {
    continue;
  }
  text.split(/\r?\n/).forEach((line, i) => {
    for (const [name, re] of rules) {
      const m = re.exec(line);
      if (!m) continue;
      if (allow.some((a) => new RegExp(a).test(m[0]) || new RegExp(a).test(line))) continue;
      findings.push(`${f}:${i + 1}  ${name}`);
    }
  });
}
if (findings.length) {
  console.error(`Possible secrets (${findings.length}):\n${findings.join('\n')}`);
  process.exit(1);
}
console.log(`Secret scan clean (${files.length} tracked files).`);
