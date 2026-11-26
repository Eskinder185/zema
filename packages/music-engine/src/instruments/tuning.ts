/**
 * Per-string tuning profiles for begena and krar.
 *
 * ZEMA does NOT ship a single "correct" tuning. Tunings vary by region, player,
 * instrument and voice; sources agree that players tune by ear to a pentatonic
 * set (kignit/qenet) at a pitch comfortable for their voice. Profiles are
 * therefore user- or instructor-defined data: relative intervals in cents above
 * a tonic, with explicit tolerance and review status. Built-in templates are
 * starting points and are labelled as such.
 */
import { QENETS } from '../modes';
import type { InstrumentId } from './events';

export type TuningReviewStatus = 'user-created' | 'template-unreviewed' | 'approximation-published' | 'requires-expert-definition' | 'expert-reviewed';

export interface StringTuning {
  /** 1-based string number in the profile's numbering. */
  string: number;
  /** Cents above the tonic (can exceed 1200). */
  cents: number;
  toleranceCents: number;
}

export interface TuningProfile {
  id: string;
  name: string;
  instrument: Extract<InstrumentId, 'begena' | 'krar'>;
  /** Reference tonic frequency (Hz). */
  tonicHz: number;
  strings: StringTuning[];
  qenetId?: string;
  source?: string;
  reviewStatus: TuningReviewStatus;
  version: number;
  notes?: string;
}

export const MAX_STRINGS: Record<TuningProfile['instrument'], number> = { begena: 10, krar: 6 };
export const DEFAULT_TOLERANCE_CENTS = 15;

export function stringHz(profile: TuningProfile, string: number): number | null {
  const s = profile.strings.find((x) => x.string === string);
  return s ? profile.tonicHz * 2 ** (s.cents / 1200) : null;
}

/** Cents deviation of a measured frequency from a profile string (octave-folded for harmonics/buzz). */
export function centsFromTarget(profile: TuningProfile, string: number, measuredHz: number, octaveFolded = true): number | null {
  const target = stringHz(profile, string);
  if (!target || !(measuredHz > 0)) return null;
  const c = 1200 * Math.log2(measuredHz / target);
  return octaveFolded ? c - 1200 * Math.round(c / 1200) : c;
}

export type TuningVerdict = 'in-tune' | 'flat' | 'sharp' | 'unmeasurable';

/** Never reports a precise result without confidence (spec: no precise tuning on weak signal). */
export function tuningVerdict(deviationCents: number | null, confidence: number, toleranceCents: number, minConfidence = 0.85): TuningVerdict {
  if (deviationCents === null || confidence < minConfidence) return 'unmeasurable';
  if (Math.abs(deviationCents) <= toleranceCents) return 'in-tune';
  return deviationCents < 0 ? 'flat' : 'sharp';
}

/** Which profile string a measured pitch is closest to (octave-folded). Ambiguity is reported, not hidden. */
export function nearestString(profile: TuningProfile, measuredHz: number): { string: number; cents: number; ambiguous: boolean } | null {
  const ranked = profile.strings
    .map((s) => ({ string: s.string, cents: centsFromTarget(profile, s.string, measuredHz) ?? Infinity }))
    .sort((a, b) => Math.abs(a.cents) - Math.abs(b.cents));
  if (!ranked.length || !Number.isFinite(ranked[0]!.cents)) return null;
  const [a, b] = ranked as [(typeof ranked)[number], (typeof ranked)[number] | undefined];
  // Different strings can share a pitch class (octaves/unisons): then the string cannot be identified from pitch alone.
  const ambiguous = !!b && Math.abs(b.cents) < 40 && Math.abs(a.cents) < 40;
  return { string: a.string, cents: a.cents, ambiguous };
}

export function blankProfile(instrument: TuningProfile['instrument'], strings: number, tonicHz = 220): TuningProfile {
  const n = Math.min(MAX_STRINGS[instrument], Math.max(1, strings));
  return {
    id: `custom-${instrument}-${Date.now().toString(36)}`,
    name: '',
    instrument,
    tonicHz,
    strings: Array.from({ length: n }, (_, i) => ({ string: i + 1, cents: 0, toleranceCents: DEFAULT_TOLERANCE_CENTS })),
    reviewStatus: 'user-created',
    version: 1,
  };
}

/**
 * Template from a published qenet APPROXIMATION: pentatonic degrees (12-TET cents) laid ascending across
 * the strings and wrapping by octave. Marked unreviewed; real tunings differ and must be adjusted by ear
 * or by an instructor.
 */
export function qenetTemplate(qenetId: string, instrument: TuningProfile['instrument'], strings: number, tonicHz = 220): TuningProfile {
  const q = QENETS.find((x) => x.id === qenetId);
  if (!q) throw new Error(`Unknown qenet ${qenetId}`);
  const n = Math.min(MAX_STRINGS[instrument], Math.max(1, strings));
  const degrees = q.semitones.map((s) => s * 100);
  return {
    id: `template-${instrument}-${qenetId}-${n}`,
    name: `${q.name.en} (${instrument}, ${n} strings — template)`,
    instrument,
    tonicHz,
    strings: Array.from({ length: n }, (_, i) => ({
      string: i + 1,
      cents: degrees[i % degrees.length]! + 1200 * Math.floor(i / degrees.length),
      toleranceCents: 25,
    })),
    qenetId,
    reviewStatus: 'template-unreviewed',
    source: 'qenet interval approximation in @zema/music-engine (12-TET); not a verified instrument tuning',
    version: 1,
    notes: 'Starting point only. Tune by ear and edit string cents to match your instrument and teacher.',
  };
}

export function validateTuningProfile(value: unknown): TuningProfile {
  const v = value as Partial<TuningProfile> | null;
  if (!v || typeof v !== 'object') throw new TypeError('Profile must be an object');
  if (v.instrument !== 'begena' && v.instrument !== 'krar') throw new RangeError('Invalid instrument');
  if (typeof v.name !== 'string' || !v.name.trim() || v.name.length > 120) throw new RangeError('Name required (≤120 chars)');
  if (!Number.isFinite(v.tonicHz) || v.tonicHz! < 40 || v.tonicHz! > 1000) throw new RangeError('tonicHz must be 40–1000');
  if (!Array.isArray(v.strings) || v.strings.length < 1 || v.strings.length > MAX_STRINGS[v.instrument]) throw new RangeError('Invalid string count');
  const seen = new Set<number>();
  const strings = v.strings.map((s) => {
    if (!Number.isInteger(s.string) || s.string < 1 || s.string > 10 || seen.has(s.string)) throw new RangeError('Invalid or duplicate string number');
    seen.add(s.string);
    if (!Number.isFinite(s.cents) || Math.abs(s.cents) > 4800) throw new RangeError('cents out of range');
    const tol = Number.isFinite(s.toleranceCents) ? s.toleranceCents : DEFAULT_TOLERANCE_CENTS;
    return { string: s.string, cents: s.cents, toleranceCents: Math.max(3, Math.min(100, tol)) };
  });
  return {
    id: typeof v.id === 'string' && /^[a-z0-9-]{3,80}$/.test(v.id) ? v.id : `custom-${v.instrument}-${Date.now().toString(36)}`,
    name: v.name.trim(),
    instrument: v.instrument,
    tonicHz: v.tonicHz!,
    strings,
    qenetId: typeof v.qenetId === 'string' ? v.qenetId : undefined,
    source: typeof v.source === 'string' ? v.source.slice(0, 500) : undefined,
    // Imports can never claim expert review.
    reviewStatus: 'user-created',
    version: Number.isInteger(v.version) ? v.version! : 1,
    notes: typeof v.notes === 'string' ? v.notes.slice(0, 1000) : undefined,
  };
}
