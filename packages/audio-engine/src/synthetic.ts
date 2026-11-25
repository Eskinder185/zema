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

/** Exponential (log-frequency) sweep from f0 to f1. */
export function sweep(f0: number, f1: number, sampleRate: number, durationS: number, amplitude = 0.5): Float32Array {
  const n = Math.round(sampleRate * durationS);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const f = f0 * (f1 / f0) ** (i / n);
    phase += (2 * Math.PI * f) / sampleRate;
    out[i] = amplitude * Math.sin(phase);
  }
  return out;
}

/** Harmonic tone with sinusoidal vibrato (depth in cents, rate in Hz). */
export function vibratoTone(
  frequencyHz: number,
  sampleRate: number,
  durationS: number,
  depthCents = 50,
  rateHz = 5.5,
  harmonics = 5,
  amplitude = 0.5,
): Float32Array {
  const n = Math.round(sampleRate * durationS);
  const out = new Float32Array(n);
  let phase = 0;
  let norm = 0;
  for (let h = 1; h <= harmonics; h++) norm += 1 / h;
  for (let i = 0; i < n; i++) {
    const f = frequencyHz * 2 ** ((depthCents * Math.sin((2 * Math.PI * rateHz * i) / sampleRate)) / 1200);
    phase += (2 * Math.PI * f) / sampleRate;
    let s = 0;
    for (let h = 1; h <= harmonics; h++) if (f * h < sampleRate / 2) s += Math.sin(phase * h) / h;
    out[i] = (amplitude * s) / norm;
  }
  return out;
}

/** Hard clipping at ±level (then normalised so the clipped plateau sits at full scale). */
export function hardClip(x: Float32Array, level = 0.3): Float32Array {
  return Float32Array.from(x, (v) => Math.max(-level, Math.min(level, v)) / level);
}

export function mixSignals(a: Float32Array, b: Float32Array, gainB = 1): Float32Array {
  const out = new Float32Array(Math.max(a.length, b.length));
  for (let i = 0; i < out.length; i++) out[i] = (a[i] ?? 0) + gainB * (b[i] ?? 0);
  return out;
}

export function concatSignals(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Decaying noise burst — a crude percussive strike for onset tests. */
export function percussiveHit(sampleRate: number, durationS = 0.15, amplitude = 0.8, seed = 3): Float32Array {
  const n = Math.round(sampleRate * durationS);
  const noise = whiteNoise(n, 1, seed);
  const tone = sine(180, sampleRate, n, 1);
  return Float32Array.from(noise, (v, i) => amplitude * Math.exp(-i / (n / 8)) * (0.6 * v + 0.4 * tone[i]!));
}

/** Places copies of `event` at the given times (seconds) in a buffer of `durationS`. */
export function placeEvents(event: Float32Array, times: number[], sampleRate: number, durationS: number): Float32Array {
  const out = new Float32Array(Math.round(sampleRate * durationS));
  for (const t of times) {
    const start = Math.round(t * sampleRate);
    for (let i = 0; i < event.length && start + i < out.length; i++) out[start + i]! += event[i]!;
  }
  return out;
}
