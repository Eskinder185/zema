/**
 * Vocal exercise engine. Exercises are ORIGINAL generic technique patterns
 * (not traditional repertoire), expressed in semitones relative to a tonic
 * that is personalised to the learner's comfortable range.
 */
import { melodyFromNotes } from './melody';
import type { ReferenceMelody } from './melody';
import { midiToHz } from './pitch';

export type ExerciseKind =
  | 'hum'
  | 'start-note'
  | 'pitch-match'
  | 'sustain'
  | 'interval'
  | 'glide'
  | 'phrase-imitation'
  | 'call-response'
  | 'stability'
  | 'register'
  | 'rhythm'
  | 'ear-training'
  | 'breath'
  | 'vowel';

export type ExerciseMode = 'learn' | 'listen' | 'imitate' | 'assess';

export interface PatternStep {
  /** Semitones above the tonic, or null for a rest. */
  semitone: number | null;
  beats: number;
}

export interface ExerciseDef {
  id: string;
  kind: ExerciseKind;
  level: 1 | 2 | 3;
  modes: ExerciseMode[];
  /** Part played by the guide (call) — for call-and-response the learner answers with `pattern`. */
  call?: PatternStep[];
  pattern: PatternStep[];
  bpm: number;
  /** Syllable to sing (m = hum). */
  syllable: 'm' | 'a' | 'e' | 'i' | 'o' | 'u' | 'ta' | 'lyrics';
  /** Pitch-scored exercises use zema.vocal-score; others describe their evaluation. */
  evaluation: 'pitch' | 'rhythm' | 'answer' | 'guided-only';
  glide?: boolean;
  /** Category label shown to learners — always "technique exercise" for these. */
  provenance: 'original-technique-exercise';
}

const S = (semitone: number | null, beats = 1): PatternStep => ({ semitone, beats });
const base = { provenance: 'original-technique-exercise' as const };

export const EXERCISES: ExerciseDef[] = [
  { ...base, id: 'hum-tonic', kind: 'hum', level: 1, modes: ['learn', 'listen', 'imitate', 'assess'], pattern: [S(0, 4)], bpm: 60, syllable: 'm', evaluation: 'pitch' },
  { ...base, id: 'start-note-find', kind: 'start-note', level: 1, modes: ['listen', 'imitate', 'assess'], pattern: [S(0, 2)], bpm: 60, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'pitch-match-three', kind: 'pitch-match', level: 1, modes: ['listen', 'imitate', 'assess'], pattern: [S(0, 2), S(null, 1), S(4, 2), S(null, 1), S(7, 2)], bpm: 72, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'sustain-4', kind: 'sustain', level: 1, modes: ['learn', 'imitate', 'assess'], pattern: [S(2, 6)], bpm: 60, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'steps-up-down', kind: 'interval', level: 1, modes: ['listen', 'imitate', 'assess'], pattern: [S(0), S(2), S(4), S(2), S(0, 2)], bpm: 72, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'thirds', kind: 'interval', level: 2, modes: ['listen', 'imitate', 'assess'], pattern: [S(0), S(4), S(2), S(5), S(4), S(7), S(0, 2)], bpm: 76, syllable: 'o', evaluation: 'pitch' },
  { ...base, id: 'fifth-leap', kind: 'interval', level: 2, modes: ['listen', 'imitate', 'assess'], pattern: [S(0), S(7), S(0), S(7, 2)], bpm: 70, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'octave-leap', kind: 'interval', level: 3, modes: ['listen', 'imitate', 'assess'], pattern: [S(0), S(12, 2), S(7), S(0, 2)], bpm: 66, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'glide-third', kind: 'glide', level: 1, modes: ['learn', 'imitate', 'assess'], pattern: [S(0, 2), S(4, 2), S(0, 2)], bpm: 60, syllable: 'u', evaluation: 'pitch', glide: true },
  { ...base, id: 'glide-fifth', kind: 'glide', level: 2, modes: ['learn', 'imitate', 'assess'], pattern: [S(0, 2), S(7, 2), S(0, 2)], bpm: 60, syllable: 'u', evaluation: 'pitch', glide: true },
  { ...base, id: 'phrase-echo-1', kind: 'phrase-imitation', level: 1, modes: ['listen', 'imitate', 'assess'], pattern: [S(0), S(2), S(3), S(2), S(0, 2)], bpm: 80, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'phrase-echo-2', kind: 'phrase-imitation', level: 2, modes: ['listen', 'imitate', 'assess'], pattern: [S(0, 0.5), S(2, 0.5), S(4), S(5, 0.5), S(4, 0.5), S(2), S(0, 2)], bpm: 84, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'call-answer-1', kind: 'call-response', level: 1, modes: ['listen', 'imitate', 'assess'], call: [S(0), S(2), S(4, 2)], pattern: [S(4), S(2), S(0, 2)], bpm: 76, syllable: 'a', evaluation: 'pitch' },
  { ...base, id: 'call-answer-2', kind: 'call-response', level: 2, modes: ['listen', 'imitate', 'assess'], call: [S(0), S(3), S(5), S(3, 2)], pattern: [S(5), S(3), S(2), S(0, 2)], bpm: 80, syllable: 'o', evaluation: 'pitch' },
  { ...base, id: 'steady-hold', kind: 'stability', level: 2, modes: ['imitate', 'assess'], pattern: [S(0, 4), S(null, 1), S(4, 4)], bpm: 60, syllable: 'i', evaluation: 'pitch' },
  { ...base, id: 'gentle-register', kind: 'register', level: 2, modes: ['learn', 'imitate'], pattern: [S(0), S(4), S(7), S(9), S(7), S(4), S(0, 2)], bpm: 70, syllable: 'u', evaluation: 'pitch' },
  { ...base, id: 'pulse-ta', kind: 'rhythm', level: 1, modes: ['listen', 'imitate', 'assess'], pattern: [S(0), S(0), S(0), S(0), S(0, 0.5), S(0, 0.5), S(0)], bpm: 80, syllable: 'ta', evaluation: 'rhythm' },
  { ...base, id: 'higher-lower', kind: 'ear-training', level: 1, modes: ['listen', 'assess'], pattern: [S(0), S(null, 0.5), S(3)], bpm: 60, syllable: 'a', evaluation: 'answer' },
  { ...base, id: 'breath-plan', kind: 'breath', level: 1, modes: ['learn'], pattern: [S(null, 4), S(null, 8)], bpm: 60, syllable: 'a', evaluation: 'guided-only' },
  { ...base, id: 'vowels-on-one', kind: 'vowel', level: 1, modes: ['imitate', 'assess'], pattern: [S(0), S(0), S(0), S(0), S(0, 2)], bpm: 66, syllable: 'a', evaluation: 'pitch' },
];

export function getExercise(id: string): ExerciseDef {
  const e = EXERCISES.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown exercise ${id}`);
  return e;
}

function span(steps: PatternStep[]): { lo: number; hi: number } {
  const v = steps.map((s) => s.semitone).filter((x): x is number => x !== null);
  return { lo: Math.min(0, ...v), hi: Math.max(0, ...v) };
}

/**
 * Chooses a tonic (MIDI) so the whole exercise lies inside the comfortable
 * range, centred where possible. Without a profile, a neutral default (A3) is
 * used — the learner can change it.
 */
export function chooseTonic(def: ExerciseDef, comfortable: { lowMidi: number; highMidi: number } | null, preferred?: number): number {
  const { lo, hi } = span([...(def.call ?? []), ...def.pattern]);
  if (!comfortable) return preferred ?? 57;
  const minTonic = comfortable.lowMidi - lo;
  const maxTonic = comfortable.highMidi - hi;
  if (maxTonic < minTonic) return Math.round((minTonic + maxTonic) / 2);
  const centre = Math.round((comfortable.lowMidi + comfortable.highMidi) / 2 - (lo + hi) / 2);
  const target = preferred ?? centre;
  return Math.max(minTonic, Math.min(maxTonic, target));
}

export interface BuiltExercise {
  def: ExerciseDef;
  tonicMidi: number;
  /** Seconds per beat after the speed factor. */
  beatSeconds: number;
  /** Guide notes (call followed, for call-response, by a silent answer slot). */
  guideNotes: Array<{ start: number; duration: number; hz: number | null }>;
  /** What the learner must sing, on the same timeline as the guide. */
  target: ReferenceMelody;
  /** Time at which the learner starts singing. */
  singStart: number;
  /** Expected onset times (rhythm exercises). */
  expectedOnsets: number[];
}

export function buildExercise(def: ExerciseDef, tonicMidi: number, speed = 1): BuiltExercise {
  const beat = 60 / (def.bpm * speed);
  const toNotes = (steps: PatternStep[], offset: number) => {
    let t = offset;
    return steps.map((s) => {
      const n = { start: t, duration: s.beats * beat * 0.95, hz: s.semitone === null ? null : midiToHz(tonicMidi + s.semitone) };
      t += s.beats * beat;
      return n;
    });
  };
  const callNotes = def.call ? toNotes(def.call, 0) : [];
  const callLength = def.call ? def.call.reduce((a, s) => a + s.beats, 0) * beat + beat : 0;
  const answer = toNotes(def.pattern, callLength);
  const target = melodyFromNotes(answer, 0.01, 'synthesized');
  target.regions = [{ id: 'p1', kind: 'phrase', start: callLength, end: answer[answer.length - 1]!.start + answer[answer.length - 1]!.duration }];
  return {
    def,
    tonicMidi,
    beatSeconds: beat,
    guideNotes: def.call ? callNotes : answer,
    target,
    singStart: callLength,
    expectedOnsets: answer.filter((n) => n.hz !== null).map((n) => n.start),
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

export interface WarmupPlanInput {
  /** ISO date (YYYY-MM-DD) — the plan is stable for a given day. */
  date: string;
  minutes: 5 | 10 | 15 | 20 | 30;
  /** Exercise ids the learner recently struggled with (measured), most recent first. */
  recentDifficulties?: string[];
  maxLevel?: 1 | 2 | 3;
}

/**
 * Deterministic daily warm-up: always starts gently (breath, hum), includes one
 * measured difficulty when available, then a rotating selection. No LLM.
 */
export function planDailyWarmup(input: WarmupPlanInput): ExerciseDef[] {
  const maxLevel = input.maxLevel ?? 2;
  const count = Math.max(3, Math.round(input.minutes / 2.5));
  const pool = EXERCISES.filter((e) => e.level <= maxLevel && !['breath', 'hum', 'ear-training'].includes(e.kind));
  const plan: ExerciseDef[] = [getExercise('breath-plan'), getExercise('hum-tonic')];
  for (const id of input.recentDifficulties ?? []) {
    const e = EXERCISES.find((x) => x.id === id);
    if (e && !plan.includes(e) && plan.length < count) plan.push(e);
  }
  const seed = hashString(input.date);
  const rotated = pool.map((e, i) => ({ e, k: hashString(`${seed}-${e.id}-${i}`) })).sort((a, b) => a.k - b.k).map((x) => x.e);
  for (const e of rotated) {
    if (plan.length >= count) break;
    if (!plan.includes(e)) plan.push(e);
  }
  return plan;
}
