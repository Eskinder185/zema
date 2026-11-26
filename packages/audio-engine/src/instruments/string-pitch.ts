/**
 * Harmonic-aware pitch estimation for plucked strings (begena, krar).
 *
 * Begena's buzzing and strong harmonics can fool a plain autocorrelation
 * estimator into octave errors. We (1) analyse three sub-windows of the
 * sustain, (2) require them to agree, (3) check the spectrum around the
 * fundamental and its sub-octave, and (4) report octave ambiguity and low
 * confidence explicitly. No precise value is returned when confidence is weak.
 */
import { Decimator } from '../dsp/decimate';
import { magnitudeSpectrum } from '../dsp/fft';
import { McLeodPitchEstimator } from '../dsp/mpm';
import { analyzeStrikes } from './percussion';
import type { DetectedStrike, StrikeOptions } from './percussion';

export const STRING_PITCH_ALGORITHM = { id: 'zema.string-pitch', version: '1.0.0' } as const;

export interface PluckPitch {
  hz: number | null;
  confidence: number;
  /** True when the fundamental is weaker than the second harmonic, so the octave cannot be trusted. */
  octaveAmbiguous: boolean;
  /** Spread (cents) of the sub-window estimates. */
  spreadCents: number | null;
}

const NONE: PluckPitch = { hz: null, confidence: 0, octaveAmbiguous: false, spreadCents: null };

function magAt(mag: Float32Array, binHz: number, hz: number): number {
  const k = Math.round(hz / binHz);
  let m = 0;
  for (let d = -1; d <= 1; d++) m = Math.max(m, mag[k + d] ?? 0);
  return m;
}

export function estimateHarmonicPitch(segment: Float32Array, sampleRate: number, minHz = 50, maxHz = 1200): PluckPitch {
  const dec = new Decimator(sampleRate, 16000);
  const x = dec.process(segment);
  const sr = dec.outputRate;
  const win = 2048;
  if (x.length < win) return NONE;
  const mpm = new McLeodPitchEstimator({ sampleRate: sr, minFrequency: minHz, maxFrequency: maxHz, silenceRms: 0.0005, voicedClarity: 0 });
  const starts = [0, Math.floor((x.length - win) / 2), x.length - win];
  const estimates: Array<{ hz: number; conf: number; win: Float32Array }> = [];
  for (const s of starts) {
    const w = x.subarray(s, s + win);
    const r = mpm.estimate(w);
    if (r.frequencyHz && r.confidence > 0.5) estimates.push({ hz: r.frequencyHz, conf: r.confidence, win: w });
  }
  if (estimates.length < 2) return NONE;
  const logs = estimates.map((e) => 1200 * Math.log2(e.hz / 440));
  const mid = [...logs].sort((a, b) => a - b)[Math.floor(logs.length / 2)]!;
  const agree = estimates.filter((_, i) => Math.abs(logs[i]! - mid) <= 40);
  if (agree.length < 2) return NONE;
  const mean = agree.reduce((a, e) => a + 1200 * Math.log2(e.hz / 440), 0) / agree.length;
  const spread = Math.sqrt(agree.reduce((a, e) => a + (1200 * Math.log2(e.hz / 440) - mean) ** 2, 0) / agree.length);
  let hz = 440 * 2 ** (mean / 1200);
  const medConf = [...agree.map((e) => e.conf)].sort((a, b) => a - b)[Math.floor(agree.length / 2)]!;

  // Spectral octave check on the central window.
  const w = estimates[Math.min(1, estimates.length - 1)]!.win;
  const spec = magnitudeSpectrum(w);
  const binHz = sr / win;
  let octaveAmbiguous = false;
  const sub = magAt(spec, binHz, hz / 2);
  const f0 = magAt(spec, binHz, hz);
  const h2 = magAt(spec, binHz, hz * 2);
  if (hz / 2 >= minHz && sub > 0.6 * f0 && f0 > 0) {
    // Energy at half the estimate comparable to the estimate itself ⇒ period doubling the other way.
    hz = hz / 2;
  }
  if (f0 < 0.4 * h2) octaveAmbiguous = true;

  const consistency = spread <= 12 ? 1 : spread >= 40 ? 0 : 1 - (spread - 12) / 28;
  const confidence = Math.max(0, Math.min(1, medConf * consistency * (agree.length / starts.length > 0.99 ? 1 : 0.9)));
  return { hz: confidence >= 0.75 ? hz : null, confidence, octaveAmbiguous, spreadCents: spread };
}

export interface DetectedPluck {
  time: number;
  strength: number;
  pitch: PluckPitch;
}

/** Onsets (via the percussion detector) each followed by a pitch estimate of the sustain after the attack. */
export function detectPlucks(signal: Float32Array, sampleRate: number, options: StrikeOptions & { minHz?: number; maxHz?: number } = {}): DetectedPluck[] {
  const strikes: DetectedStrike[] = analyzeStrikes(signal, sampleRate, { minInterOnsetSeconds: 0.12, ...options });
  return strikes.map((s, i) => {
    const next = strikes[i + 1]?.time ?? s.time + 1;
    const from = Math.floor((s.time + 0.06) * sampleRate);
    const to = Math.min(signal.length, Math.floor(Math.min(next - 0.01, s.time + 0.6) * sampleRate));
    const pitch = to - from > sampleRate * 0.16 ? estimateHarmonicPitch(signal.subarray(from, to), sampleRate, options.minHz, options.maxHz) : NONE;
    return { time: s.time, strength: s.strength, pitch };
  });
}
