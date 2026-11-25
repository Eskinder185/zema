/**
 * Onset detection on a mono signal: half-wave-rectified spectral flux combined
 * with an RMS-energy rise, adaptive median threshold, peak picking and a
 * minimum inter-onset interval. Offline (array in → onset times out); the
 * streaming wrapper `StreamingOnsetDetector` feeds blocks incrementally.
 */
import { hannWindow, fftInPlace } from './fft';

export interface OnsetOptions {
  sampleRate: number;
  frameSize?: number;
  hopSize?: number;
  /** Threshold = median(window) × multiplier + delta (on the normalised ODF). */
  multiplier?: number;
  delta?: number;
  medianWindow?: number;
  minInterOnsetSeconds?: number;
  /** Weight of the energy-rise term relative to spectral flux. */
  energyWeight?: number;
}

export interface DetectedOnset {
  time: number;
  strength: number;
}

export const ONSET_ALGORITHM = { id: 'zema.onset-flux', version: '1.0.0' } as const;

export function onsetDetectionFunction(signal: Float32Array, opts: Required<Pick<OnsetOptions, 'frameSize' | 'hopSize' | 'energyWeight'>>): Float32Array {
  const { frameSize, hopSize, energyWeight } = opts;
  const window = hannWindow(frameSize);
  const frames = Math.max(0, Math.floor((signal.length - frameSize) / hopSize) + 1);
  const odf = new Float32Array(frames);
  let prevMag: Float64Array | null = null;
  let prevEnergy = 0;
  const re = new Float64Array(frameSize);
  const im = new Float64Array(frameSize);
  for (let f = 0; f < frames; f++) {
    const start = f * hopSize;
    let energy = 0;
    for (let i = 0; i < frameSize; i++) {
      const v = signal[start + i]!;
      re[i] = v * window[i]!;
      im[i] = 0;
      energy += v * v;
    }
    fftInPlace(re, im);
    const mag = new Float64Array(frameSize / 2);
    let flux = 0;
    for (let k = 0; k < mag.length; k++) {
      mag[k] = Math.log1p(10 * Math.hypot(re[k]!, im[k]!));
      if (prevMag) flux += Math.max(0, mag[k]! - prevMag[k]!);
    }
    const rms = Math.sqrt(energy / frameSize);
    const rise = Math.max(0, rms - prevEnergy);
    odf[f] = prevMag ? flux / mag.length + energyWeight * rise : 0;
    prevMag = mag;
    prevEnergy = rms;
  }
  return odf;
}

export function detectOnsets(signal: Float32Array, options: OnsetOptions): DetectedOnset[] {
  const o = {
    frameSize: 1024,
    hopSize: 256,
    multiplier: 1.5,
    delta: 0.05,
    medianWindow: 16,
    minInterOnsetSeconds: 0.05,
    energyWeight: 4,
    ...options,
  };
  const odf = onsetDetectionFunction(signal, o);
  let max = 0;
  for (const v of odf) max = Math.max(max, v);
  if (max <= 0) return [];
  const norm = Array.from(odf, (v) => v / max);
  const out: DetectedOnset[] = [];
  const minGapFrames = Math.ceil((o.minInterOnsetSeconds * o.sampleRate) / o.hopSize);
  let lastFrame = -Infinity;
  for (let f = 1; f < norm.length - 1; f++) {
    const v = norm[f]!;
    if (v < norm[f - 1]! || v < norm[f + 1]!) continue;
    const lo = Math.max(0, f - o.medianWindow);
    const hi = Math.min(norm.length, f + o.medianWindow + 1);
    const neighbourhood = norm.slice(lo, hi).sort((a, b) => a - b);
    const median = neighbourhood[Math.floor(neighbourhood.length / 2)]!;
    if (v < median * o.multiplier + o.delta) continue;
    if (f - lastFrame < minGapFrames) {
      // Keep the stronger of two nearby peaks.
      if (out.length && v > out[out.length - 1]!.strength) {
        out[out.length - 1] = { time: frameTime(f, o), strength: v };
        lastFrame = f;
      }
      continue;
    }
    out.push({ time: frameTime(f, o), strength: v });
    lastFrame = f;
  }
  return out;
}

function frameTime(frame: number, o: { hopSize: number; frameSize: number; sampleRate: number }): number {
  // Flux at frame f reflects the change between f-1 and f; the transient lies
  // near the start of frame f's window plus a quarter window (Hann rise).
  return (frame * o.hopSize + o.frameSize / 4) / o.sampleRate;
}
