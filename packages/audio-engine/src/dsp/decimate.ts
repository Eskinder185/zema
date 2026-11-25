/**
 * Integer-factor decimation with a windowed-sinc low-pass FIR (band-limited,
 * unlike resampleLinear). Used by the pitch worker to bring 44.1/48 kHz input
 * down to ~16–24 kHz before F0 estimation.
 */

export function designLowpass(cutoffNormalized: number, taps = 63): Float32Array {
  if (taps % 2 === 0) taps += 1;
  const h = new Float32Array(taps);
  const mid = (taps - 1) / 2;
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - mid;
    const sinc = x === 0 ? 2 * cutoffNormalized : Math.sin(2 * Math.PI * cutoffNormalized * x) / (Math.PI * x);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1)); // Blackman
    h[i] = sinc * w;
    sum += h[i]!;
  }
  for (let i = 0; i < taps; i++) h[i]! /= sum;
  return h;
}

export class Decimator {
  readonly factor: number;
  readonly outputRate: number;
  private readonly fir: Float32Array;

  constructor(inputRate: number, targetRate = 16000, taps = 63) {
    this.factor = Math.max(1, Math.floor(inputRate / targetRate));
    this.outputRate = inputRate / this.factor;
    // Cut at 90 % of the new Nyquist.
    this.fir = designLowpass((0.45 / this.factor), taps);
  }

  /** Filters and downsamples a block (edges are zero-padded; fine for analysis windows). */
  process(input: Float32Array): Float32Array {
    if (this.factor === 1) return input;
    const h = this.fir;
    const half = (h.length - 1) / 2;
    const outLen = Math.floor(input.length / this.factor);
    const out = new Float32Array(outLen);
    for (let o = 0; o < outLen; o++) {
      const centre = o * this.factor;
      let acc = 0;
      for (let k = 0; k < h.length; k++) {
        const idx = centre + k - half;
        if (idx >= 0 && idx < input.length) acc += input[idx]! * h[k]!;
      }
      out[o] = acc;
    }
    return out;
  }
}
