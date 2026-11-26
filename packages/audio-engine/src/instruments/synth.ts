/**
 * Original SYNTHESIZED practice sounds. These are approximations made from
 * oscillators, filtered noise and a Karplus–Strong string model. They are NOT
 * recordings of kebero, tsenatsil, begena or krar and the UI always labels
 * them "synthetic practice sound". Users and instructors may import their own
 * licensed samples (sample store) which take precedence when present.
 */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type KeberoZone = 'left' | 'right';

/** Two clearly different practice timbres: a low, round "left" and a brighter "right" with a slap component. */
export function renderDrumHit(zone: KeberoZone, sampleRate: number, velocity = 0.8): Float32Array {
  const n = Math.round(sampleRate * 0.45);
  const out = new Float32Array(n);
  const rand = rng(zone === 'left' ? 11 : 29);
  const [f0, f1, tau, noiseAmt, noiseTau] = zone === 'left' ? [140, 85, 0.1, 0.12, 0.012] : [420, 300, 0.05, 0.55, 0.03];
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.03);
    phase += (2 * Math.PI * f) / sampleRate;
    const body = Math.sin(phase) * Math.exp(-t / tau);
    const noise = (rand() * 2 - 1) * Math.exp(-t / noiseTau) * noiseAmt;
    out[i] = (body * 0.8 + noise) * velocity;
  }
  return out;
}

/** A shake: several bright rattles within ~120 ms. */
export function renderShake(sampleRate: number, intensity = 0.7): Float32Array {
  const n = Math.round(sampleRate * 0.4);
  const out = new Float32Array(n);
  const rand = rng(47);
  const hits = [0, 0.022, 0.047, 0.071, 0.098];
  for (const [k, h] of hits.entries()) {
    const start = Math.round(h * sampleRate);
    let prev = 0;
    for (let i = 0; start + i < n; i++) {
      const t = i / sampleRate;
      const w = rand() * 2 - 1;
      const bright = w - prev; // crude high-pass (first difference)
      prev = w;
      out[start + i]! += bright * Math.exp(-t / 0.05) * intensity * (0.5 + 0.1 * (4 - k)) * 0.5;
    }
  }
  return out;
}

/** Karplus–Strong plucked string with a gentle low-pass in the loop. */
export function renderPluck(hz: number, sampleRate: number, seconds = 1.6, brightness = 0.5, velocity = 0.7): Float32Array {
  const period = Math.max(2, Math.round(sampleRate / hz));
  const n = Math.round(sampleRate * seconds);
  const out = new Float32Array(n);
  const rand = rng(Math.round(hz * 100));
  const buf = new Float32Array(period);
  for (let i = 0; i < period; i++) buf[i] = (rand() * 2 - 1) * brightness + Math.sin((2 * Math.PI * i) / period) * (1 - brightness);
  let idx = 0;
  const damp = 0.996;
  for (let i = 0; i < n; i++) {
    const cur = buf[idx]!;
    const nxt = buf[(idx + 1) % period]!;
    out[i] = cur * velocity;
    buf[idx] = 0.5 * (cur + nxt) * damp;
    idx = (idx + 1) % period;
  }
  return out;
}

export interface PatternVoiceEvent {
  time: number;
  type: string;
  accent?: boolean;
  /** For string events: frequency in Hz (from the active tuning profile). */
  hz?: number;
}

/** Renders a timed event list to audio using the synthetic voices (or user samples when supplied). */
export function renderEventsAudio(
  events: PatternVoiceEvent[],
  sampleRate: number,
  totalSeconds: number,
  samples: Partial<Record<string, Float32Array>> = {},
): Float32Array {
  const out = new Float32Array(Math.ceil(totalSeconds * sampleRate));
  const cache = new Map<string, Float32Array>();
  const voice = (e: PatternVoiceEvent): Float32Array => {
    const vel = e.accent ? 1 : 0.65;
    const key = `${e.type}|${e.hz ?? ''}|${vel}`;
    let v = cache.get(key);
    if (!v) {
      const user = samples[e.type];
      if (user) v = Float32Array.from(user, (x) => x * vel);
      else if (e.type === 'left' || e.type === 'right') v = renderDrumHit(e.type, sampleRate, vel);
      else if (e.type === 'shake') v = renderShake(sampleRate, vel);
      else if (e.type === 'string' && e.hz) v = renderPluck(e.hz, sampleRate, 1.4, 0.5, vel);
      else if (e.type === 'strum') v = Float32Array.from(renderShake(sampleRate, vel * 0.5), (x, i) => x + (renderDrumHit('right', sampleRate, vel * 0.4)[i] ?? 0));
      else if (e.type === 'mute') v = renderDrumHit('left', sampleRate, vel * 0.25);
      else v = renderDrumHit('left', sampleRate, vel);
      cache.set(key, v);
    }
    return v;
  };
  for (const e of events) {
    const v = voice(e);
    const o = Math.round(e.time * sampleRate);
    for (let i = 0; i < v.length && o + i < out.length; i++) out[o + i]! += v[i]!;
  }
  return out;
}
