import { EXERCISES } from '../exercises';
import { BEGENA_EXERCISES, KEBERO_EXERCISES, KRAR_EXERCISES, TSENATSIL_EXERCISES } from '../instruments/catalog';
import type { AcademyKey, CurriculumLevel, LearningTrack } from './types';
import { ACADEMY_KEYS, CURRICULUM_LEVELS, hashString } from './types';

export const CURRICULUM_VERSION = 'zema.curriculum@1.0.0';

/**
 * A measurable competency. Everything shipped is ORIGINAL generic technique — it makes no claim to be
 * traditional repertoire. Prerequisites order recommendations; they never lock content.
 */
export interface Competency {
  id: string;
  academy: AcademyKey;
  level: CurriculumLevel;
  /** Competencies whose demonstration makes this one the natural next step (never a hard lock). */
  prerequisites: string[];
  /** Attempt keys that can demonstrate it. */
  exerciseKeys: string[];
  /** Instead of fixed keys: any attempt whose key starts with this prefix (e.g. the learner's own songs). */
  keyPrefix?: string;
  /** Scored attempts reaching `threshold` under ONE configuration needed per exercise. */
  threshold: number;
  needed: number;
  /** How many of the listed exercises must be demonstrated. */
  requires: number;
  tracks: LearningTrack[];
  /** Lesson version: bump when exercises/criteria change so older completions stay interpretable. */
  version: number;
  provenance: 'generic-technique';
}

const c = (
  id: string,
  academy: AcademyKey,
  level: CurriculumLevel,
  prerequisites: string[],
  exerciseKeys: string[],
  opts: Partial<Pick<Competency, 'keyPrefix' | 'requires' | 'tracks'>> = {},
): Competency => {
  return {
    id,
    academy,
    level,
    prerequisites,
    exerciseKeys,
    keyPrefix: opts.keyPrefix,
    threshold: 70,
    needed: 1,
    requires: opts.requires ?? (exerciseKeys.length >= 3 ? 2 : 1),
    tracks: opts.tracks ?? ['independent', 'instructor-led'],
    version: 1,
    provenance: 'generic-technique',
  };
};
const ex = (...ids: string[]) => ids.map((i) => `exercise:${i}`);
const inst = (p: string, ...ids: string[]) => ids.map((i) => `inst:${p}-${i}`);

export const CURRICULUM: Competency[] = [
  // Mezmur (voice)
  c('voc.hear-direction', 'mezmur', 'foundations', [], ex('higher-lower')),
  c('voc.hold-note', 'mezmur', 'foundations', [], ex('hum-tonic', 'sustain-4')),
  c('voc.match-start', 'mezmur', 'foundations', [], ex('start-note-find', 'pitch-match-three')),
  c('voc.pulse', 'mezmur', 'foundations', [], ex('pulse-ta', 'vowels-on-one')),
  c('voc.step-intervals', 'mezmur', 'beginner', ['voc.match-start'], ex('steps-up-down', 'glide-third')),
  c('voc.repeat-phrase', 'mezmur', 'beginner', ['voc.match-start', 'voc.hold-note'], ex('phrase-echo-1', 'call-answer-1')),
  c('voc.leaps', 'mezmur', 'intermediate', ['voc.step-intervals'], ex('thirds', 'fifth-leap', 'glide-fifth')),
  c('voc.phrase-memory', 'mezmur', 'intermediate', ['voc.repeat-phrase'], ex('phrase-echo-2', 'call-answer-2')),
  c('voc.steady-voice', 'mezmur', 'intermediate', ['voc.hold-note'], ex('steady-hold')),
  c('voc.own-phrase', 'mezmur', 'intermediate', ['voc.repeat-phrase'], [], { keyPrefix: 'song:', requires: 1, tracks: ['independent'] }),
  c('voc.wide-leaps', 'mezmur', 'advanced', ['voc.leaps'], ex('octave-leap')),
  // Kebero
  c('keb.pulse', 'kebero', 'foundations', [], inst('kebero', 'left-pulse', 'right-pulse', 'hold-the-pulse')),
  c('keb.alternate', 'kebero', 'foundations', ['keb.pulse'], inst('kebero', 'alternate-slow', 'alternate-accent')),
  c('keb.rests-accents', 'kebero', 'foundations', ['keb.pulse'], inst('kebero', 'rests-left', 'rests-right', 'accent-first')),
  c('keb.eighths', 'kebero', 'beginner', ['keb.alternate'], inst('kebero', 'eighths-alternate', 'double-left')),
  c('keb.offbeat', 'kebero', 'beginner', ['keb.rests-accents'], inst('kebero', 'offbeat-answer', 'offbeats-only', 'call-and-rest')),
  c('keb.meter', 'kebero', 'intermediate', ['keb.eighths'], inst('kebero', 'waltz-accent', 'triplet-groups')),
  c('keb.fast-subdivision', 'kebero', 'advanced', ['keb.meter'], inst('kebero', 'sixteenth-run', 'accented-eighths')),
  c('keb.displaced-accent', 'kebero', 'advanced', ['keb.offbeat', 'keb.meter'], inst('kebero', 'shifted-accent', 'hidden-downbeat', 'mixed-coordination')),
  // Tsenatsil
  c('tsn.steady', 'tsenatsil', 'foundations', [], inst('tsenatsil', 'steady-60', 'steady-72', 'four-count-breath')),
  c('tsn.rests', 'tsenatsil', 'foundations', ['tsn.steady'], inst('tsenatsil', 'rest-every-other', 'rest-on-four', 'two-then-rest')),
  c('tsn.accents', 'tsenatsil', 'foundations', ['tsn.steady'], inst('tsenatsil', 'accent-first', 'accent-pairs')),
  c('tsn.pairs', 'tsenatsil', 'beginner', ['tsn.steady'], inst('tsenatsil', 'eighth-pairs', 'long-short')),
  c('tsn.offbeat', 'tsenatsil', 'beginner', ['tsn.rests'], inst('tsenatsil', 'offbeat', 'call-and-rest')),
  c('tsn.meter', 'tsenatsil', 'intermediate', ['tsn.pairs'], inst('tsenatsil', 'waltz', 'triplets')),
  c('tsn.accent-shift', 'tsenatsil', 'intermediate', ['tsn.accents'], inst('tsenatsil', 'accent-shift')),
  c('tsn.fast', 'tsenatsil', 'advanced', ['tsn.meter'], inst('tsenatsil', 'steady-fast', 'sixteenths')),
  c('tsn.syncopation', 'tsenatsil', 'advanced', ['tsn.offbeat', 'tsn.meter'], inst('tsenatsil', 'syncopated-gaps', 'hidden-beat', 'long-form')),
  // Begena
  c('beg.tune', 'begena', 'foundations', [], ['tune:begena'], { requires: 1 }),
  c('beg.single-strings', 'begena', 'foundations', [], inst('begena', 'string-1', 'string-2', 'string-3', 'pluck-and-listen', 'repeat-note')),
  c('beg.order', 'begena', 'foundations', ['beg.single-strings'], inst('begena', 'first-three-up', 'first-three-down', 'slow-alternate')),
  c('beg.pairs-runs', 'begena', 'beginner', ['beg.order'], inst('begena', 'alternate-pair', 'string-run-up', 'string-run-down')),
  c('beg.low-high', 'begena', 'beginner', ['beg.order'], inst('begena', 'low-high-pairs', 'call-and-rest', 'eighth-alternate')),
  c('beg.accent', 'begena', 'intermediate', ['beg.pairs-runs'], inst('begena', 'accented-run', 'skip-pattern')),
  c('beg.motif', 'begena', 'advanced', ['beg.accent', 'beg.low-high'], inst('begena', 'drone-melody', 'accent-phrases', 'wide-intervals', 'eighth-run')),
  // Krar
  c('kra.tune', 'krar', 'foundations', [], ['tune:krar'], { requires: 1 }),
  c('kra.single-strings', 'krar', 'foundations', [], inst('krar', 'string-1', 'string-2', 'string-3', 'repeat-note')),
  c('kra.order', 'krar', 'foundations', ['kra.single-strings'], inst('krar', 'up-the-strings', 'down-the-strings')),
  c('kra.strum', 'krar', 'foundations', ['kra.single-strings'], inst('krar', 'strum-pulse', 'strum-and-mute')),
  c('kra.pairs-runs', 'krar', 'beginner', ['kra.order'], inst('krar', 'alternate-pair', 'five-string-run')),
  c('kra.motif', 'krar', 'beginner', ['kra.order'], inst('krar', 'repeated-motif', 'motif-with-rest', 'call-and-rest')),
  c('kra.strum-mix', 'krar', 'intermediate', ['kra.strum', 'kra.pairs-runs'], inst('krar', 'strum-accents', 'pluck-strum-mix')),
  c('kra.six-strings', 'krar', 'advanced', ['kra.pairs-runs'], inst('krar', 'six-string-run', 'eighth-motif', 'accented-motif')),
  c('kra.syncopation', 'krar', 'advanced', ['kra.strum-mix', 'kra.motif'], inst('krar', 'syncopated-strum', 'motif-and-strum')),
];

export const competencyById = (id: string): Competency | undefined => CURRICULUM.find((x) => x.id === id);
export const competenciesFor = (academy: AcademyKey, level?: CurriculumLevel): Competency[] =>
  CURRICULUM.filter((x) => x.academy === academy && (!level || x.level === level));

/** Portable, hashable description of the curriculum (for lesson versions and instructor-authored packages). */
export function curriculumManifest(curriculum: Competency[] = CURRICULUM) {
  const body = curriculum.map((x) => ({ id: x.id, academy: x.academy, level: x.level, version: x.version, prerequisites: x.prerequisites, exerciseKeys: x.exerciseKeys, keyPrefix: x.keyPrefix ?? null, threshold: x.threshold, needed: x.needed, requires: x.requires }));
  return { schema: 'zema.curriculum-manifest/1' as const, version: CURRICULUM_VERSION, competencies: body, hash: hashString(JSON.stringify(body)).toString(16) };
}

const validKeys = (): Set<string> => {
  const s = new Set<string>();
  for (const e of EXERCISES) s.add(`exercise:${e.id}`);
  for (const l of [KEBERO_EXERCISES, TSENATSIL_EXERCISES, BEGENA_EXERCISES, KRAR_EXERCISES]) for (const e of l) s.add(`inst:${e.id}`);
  s.add('tune:begena');
  s.add('tune:krar');
  return s;
};

/** Structural validation: unique ids, existing prerequisites/keys, acyclic, prerequisites never at a higher level. */
export function validateCurriculum(curriculum: Competency[] = CURRICULUM): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const keys = validKeys();
  const levelIndex = (l: CurriculumLevel) => CURRICULUM_LEVELS.indexOf(l);
  for (const x of curriculum) {
    if (ids.has(x.id)) errors.push(`duplicate id ${x.id}`);
    ids.add(x.id);
  }
  for (const x of curriculum) {
    if (!x.keyPrefix && !x.exerciseKeys.length) errors.push(`${x.id}: no evidence source`);
    for (const k of x.exerciseKeys) if (!keys.has(k)) errors.push(`${x.id}: unknown exercise ${k}`);
    if (x.requires < 1 || x.requires > Math.max(1, x.exerciseKeys.length)) errors.push(`${x.id}: invalid requires`);
    for (const p of x.prerequisites) {
      const pc = curriculum.find((y) => y.id === p);
      if (!pc) errors.push(`${x.id}: unknown prerequisite ${p}`);
      else {
        if (pc.academy !== x.academy) errors.push(`${x.id}: cross-academy prerequisite ${p}`);
        if (levelIndex(pc.level) > levelIndex(x.level)) errors.push(`${x.id}: prerequisite ${p} is a higher level`);
      }
    }
  }
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    for (const p of curriculum.find((y) => y.id === id)?.prerequisites ?? []) if (visit(p)) return true;
    state.set(id, 2);
    return false;
  };
  for (const x of curriculum) if (visit(x.id)) errors.push(`cycle through ${x.id}`);
  for (const a of ACADEMY_KEYS) for (const l of CURRICULUM_LEVELS.slice(0, 1)) if (!curriculum.some((x) => x.academy === a && x.level === l)) errors.push(`${a}: no ${l} competencies`);
  return errors;
}
