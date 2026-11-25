import { hzToMidi, midiToNote } from './pitch';

/**
 * Vocal range estimation with explicit guardrails: ZEMA never returns a single
 * definitive voice classification. With insufficient evidence it returns
 * `insufficient-data`; otherwise it returns *candidate* voice types with at
 * most "moderate" confidence and a disclaimer. Voice type also depends on
 * timbre, tessitura and training, which pitch range alone cannot measure.
 */

export interface PitchSample {
  /** Session seconds. */
  time: number;
  frequencyHz: number | null;
  confidence: number;
  voiced: boolean;
}

export type VoiceType = 'bass' | 'baritone' | 'tenor' | 'alto' | 'mezzo-soprano' | 'soprano';

/** Typical choral ranges (MIDI) — broad references, not boundaries. */
export const VOICE_TYPE_RANGES: Record<VoiceType, readonly [number, number]> = {
  bass: [40, 64], // E2–E4
  baritone: [45, 69], // A2–A4
  tenor: [48, 72], // C3–C5
  alto: [53, 77], // F3–F5
  'mezzo-soprano': [57, 81], // A3–A5
  soprano: [60, 84], // C4–C6
};

export const VOCAL_RANGE_REQUIREMENTS = {
  minConfidence: 0.8,
  minVoicedSamples: 60,
  minVoicedSeconds: 3,
  minSpanSemitones: 7,
} as const;

export type InsufficientReason = 'too-few-voiced-samples' | 'too-little-voiced-time' | 'span-too-narrow';

export type VocalRangeResult =
  | { status: 'insufficient-data'; reasons: InsufficientReason[]; voicedSamples: number }
  | {
      status: 'estimated';
      lowestMidi: number;
      highestMidi: number;
      lowestLabel: string;
      highestLabel: string;
      spanSemitones: number;
      candidates: Array<{ type: VoiceType; fit: number }>;
      confidence: 'low' | 'moderate';
      disclaimerKey: 'voice.disclaimer';
    };

function percentile(sorted: number[], p: number): number {
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

export function estimateVocalRange(
  samples: PitchSample[],
  hopSeconds: number,
  req = VOCAL_RANGE_REQUIREMENTS,
): VocalRangeResult {
  const voiced = samples.filter(
    (s) => s.voiced && s.frequencyHz !== null && s.frequencyHz > 0 && s.confidence >= req.minConfidence,
  );
  const midis = voiced.map((s) => hzToMidi(s.frequencyHz!)).sort((a, b) => a - b);
  const reasons: InsufficientReason[] = [];
  if (voiced.length < req.minVoicedSamples) reasons.push('too-few-voiced-samples');
  if (voiced.length * hopSeconds < req.minVoicedSeconds) reasons.push('too-little-voiced-time');

  // Robust extremes: ignore the outer 5 % to reject glitches and octave errors.
  const low = midis.length ? percentile(midis, 5) : 0;
  const high = midis.length ? percentile(midis, 95) : 0;
  const span = high - low;
  if (midis.length && span < req.minSpanSemitones) reasons.push('span-too-narrow');
  if (reasons.length > 0 || midis.length === 0) {
    return { status: 'insufficient-data', reasons, voicedSamples: voiced.length };
  }

  const candidates = (Object.entries(VOICE_TYPE_RANGES) as Array<[VoiceType, readonly [number, number]]>)
    .map(([type, [lo, hi]]) => {
      const overlap = Math.max(0, Math.min(hi, high) - Math.max(lo, low));
      const union = Math.max(hi, high) - Math.min(lo, low);
      return { type, fit: union > 0 ? overlap / union : 0 };
    })
    .filter((c) => c.fit > 0.35)
    .sort((a, b) => b.fit - a.fit)
    .slice(0, 3);

  return {
    status: 'estimated',
    lowestMidi: Math.round(low),
    highestMidi: Math.round(high),
    lowestLabel: midiToNote(low).label,
    highestLabel: midiToNote(high).label,
    spanSemitones: Math.round(span),
    candidates,
    confidence: span >= 12 && voiced.length >= req.minVoicedSamples * 2 ? 'moderate' : 'low',
    disclaimerKey: 'voice.disclaimer',
  };
}
