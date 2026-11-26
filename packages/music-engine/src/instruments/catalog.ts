/**
 * Original, generic TECHNIQUE exercises for the four instrument academies.
 *
 * These are not traditional Ethiopian Orthodox rhythms, strokes, sequences or
 * liturgical repertoire and are labelled `generic-technique` everywhere. Head
 * positions ("left"/"right") are neutral practice labels, not traditional stroke
 * names. Reviewed traditional content must arrive through the instructor import
 * workflow (empty collection by default — see TRADITIONAL_COLLECTION).
 */
import type { InstrumentId, RhythmPatternDef } from './events';

type Level = 1 | 2 | 3;
const mk =
  (instrument: InstrumentId, beatsPerBar = 4) =>
  (id: string, level: Level, bpm: number, grid: number, steps: string, focus: string, bar = beatsPerBar): RhythmPatternDef => ({
    id: `${instrument}-${id}`,
    instrument,
    level,
    provenance: 'generic-technique',
    bpm,
    beatsPerBar: bar,
    grid,
    steps,
    focus,
    review: 'not-required',
  });

const K = mk('kebero');
export const KEBERO_EXERCISES: RhythmPatternDef[] = [
  // Level 1 — orientation, single strikes, alternation, steady pulse
  K('left-pulse', 1, 60, 1, 'l l l l l l l l', 'single'),
  K('right-pulse', 1, 60, 1, 'r r r r r r r r', 'single'),
  K('alternate-slow', 1, 66, 1, 'l r l r l r l r', 'alternate'),
  K('rests-left', 1, 66, 1, 'l . l . l . l .', 'rests'),
  K('rests-right', 1, 66, 1, 'r . r . r . r .', 'rests'),
  K('accent-first', 1, 72, 1, 'L l l l L l l l', 'accent'),
  K('alternate-accent', 1, 72, 1, 'L r l r L r l r', 'accent'),
  K('hold-the-pulse', 1, 72, 1, 'l r . r l r . r', 'pulse'),
  // Level 2 — subdivisions, accents, syncopation, call and response
  K('eighths-alternate', 2, 76, 2, 'l r l r l r l r l r l r l r l r', 'subdivision'),
  K('double-left', 2, 80, 1, 'l l r . l l r .', 'repeat'),
  K('offbeat-answer', 2, 72, 2, 'l . r . l . r . l . r . l . r .', 'offbeat'),
  K('offbeats-only', 2, 70, 2, '. l . r . l . r . l . r . l . r', 'syncopation'),
  K('waltz-accent', 2, 84, 1, 'L l r L l r L l r', 'meter3', 3),
  K('triplet-groups', 2, 68, 3, 'L l r L l r L l r L l r', 'triplet'),
  K('call-and-rest', 2, 76, 1, 'L l r . . . . . L l r . . . . .', 'callresponse'),
  // Level 3 — faster subdivisions, coordination, rest placement
  K('sixteenth-run', 3, 64, 4, 'l r l r l r l r l r l r l r l r l r l r l r l r l r l r l r l r', 'subdivision'),
  K('accented-eighths', 3, 88, 2, 'L r l r L r l r L r l r L r l r', 'accent'),
  K('shifted-accent', 3, 84, 2, 'l L r l l L r l l L r l l L r l', 'accentshift'),
  K('hidden-downbeat', 3, 80, 2, '. . l r . . l r . . l r . . l r', 'syncopation'),
  K('mixed-coordination', 3, 76, 2, 'L r l . r L . r l r L . r l . R', 'coordination'),
];

const T = mk('tsenatsil');
export const TSENATSIL_EXERCISES: RhythmPatternDef[] = [
  // Level 1
  T('steady-60', 1, 60, 1, 'x x x x x x x x', 'pulse'),
  T('steady-72', 1, 72, 1, 'x x x x x x x x', 'pulse'),
  T('rest-every-other', 1, 66, 1, 'x . x . x . x .', 'rests'),
  T('rest-on-four', 1, 72, 1, 'x x x . x x x .', 'rests'),
  T('accent-first', 1, 72, 1, 'X x x x X x x x', 'accent'),
  T('accent-pairs', 1, 76, 1, 'X x X x X x X x', 'accent'),
  T('two-then-rest', 1, 76, 1, 'x x . . x x . .', 'rests'),
  T('four-count-breath', 1, 66, 1, 'X x x x . . . . X x x x . . . .', 'rests'),
  // Level 2
  T('eighth-pairs', 2, 72, 2, 'x x x x x x x x x x x x x x x x', 'subdivision'),
  T('offbeat', 2, 72, 2, '. x . x . x . x . x . x . x . x', 'offbeat'),
  T('long-short', 2, 72, 2, 'x . x x x . x x x . x x x . x x', 'subdivision'),
  T('waltz', 2, 80, 1, 'X x x X x x X x x', 'meter3', 3),
  T('triplets', 2, 64, 3, 'X x x X x x X x x X x x', 'triplet'),
  T('call-and-rest', 2, 76, 1, 'X x x . . . . . X x x . . . . .', 'callresponse'),
  T('accent-shift', 2, 80, 2, 'x X x x x X x x x X x x x X x x', 'accentshift'),
  // Level 3
  T('steady-fast', 3, 100, 1, 'x x x x x x x x x x x x x x x x', 'pulse'),
  T('sixteenths', 3, 60, 4, 'x x x x x x x x x x x x x x x x x x x x x x x x', 'subdivision'),
  T('syncopated-gaps', 3, 84, 2, 'X . x x . x X . x x . x', 'syncopation'),
  T('hidden-beat', 3, 84, 2, '. . x x . . x x . . x x . . x x', 'syncopation'),
  T('long-form', 3, 76, 2, 'X x x . x x X . x x x . X x . x', 'coordination'),
];

const B = mk('begena');
/** String numbers follow the active tuning profile numbering; patterns only fix an ORDER of plucks. */
export const BEGENA_EXERCISES: RhythmPatternDef[] = [
  // Level 1 — identify strings, single plucks, repeated notes
  B('string-1', 1, 54, 1, '1 . . . 1 . . . 1 . . . 1 . . .', 'single'),
  B('string-2', 1, 54, 1, '2 . . . 2 . . . 2 . . . 2 . . .', 'single'),
  B('string-3', 1, 54, 1, '3 . . . 3 . . . 3 . . . 3 . . .', 'single'),
  B('first-three-up', 1, 54, 1, '1 . 2 . 3 . . . 3 . 2 . 1 . . .', 'sequence'),
  B('first-three-down', 1, 54, 1, '3 . 2 . 1 . . . 1 . 2 . 3 . . .', 'sequence'),
  B('repeat-note', 1, 60, 1, '1 1 1 1 2 2 2 2', 'repeat'),
  B('slow-alternate', 1, 54, 1, '1 . 3 . 1 . 3 .', 'alternate'),
  B('pluck-and-listen', 1, 48, 1, '2 . . . . . . . 4 . . . . . . . 2 . . . . . . . 4 . . . . . . .', 'sustain'),
  // Level 2 — alternation, runs, drone-like relationships (generic, not a claim about tradition)
  B('alternate-pair', 2, 66, 1, '1 3 1 3 1 3 1 3', 'alternate'),
  B('string-run-up', 2, 66, 1, '1 2 3 4 5 4 3 2', 'sequence'),
  B('string-run-down', 2, 66, 1, '5 4 3 2 1 2 3 4', 'sequence'),
  B('low-high-pairs', 2, 60, 1, '1 5 1 5 2 5 2 5', 'drone'),
  B('call-and-rest', 2, 60, 1, '1 2 3 . . . . . 3 2 1 . . . . .', 'callresponse'),
  B('accented-run', 2, 66, 1, '^1 2 3 2 ^1 2 3 2', 'accent'),
  B('eighth-alternate', 2, 60, 2, '1 3 1 3 1 3 1 3 2 4 2 4 2 4 2 4', 'subdivision'),
  // Level 3
  B('skip-pattern', 3, 72, 1, '1 3 2 4 3 5 4 6', 'sequence'),
  B('wide-intervals', 3, 66, 1, '1 5 2 6 3 7 4 8', 'sequence'),
  B('eighth-run', 3, 66, 2, '1 2 3 4 5 6 5 4 3 2 1 2 3 4 5 6', 'subdivision'),
  B('drone-melody', 3, 66, 2, '1 . 4 5 1 . 5 4 1 . 3 4 1 . 4 3', 'drone'),
  B('accent-phrases', 3, 72, 2, '^1 2 3 . ^3 2 1 . ^2 3 4 . ^4 3 2 .', 'accent'),
];

const R = mk('krar');
/** Strum tokens (S/s) and muted strums (M/m) are scored for RHYTHM only — polyphony is not recognised. */
export const KRAR_EXERCISES: RhythmPatternDef[] = [
  // Level 1
  R('string-1', 1, 60, 1, '1 . . . 1 . . . 1 . . . 1 . . .', 'single'),
  R('string-2', 1, 60, 1, '2 . . . 2 . . . 2 . . . 2 . . .', 'single'),
  R('string-3', 1, 60, 1, '3 . . . 3 . . . 3 . . . 3 . . .', 'single'),
  R('up-the-strings', 1, 60, 1, '1 2 3 4 5 . . .', 'sequence'),
  R('down-the-strings', 1, 60, 1, '5 4 3 2 1 . . .', 'sequence'),
  R('repeat-note', 1, 66, 1, '1 1 1 1 3 3 3 3', 'repeat'),
  R('strum-pulse', 1, 66, 1, 'S s s s S s s s', 'strum'),
  R('strum-and-mute', 1, 66, 1, 'S . M . S . M .', 'mute'),
  // Level 2
  R('alternate-pair', 2, 72, 1, '1 3 1 3 1 3 1 3', 'alternate'),
  R('five-string-run', 2, 72, 1, '1 2 3 4 5 4 3 2', 'sequence'),
  R('repeated-motif', 2, 72, 1, '1 2 3 2 1 2 3 2', 'motif'),
  R('motif-with-rest', 2, 72, 1, '1 2 3 . 3 2 1 .', 'motif'),
  R('call-and-rest', 2, 66, 1, '1 2 3 . . . . . 3 2 1 . . . . .', 'callresponse'),
  R('strum-accents', 2, 76, 2, 'S s s s S s s s S s s s S s s s', 'strum'),
  R('pluck-strum-mix', 2, 72, 1, '1 3 S . 2 4 S .', 'mixed'),
  // Level 3
  R('six-string-run', 3, 80, 1, '1 2 3 4 5 6 5 4', 'sequence'),
  R('eighth-motif', 3, 72, 2, '1 2 3 2 1 2 3 2 2 3 4 3 2 3 4 3', 'subdivision'),
  R('syncopated-strum', 3, 84, 2, 'S . s s . s S . s s . s', 'strum'),
  R('motif-and-strum', 3, 76, 2, '1 2 3 . S . 3 2 1 . S . M . . .', 'mixed'),
  R('accented-motif', 3, 80, 2, '^1 2 3 2 ^3 4 5 4 ^3 2 1 2 ^1 . . .', 'accent'),
];

export const ALL_INSTRUMENT_EXERCISES: Record<InstrumentId, RhythmPatternDef[]> = {
  kebero: KEBERO_EXERCISES,
  tsenatsil: TSENATSIL_EXERCISES,
  begena: BEGENA_EXERCISES,
  krar: KRAR_EXERCISES,
};

/**
 * Reviewed traditional repertoire: intentionally EMPTY. Content enters only via the instructor import
 * workflow and keeps `unverified-draft`/`pending` status until the Phase-4 review workflow approves it.
 */
export const TRADITIONAL_COLLECTION: RhythmPatternDef[] = [];

export function getInstrumentExercise(id: string): RhythmPatternDef | undefined {
  for (const list of Object.values(ALL_INSTRUMENT_EXERCISES)) {
    const hit = list.find((e) => e.id === id);
    if (hit) return hit;
  }
  return undefined;
}

/** Highest string number a pattern uses (so the UI can warn when the active tuning has fewer strings). */
export function maxStringUsed(def: RhythmPatternDef): number {
  return Math.max(0, ...def.steps.split(/\s+/).map((t) => Number(t.replace('^', ''))).filter((n) => Number.isInteger(n)));
}
