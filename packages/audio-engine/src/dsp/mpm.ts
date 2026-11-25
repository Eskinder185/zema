/**
 * McLeod Pitch Method (McLeod & Wyvill, 2005): normalised square difference
 * function (NSDF), key-maximum peak picking and parabolic interpolation.
 * Returns the same shape as YinPitchEstimator so the tracker can use either.
 */
import type { YinResult } from './pitch-yin';

export interface MpmOptions {
  sampleRate: number;
  minFrequency?: number;
  maxFrequency?: number;
  /** Fraction of the highest NSDF key maximum a peak must reach to be chosen. */
  cutoff?: number;
  silenceRms?: number;
  /** Minimum clarity (NSDF peak value) for `voiced: true`. */
  voicedClarity?: number;
}

export const MPM_ALGORITHM = { id: 'zema.mpm', version: '1.0.0' } as const;

export class McLeodPitchEstimator {
  private readonly opts: Required<MpmOptions>;
  private nsdf = new Float32Array(0);

  constructor(options: MpmOptions) {
    this.opts = { minFrequency: 60, maxFrequency: 1400, cutoff: 0.93, silenceRms: 0.003, voicedClarity: 0.8, ...options };
    if (this.opts.minFrequency <= 0 || this.opts.maxFrequency <= this.opts.minFrequency) {
      throw new RangeError('Invalid MPM frequency range');
    }
  }

  get sampleRate(): number {
    return this.opts.sampleRate;
  }

  estimate(samples: Float32Array): YinResult {
    const { sampleRate, minFrequency, maxFrequency, cutoff, silenceRms, voicedClarity } = this.opts;
    const n = samples.length;
    let energy = 0;
    for (let i = 0; i < n; i++) energy += samples[i]! * samples[i]!;
    if (n === 0 || Math.sqrt(energy / n) < silenceRms) return { frequencyHz: null, confidence: 0, voiced: false };

    const tauMax = Math.min(n - 1, Math.ceil(sampleRate / minFrequency));
    const tauMin = Math.max(1, Math.floor(sampleRate / maxFrequency));
    if (this.nsdf.length < tauMax + 1) this.nsdf = new Float32Array(tauMax + 1);
    const nsdf = this.nsdf;
    for (let tau = 0; tau <= tauMax; tau++) {
      let acf = 0;
      let m = 0;
      for (let i = 0; i < n - tau; i++) {
        const a = samples[i]!;
        const b = samples[i + tau]!;
        acf += a * b;
        m += a * a + b * b;
      }
      nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
    }

    // Key maxima: the highest point between each positive-going and negative-going zero crossing.
    const peaks: number[] = [];
    let tau = 1;
    while (tau < tauMax && nsdf[tau]! > 0) tau++; // skip the zero-lag lobe
    while (tau < tauMax) {
      while (tau < tauMax && nsdf[tau]! <= 0) tau++;
      let best = -1;
      while (tau < tauMax && nsdf[tau]! > 0) {
        if (best === -1 || nsdf[tau]! > nsdf[best]!) best = tau;
        tau++;
      }
      if (best > 0 && best >= tauMin) peaks.push(best);
    }
    if (peaks.length === 0) return { frequencyHz: null, confidence: 0, voiced: false };

    let highest = 0;
    for (const p of peaks) highest = Math.max(highest, nsdf[p]!);
    const threshold = cutoff * highest;
    const chosen = peaks.find((p) => nsdf[p]! >= threshold)!;

    let refined = chosen;
    let clarity = nsdf[chosen]!;
    if (chosen > 0 && chosen < tauMax) {
      const s0 = nsdf[chosen - 1]!;
      const s1 = nsdf[chosen]!;
      const s2 = nsdf[chosen + 1]!;
      const denom = s0 - 2 * s1 + s2;
      if (denom !== 0) {
        const delta = (0.5 * (s0 - s2)) / denom;
        refined = chosen + delta;
        clarity = s1 - 0.25 * (s0 - s2) * delta;
      }
    }
    const frequencyHz = sampleRate / refined;
    const inRange = frequencyHz >= minFrequency && frequencyHz <= maxFrequency;
    const confidence = Math.max(0, Math.min(1, clarity));
    return { frequencyHz: inRange ? frequencyHz : null, confidence, voiced: inRange && confidence >= voicedClarity };
  }
}
