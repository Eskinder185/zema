/**
 * Original instructional tone synthesis (no samples). Renders note sequences
 * with a soft harmonic timbre and ADSR envelope, offline to Float32Array, so
 * playback and visual targets come from the same note list.
 */

export interface SynthNote {
  /** Start time in seconds. */
  start: number;
  duration: number;
  /** Frequency in Hz, or null for a rest. */
  hz: number | null;
  gain?: number;
}

export interface SynthOptions {
  sampleRate: number;
  /** Relative harmonic amplitudes (1 = fundamental). */
  harmonics?: number[];
  attack?: number;
  release?: number;
  /** Vibrato depth in cents (0 = none) and rate in Hz. */
  vibratoCents?: number;
  vibratoRate?: number;
  /** Linear glide between consecutive notes (seconds, 0 = none). */
  glide?: number;
  tail?: number;
}

export function renderNotes(notes: SynthNote[], options: SynthOptions): Float32Array {
  const o = { harmonics: [1, 0.35, 0.15, 0.06], attack: 0.03, release: 0.08, vibratoCents: 0, vibratoRate: 5.5, glide: 0, tail: 0.25, ...options };
  const end = notes.reduce((m, n) => Math.max(m, n.start + n.duration), 0) + o.tail;
  const out = new Float32Array(Math.ceil(end * o.sampleRate));
  const norm = o.harmonics.reduce((a, b) => a + b, 0);
  notes.forEach((note, idx) => {
    if (note.hz === null) return;
    const prev = idx > 0 ? notes[idx - 1] : undefined;
    const startSample = Math.round(note.start * o.sampleRate);
    const len = Math.round(note.duration * o.sampleRate);
    const relLen = Math.round(o.release * o.sampleRate);
    const atkLen = Math.max(1, Math.round(o.attack * o.sampleRate));
    const gain = (note.gain ?? 0.5) / norm;
    let phase = 0;
    for (let i = 0; i < len + relLen && startSample + i < out.length; i++) {
      const t = i / o.sampleRate;
      let f = note.hz;
      if (o.glide > 0 && prev?.hz && t < o.glide) f = prev.hz * (note.hz / prev.hz) ** (t / o.glide);
      if (o.vibratoCents > 0) f *= 2 ** ((o.vibratoCents * Math.sin(2 * Math.PI * o.vibratoRate * t)) / 1200);
      phase += (2 * Math.PI * f) / o.sampleRate;
      const env = i < atkLen ? i / atkLen : i < len ? 1 : Math.max(0, 1 - (i - len) / relLen);
      let s = 0;
      for (let h = 0; h < o.harmonics.length; h++) {
        if (f * (h + 1) < o.sampleRate / 2) s += o.harmonics[h]! * Math.sin(phase * (h + 1));
      }
      out[startSample + i]! += s * gain * env;
    }
  });
  return out;
}

/** Metronome / count-in clicks at the given times. */
export function renderClicks(times: number[], sampleRate: number, accentEvery = 0, length?: number): Float32Array {
  const end = length ?? (times.length ? times[times.length - 1]! + 0.2 : 0);
  const out = new Float32Array(Math.ceil(end * sampleRate));
  times.forEach((t, i) => {
    const accent = accentEvery > 0 && i % accentEvery === 0;
    const f = accent ? 1500 : 1000;
    const start = Math.round(t * sampleRate);
    const n = Math.round(0.03 * sampleRate);
    for (let k = 0; k < n && start + k < out.length; k++) {
      out[start + k]! += Math.sin((2 * Math.PI * f * k) / sampleRate) * Math.exp(-k / (n / 6)) * (accent ? 0.6 : 0.4);
    }
  });
  return out;
}

/**
 * Continuous guide tone that follows a pitch contour (hop-spaced Hz values,
 * null = silence) — the optional "guided vocal" track. Phase-continuous with
 * short fades at voicing boundaries.
 */
export function renderContour(hz: Array<number | null>, hop: number, sampleRate: number, gain = 0.25): Float32Array {
  const n = Math.ceil(hz.length * hop * sampleRate);
  const out = new Float32Array(n);
  const harmonics = [1, 0.3, 0.12];
  let phase = 0;
  let env = 0;
  const fade = 1 / (0.015 * sampleRate);
  for (let i = 0; i < n; i++) {
    const f = hz[Math.min(hz.length - 1, Math.floor(i / (hop * sampleRate)))] ?? null;
    env = f ? Math.min(1, env + fade) : Math.max(0, env - fade);
    if (env <= 0) continue;
    if (f) phase += (2 * Math.PI * f) / sampleRate;
    let s = 0;
    for (let h = 0; h < harmonics.length; h++) s += harmonics[h]! * Math.sin(phase * (h + 1));
    out[i] = s * env * gain;
  }
  return out;
}
