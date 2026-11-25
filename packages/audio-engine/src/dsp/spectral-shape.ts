import { magnitudeSpectrum } from './fft';

export interface SpectralShape {
  centroidHz: number;
  /** Geometric / arithmetic mean of the power spectrum (0 = tonal, 1 = noise-like). */
  flatness: number;
  /** Energy above 2 kHz relative to total (0..1). */
  highBandRatio: number;
}

function nextPow2Below(n: number): number {
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
}

/** Cheap spectral descriptors on the largest power-of-two prefix of the block. */
export function spectralShape(samples: Float32Array, sampleRate: number): SpectralShape {
  const n = nextPow2Below(samples.length);
  if (n < 64) return { centroidHz: 0, flatness: 1, highBandRatio: 0 };
  const mag = magnitudeSpectrum(samples.subarray(0, n));
  let num = 0;
  let den = 0;
  let logSum = 0;
  let high = 0;
  const binHz = sampleRate / n;
  for (let k = 1; k < mag.length; k++) {
    const p = mag[k]! * mag[k]! + 1e-12;
    num += k * binHz * p;
    den += p;
    logSum += Math.log(p);
    if (k * binHz >= 2000) high += p;
  }
  const count = mag.length - 1;
  return {
    centroidHz: den > 0 ? num / den : 0,
    flatness: Math.exp(logSum / count) / (den / count),
    highBandRatio: den > 0 ? high / den : 0,
  };
}
