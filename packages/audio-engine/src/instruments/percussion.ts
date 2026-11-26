/**
 * Percussion strike analysis for kebero/tsenatsil microphone practice.
 *
 * Pipeline: spectral-flux + energy onsets (adaptive threshold, minimum
 * inter-onset interval) → noise-gated by peak level → per-strike spectral
 * features. Strike CLASSES are only produced from a calibration the learner
 * recorded on their own instrument; if classes are not separable the
 * classifier says so and callers must fall back to timing-only evaluation —
 * ZEMA never invents hand or stroke labels.
 */
import { magnitudeSpectrum } from '../dsp/fft';
import { detectOnsets } from '../dsp/onset';

export const PERCUSSION_ALGORITHM = { id: 'zema.percussion-onset', version: '1.0.0' } as const;

export interface StrikeFeatures {
  /** Share of spectral power below 250 Hz / 250–1500 Hz / above 1500 Hz (sum = 1). */
  lowRatio: number;
  midRatio: number;
  highRatio: number;
  centroidHz: number;
  /** Peak absolute amplitude within 40 ms of the onset. */
  peak: number;
  /** RMS over the 30 ms after the onset. */
  rms: number;
}

export interface DetectedStrike {
  /** Seconds from the start of the analysed signal. */
  time: number;
  /** RMS-based loudness used for accent comparison. */
  strength: number;
  features: StrikeFeatures;
}

export interface StrikeOptions {
  /** Minimum inter-onset interval (default 60 ms). */
  minInterOnsetSeconds?: number;
  /** Strike peaks must exceed this multiple of the noise floor (default 4). */
  noiseMargin?: number;
  /** Absolute peak floor (default 0.01 ≈ −40 dBFS). */
  minPeak?: number;
  /** Multiplier for the onset threshold (calibration may raise it in noisy rooms). */
  thresholdMultiplier?: number;
}

function featuresAt(signal: Float32Array, sr: number, t: number): StrikeFeatures {
  const start = Math.max(0, Math.floor((t - 0.004) * sr));
  const size = 2048;
  const seg = new Float32Array(size);
  const avail = Math.min(size, signal.length - start);
  for (let i = 0; i < avail; i++) seg[i] = signal[start + i]!;
  const mag = magnitudeSpectrum(seg);
  const binHz = sr / size;
  let low = 0;
  let mid = 0;
  let high = 0;
  let num = 0;
  let den = 0;
  for (let k = 1; k < mag.length; k++) {
    const p = mag[k]! * mag[k]!;
    const f = k * binHz;
    if (f < 250) low += p;
    else if (f < 1500) mid += p;
    else high += p;
    num += f * p;
    den += p;
  }
  const total = low + mid + high || 1;
  let peak = 0;
  const peakEnd = Math.min(signal.length, start + Math.floor(0.04 * sr));
  for (let i = start; i < peakEnd; i++) peak = Math.max(peak, Math.abs(signal[i]!));
  const rmsEnd = Math.min(signal.length, start + Math.floor(0.03 * sr));
  let e = 0;
  for (let i = start; i < rmsEnd; i++) e += signal[i]! * signal[i]!;
  return {
    lowRatio: low / total,
    midRatio: mid / total,
    highRatio: high / total,
    centroidHz: den > 0 ? num / den : 0,
    peak,
    rms: Math.sqrt(e / Math.max(1, rmsEnd - start)),
  };
}

/** Median of per-frame RMS (20 ms frames): a robust noise-floor estimate. */
export function estimateNoiseFloor(signal: Float32Array, sr: number): number {
  const frame = Math.max(1, Math.round(0.02 * sr));
  const vals: number[] = [];
  for (let i = 0; i + frame <= signal.length; i += frame) {
    let e = 0;
    for (let k = 0; k < frame; k++) e += signal[i + k]! * signal[i + k]!;
    vals.push(Math.sqrt(e / frame));
  }
  vals.sort((a, b) => a - b);
  return vals.length ? vals[Math.floor(vals.length * 0.25)]! : 0;
}

export function analyzeStrikes(signal: Float32Array, sr: number, options: StrikeOptions = {}): DetectedStrike[] {
  const minIoi = options.minInterOnsetSeconds ?? 0.06;
  const floor = estimateNoiseFloor(signal, sr);
  const minPeak = Math.max(options.minPeak ?? 0.01, floor * (options.noiseMargin ?? 4));
  const mult = options.thresholdMultiplier ?? 1.5;
  const onsets = detectOnsets(signal, { sampleRate: sr, minInterOnsetSeconds: minIoi, multiplier: mult, delta: 0.05 });
  const out: DetectedStrike[] = [];
  for (const o of onsets) {
    const f = featuresAt(signal, sr, o.time);
    if (f.peak < minPeak) continue;
    out.push({ time: o.time, strength: f.rms, features: f });
  }
  return out;
}

// ---------------------------------------------------------------- calibration

export interface CalibrationSample {
  label: string;
  features: StrikeFeatures;
}

export interface StrikeClassifier {
  usable: boolean;
  reason: 'ok' | 'need-two-classes' | 'too-few-samples' | 'classes-not-separable';
  labels: string[];
  /** Standardised-feature centroids per label. */
  centroids: Record<string, number[]>;
  mean: number[];
  scale: number[];
  /** Smallest distance between two class centroids in pooled-standard-deviation units. */
  separability: number;
  samplesPerLabel: Record<string, number>;
}

const vec = (f: StrikeFeatures) => [f.lowRatio, f.highRatio, Math.log2(Math.max(50, f.centroidHz))];

export const MIN_SAMPLES_PER_CLASS = 4;
export const MIN_SEPARABILITY = 3;

export function trainStrikeClassifier(samples: CalibrationSample[]): StrikeClassifier {
  const labels = [...new Set(samples.map((s) => s.label))];
  const counts = Object.fromEntries(labels.map((l) => [l, samples.filter((s) => s.label === l).length]));
  const base = { labels, centroids: {} as Record<string, number[]>, mean: [0, 0, 0], scale: [1, 1, 1], separability: 0, samplesPerLabel: counts };
  if (labels.length < 2) return { ...base, usable: false, reason: 'need-two-classes' };
  if (labels.some((l) => counts[l]! < MIN_SAMPLES_PER_CLASS)) return { ...base, usable: false, reason: 'too-few-samples' };
  const all = samples.map((s) => vec(s.features));
  const dims = 3;
  const mean = Array.from({ length: dims }, (_, d) => all.reduce((a, v) => a + v[d]!, 0) / all.length);
  // Pooled within-class standard deviation (floored so identical samples do not give infinite separability).
  const within = Array.from({ length: dims }, () => 0);
  for (const l of labels) {
    const vs = samples.filter((s) => s.label === l).map((s) => vec(s.features));
    for (let d = 0; d < dims; d++) {
      const mu = vs.reduce((a, v) => a + v[d]!, 0) / vs.length;
      within[d]! += vs.reduce((a, v) => a + (v[d]! - mu) ** 2, 0);
    }
  }
  const scale = within.map((w, d) => Math.max(Math.sqrt(w / all.length), [0.02, 0.02, 0.05][d]!));
  const centroids: Record<string, number[]> = {};
  for (const l of labels) {
    const vs = samples.filter((s) => s.label === l).map((s) => vec(s.features));
    centroids[l] = Array.from({ length: dims }, (_, d) => (vs.reduce((a, v) => a + v[d]!, 0) / vs.length - mean[d]!) / scale[d]!);
  }
  let sep = Infinity;
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const a = centroids[labels[i]!]!;
      const b = centroids[labels[j]!]!;
      sep = Math.min(sep, Math.hypot(...a.map((x, d) => x - b[d]!)));
    }
  }
  const usable = sep >= MIN_SEPARABILITY;
  return { usable, reason: usable ? 'ok' : 'classes-not-separable', labels, centroids, mean, scale, separability: sep, samplesPerLabel: counts };
}

export interface StrikeClass {
  label: string;
  /** 0..1: 0.5 = equidistant between the two nearest classes. */
  confidence: number;
}

/** Returns null when the classifier is not usable — callers must then evaluate timing only. */
export function classifyStrike(classifier: StrikeClassifier, f: StrikeFeatures): StrikeClass | null {
  if (!classifier.usable) return null;
  const v = vec(f).map((x, d) => (x - classifier.mean[d]!) / classifier.scale[d]!);
  const ranked = classifier.labels
    .map((l) => ({ l, d: Math.hypot(...v.map((x, d) => x - classifier.centroids[l]![d]!)) }))
    .sort((a, b) => a.d - b.d);
  const [a, b] = ranked as [(typeof ranked)[number], (typeof ranked)[number]];
  return { label: a.l, confidence: b.d / (a.d + b.d || 1) };
}

// ---------------------------------------------------------------- shaker bursts

export interface ShakeEvent {
  time: number;
  strength: number;
  /** Number of internal transients merged into this single shake event. */
  transients: number;
  durationSeconds: number;
}

/**
 * Merges rapid internal rattles into single shake events: onsets closer than
 * `gapSeconds` to the previous one belong to the same burst. Only strikes with
 * enough high-frequency energy count (sistrum discs are bright).
 */
export function groupShakeBursts(strikes: DetectedStrike[], gapSeconds = 0.14, minHighRatio = 0.15): ShakeEvent[] {
  const bright = strikes.filter((s) => s.features.highRatio >= minHighRatio);
  const out: ShakeEvent[] = [];
  for (const s of bright) {
    const last = out[out.length - 1];
    if (last && s.time - (last.time + last.durationSeconds) <= gapSeconds) {
      last.transients++;
      last.durationSeconds = s.time - last.time;
      last.strength = Math.max(last.strength, s.strength);
    } else {
      out.push({ time: s.time, strength: s.strength, transients: 1, durationSeconds: 0 });
    }
  }
  return out;
}
