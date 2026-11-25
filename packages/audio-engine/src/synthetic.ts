/**
 * Deterministic synthetic signals for tests and self-checks. These are never
 * presented to learners as microphone analysis.
 */

export function sine(frequencyHz: number, sampleRate: number, length: number, amplitude = 0.5, phase = 0): Float32Array {
  const out = new Float32Array(length);
  const w = (2 * Math.PI * frequencyHz) / sampleRate;
  for (let i = 0; i < length; i++) out[i] = amplitude * Math.sin(w * i + phase);
  return out;
}

/** Harmonic tone (sawtooth-like decay) — a closer proxy for a voice than a pure sine. */
export function harmonicTone(
  frequencyHz: number,
  sampleRate: number,
  length: number,
  harmonics = 6,
  amplitude = 0.5,
): Float32Array {
  const out = new Float32Array(length);
  let norm = 0;
  for (let h = 1; h <= harmonics; h++) norm += 1 / h;
  for (let h = 1; h <= harmonics; h++) {
    const f = frequencyHz * h;
    if (f >= sampleRate / 2) break;
    const w = (2 * Math.PI * f) / sampleRate;
    for (let i = 0; i < length; i++) out[i]! += (amplitude / norm / h) * Math.sin(w * i);
  }
  return out;
}

/** Mulberry32 PRNG — deterministic white noise for reproducible tests. */
export function whiteNoise(length: number, amplitude = 0.1, seed = 1): Float32Array {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = (rand() * 2 - 1) * amplitude;
  return out;
}
