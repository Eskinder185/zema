import type { BlockLevel } from './level';

/**
 * Microphone quality assessment from two measured phases:
 *  1. "silence" — the learner stays quiet (noise floor);
 *  2. "voice"   — the learner sings/speaks a sustained tone.
 * Thresholds are deliberately conservative and documented in AUDIO_ENGINE_SPEC §6.
 */
export const MIC_QUALITY_THRESHOLDS = {
  /** Voice percentile-90 RMS below this is too quiet to analyse reliably. */
  minVoiceDbfs: -42,
  /** Voice percentile-90 RMS above this risks clipping on louder phrases. */
  maxVoiceDbfs: -6,
  /** Noise floor (percentile-50 of silence phase) above this is a noisy room. */
  maxNoiseFloorDbfs: -50,
  /** Required margin between voice and noise floor. */
  minSnrDb: 20,
  /** Fraction of voice blocks containing clipped samples considered problematic. */
  maxClippedBlockRatio: 0.01,
  /** Below this the input is effectively silent / disconnected. */
  noSignalDbfs: -85,
} as const;

export type MicQualityIssue = 'no-signal' | 'too-quiet' | 'too-loud' | 'clipping' | 'noisy' | 'low-snr';

export interface MicQualityReport {
  verdict: 'good' | 'acceptable' | 'poor';
  noiseFloorDbfs: number;
  voiceLevelDbfs: number;
  snrDb: number;
  clippedBlockRatio: number;
  issues: MicQualityIssue[];
  silenceBlocks: number;
  voiceBlocks: number;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, (p / 100) * (sorted.length - 1)));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

export function assessMicrophoneQuality(
  silence: BlockLevel[],
  voice: BlockLevel[],
  t = MIC_QUALITY_THRESHOLDS,
): MicQualityReport {
  if (silence.length === 0 || voice.length === 0) {
    throw new RangeError('Both silence and voice measurements are required');
  }
  const noiseFloorDbfs = percentile(
    silence.map((b) => b.rmsDbfs),
    50,
  );
  const voiceLevelDbfs = percentile(
    voice.map((b) => b.rmsDbfs),
    90,
  );
  const snrDb = voiceLevelDbfs - noiseFloorDbfs;
  const clippedBlockRatio = voice.filter((b) => b.clippedSamples > 0).length / voice.length;

  const issues: MicQualityIssue[] = [];
  if (voiceLevelDbfs < t.noSignalDbfs) issues.push('no-signal');
  else if (voiceLevelDbfs < t.minVoiceDbfs) issues.push('too-quiet');
  if (voiceLevelDbfs > t.maxVoiceDbfs) issues.push('too-loud');
  if (clippedBlockRatio > t.maxClippedBlockRatio) issues.push('clipping');
  if (noiseFloorDbfs > t.maxNoiseFloorDbfs) issues.push('noisy');
  if (!issues.includes('no-signal') && snrDb < t.minSnrDb) issues.push('low-snr');

  const severe: MicQualityIssue[] = ['no-signal', 'clipping', 'low-snr'];
  const verdict = issues.some((i) => severe.includes(i))
    ? 'poor'
    : issues.length > 0
      ? 'acceptable'
      : 'good';

  return {
    verdict,
    noiseFloorDbfs,
    voiceLevelDbfs,
    snrDb,
    clippedBlockRatio,
    issues,
    silenceBlocks: silence.length,
    voiceBlocks: voice.length,
  };
}
