/**
 * YIN fundamental-frequency estimator (de Cheveigné & Kawahara, 2002).
 * Deterministic, dependency-free, suitable for real-time use on 1024–4096
 * sample blocks. Phase 2 will add smoothing/tracking (e.g. Viterbi over
 * candidates) on top of this per-block estimator.
 */

export interface YinOptions {
  sampleRate: number;
  /** Lowest detectable frequency (Hz). Bounds the maximum lag. */
  minFrequency?: number;
  /** Highest detectable frequency (Hz). Bounds the minimum lag. */
  maxFrequency?: number;
  /** Absolute threshold on the cumulative mean normalised difference. */
  threshold?: number;
  /** Blocks whose RMS is below this are reported unvoiced without analysis. */
  silenceRms?: number;
  /** Minimum confidence for `voiced: true`. */
  voicedConfidence?: number;
}

export interface YinResult {
  frequencyHz: number | null;
  confidence: number;
  voiced: boolean;
}

export const YIN_ALGORITHM = { id: 'zema.yin', version: '1.0.0' } as const;

export class YinPitchEstimator {
  private readonly opts: Required<YinOptions>;
  private buffer: Float32Array = new Float32Array(0);

  constructor(options: YinOptions) {
    this.opts = {
      minFrequency: 60,
      maxFrequency: 1400,
      threshold: 0.12,
      silenceRms: 0.003,
      voicedConfidence: 0.8,
      ...options,
    };
    if (this.opts.minFrequency <= 0 || this.opts.maxFrequency <= this.opts.minFrequency) {
      throw new RangeError('Invalid YIN frequency range');
    }
  }

  get sampleRate(): number {
    return this.opts.sampleRate;
  }

  /** Smallest block that can resolve `minFrequency` (two periods). */
  get minimumBlockSize(): number {
    return Math.ceil((2 * this.opts.sampleRate) / this.opts.minFrequency);
  }

  estimate(samples: Float32Array): YinResult {
    const { sampleRate, minFrequency, maxFrequency, threshold, silenceRms, voicedConfidence } =
      this.opts;
    const n = samples.length;
    let energy = 0;
    for (let i = 0; i < n; i++) energy += samples[i]! * samples[i]!;
    if (n === 0 || Math.sqrt(energy / n) < silenceRms) {
      return { frequencyHz: null, confidence: 0, voiced: false };
    }

    const tauMin = Math.max(2, Math.floor(sampleRate / maxFrequency));
    const tauMax = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minFrequency));
    if (tauMax <= tauMin + 2) return { frequencyHz: null, confidence: 0, voiced: false };

    if (this.buffer.length < tauMax + 1) this.buffer = new Float32Array(tauMax + 1);
    const d = this.buffer;
    const window = n - tauMax;

    // Step 2: difference function.
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let i = 0; i < window; i++) {
        const delta = samples[i]! - samples[i + tau]!;
        sum += delta * delta;
      }
      d[tau] = sum;
    }
    // Step 3: cumulative mean normalised difference (CMND).
    d[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      running += d[tau]!;
      d[tau] = running > 0 ? (d[tau]! * tau) / running : 1;
    }

    // Step 4: absolute threshold — first dip below threshold, then its local minimum.
    let tauEstimate = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau]! < threshold) {
        while (tau + 1 <= tauMax && d[tau + 1]! < d[tau]!) tau++;
        tauEstimate = tau;
        break;
      }
    }
    if (tauEstimate === -1) {
      // No dip under threshold: take the global minimum but report low confidence.
      let best = tauMin;
      for (let tau = tauMin + 1; tau <= tauMax; tau++) if (d[tau]! < d[best]!) best = tau;
      tauEstimate = best;
    }

    // Step 5: parabolic interpolation around the minimum.
    const x0 = tauEstimate > 1 ? tauEstimate - 1 : tauEstimate;
    const x2 = tauEstimate + 1 <= tauMax ? tauEstimate + 1 : tauEstimate;
    let refinedTau = tauEstimate;
    if (x0 !== tauEstimate && x2 !== tauEstimate) {
      const s0 = d[x0]!;
      const s1 = d[tauEstimate]!;
      const s2 = d[x2]!;
      const denom = 2 * (2 * s1 - s2 - s0);
      if (denom !== 0) refinedTau = tauEstimate + (s2 - s0) / denom;
    }

    const confidence = Math.min(1, Math.max(0, 1 - d[tauEstimate]!));
    const frequencyHz = sampleRate / refinedTau;
    const inRange = frequencyHz >= minFrequency && frequencyHz <= maxFrequency;
    const voiced = inRange && confidence >= voicedConfidence;
    return { frequencyHz: inRange ? frequencyHz : null, confidence, voiced };
  }
}
