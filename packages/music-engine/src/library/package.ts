/**
 * Portable lesson packages (`zema.lesson-package/1`): plain JSON, text only. Importing never executes
 * anything, never touches the file system, and always yields UNVERIFIED DRAFT content pending review —
 * a package cannot declare itself reviewed or traditional. Documented in docs/LESSON_PACKAGE_SCHEMA.md.
 */
import { validatePatternDef } from '../instruments/events';
import type { RhythmPatternDef } from '../instruments/events';
import { validateTuningProfile } from '../instruments/tuning';
import type { TuningProfile } from '../instruments/tuning';
import { hashString } from '../learning/types';
import type { AcademyKey, CurriculumLevel } from '../learning/types';
import { ACADEMY_KEYS, CURRICULUM_LEVELS } from '../learning/types';
import { LYRICS_SCHEMA, sanitizeText, validateLyrics } from './lyrics';
import type { LyricsDoc } from './lyrics';

export const PACKAGE_SCHEMA = 'zema.lesson-package/1';
export const MAX_PACKAGE_BYTES = 1_000_000;
export const MAX_ITEMS = 100;

export type PackageItem =
  | { type: 'rhythm-pattern'; pattern: RhythmPatternDef }
  | { type: 'tuning-profile'; profile: TuningProfile }
  | { type: 'lyrics'; lyrics: LyricsDoc }
  | { type: 'note'; text: string };

export interface LessonPackage {
  schema: typeof PACKAGE_SCHEMA;
  id: string;
  title: string;
  description: string;
  academy: AcademyKey;
  level: CurriculumLevel;
  version: number;
  author: string;
  license: { holder: string; statement: string };
  items: PackageItem[];
  /** Always forced on import. */
  provenance: 'unverified-draft';
  review: 'pending';
}

const FORBIDDEN_KEYS = /^(__proto__|constructor|prototype|script|scripts|eval|exec|command|cmd|href|src|url|uri|path|filepath|file|filename|mediaRefs|media|binary|data|base64|import|require|on[a-z]+)$/i;
const DANGEROUS_STRING = /(<\s*\/?\s*[a-z][^>]*>|javascript:|vbscript:|data:\s*text\/html|file:\/\/|\.\.[\\/]|^[a-z]:[\\/]|^[\\/]{1,2}[^\s])/i;

function scan(value: unknown, path: string, depth = 0): void {
  if (depth > 12) throw new RangeError(`${path}: nesting too deep`);
  if (typeof value === 'string') {
    if (DANGEROUS_STRING.test(value.trim())) throw new RangeError(`${path}: contains markup, a URL scheme or a file path`);
    sanitizeText(value);
    return;
  }
  if (Array.isArray(value)) return value.forEach((v, i) => scan(v, `${path}[${i}]`, depth + 1));
  if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.test(k)) throw new RangeError(`${path}.${k}: field not allowed in packages`);
      scan(v, `${path}.${k}`, depth + 1);
    }
}

const str = (v: unknown, name: string, max: number, min = 1): string => {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw new RangeError(`${name} must be a string of ${min}–${max} characters`);
  return sanitizeText(v);
};

export function parseLessonPackage(input: string | unknown): LessonPackage {
  let raw: unknown = input;
  if (typeof input === 'string') {
    if (new TextEncoder().encode(input).length > MAX_PACKAGE_BYTES) throw new RangeError('Package is larger than 1 MB');
    raw = JSON.parse(input, (k, v) => {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') throw new RangeError(`${k}: field not allowed in packages`);
      return v as unknown;
    });
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('Package must be a JSON object');
  scan(raw, 'package');
  const p = raw as Record<string, unknown>;
  if (p.schema !== PACKAGE_SCHEMA) throw new RangeError(`Unsupported schema (expected ${PACKAGE_SCHEMA})`);
  const id = str(p.id, 'id', 64, 2);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new RangeError('id must be lowercase letters, digits and hyphens');
  if (!ACADEMY_KEYS.includes(p.academy as AcademyKey)) throw new RangeError('Unknown academy');
  if (!CURRICULUM_LEVELS.includes(p.level as CurriculumLevel)) throw new RangeError('Unknown level');
  if (!Number.isInteger(p.version) || (p.version as number) < 1) throw new RangeError('version must be a positive integer');
  const lic = p.license as Record<string, unknown> | undefined;
  if (!lic || typeof lic !== 'object') throw new RangeError('license is required (holder and statement)');
  if (!Array.isArray(p.items) || p.items.length > MAX_ITEMS) throw new RangeError(`items must be an array of at most ${MAX_ITEMS}`);
  const items = p.items.map((it, i): PackageItem => {
    const o = it as Record<string, unknown>;
    switch (o?.type) {
      case 'rhythm-pattern': {
        const pattern = validatePatternDef(o.pattern);
        return { type: 'rhythm-pattern', pattern };
      }
      case 'tuning-profile':
        return { type: 'tuning-profile', profile: validateTuningProfile(o.profile) };
      case 'lyrics': {
        const l = o.lyrics as LyricsDoc;
        if (!l || l.schema !== LYRICS_SCHEMA || !Array.isArray(l.lines)) throw new RangeError(`items[${i}]: invalid lyrics`);
        const errors = validateLyrics(l);
        if (errors.length) throw new RangeError(`items[${i}]: ${errors[0]}`);
        // Imported lyrics are never marked reviewed.
        return { type: 'lyrics', lyrics: { ...l, review: { status: 'unreviewed', history: [...(l.review?.history ?? []), { at: new Date().toISOString(), by: 'package-import', action: 'import', note: `from package ${id}` }] } } };
      }
      case 'note':
        return { type: 'note', text: str(o.text, `items[${i}].text`, 2000) };
      default:
        throw new RangeError(`items[${i}]: unknown item type`);
    }
  });
  return {
    schema: PACKAGE_SCHEMA,
    id,
    title: str(p.title, 'title', 120),
    description: str(p.description ?? 'No description', 'description', 2000),
    academy: p.academy as AcademyKey,
    level: p.level as CurriculumLevel,
    version: p.version as number,
    author: str(p.author ?? 'unknown', 'author', 120),
    license: { holder: str(lic.holder, 'license.holder', 200), statement: str(lic.statement, 'license.statement', 1000) },
    items,
    provenance: 'unverified-draft',
    review: 'pending',
  };
}

export function exportLessonPackage(meta: Omit<LessonPackage, 'schema' | 'provenance' | 'review'>): string {
  const pkg: LessonPackage = { ...meta, schema: PACKAGE_SCHEMA, provenance: 'unverified-draft', review: 'pending' };
  parseLessonPackage(JSON.stringify(pkg)); // an export must itself be importable
  return JSON.stringify(pkg, null, 2);
}

export const packageHash = (pkg: LessonPackage): string => hashString(JSON.stringify(pkg)).toString(16);
