import { describe, expect, it } from 'vitest';
import {
  Decimator,
  McLeodPitchEstimator,
  NoiseFloorTracker,
  PitchTracker,
  Transport,
  YinPitchEstimator,
  analyseCalibration,
  concatSignals,
  decodeWavMono,
  detectLeakage,
  detectOnsets,
  encodeWav,
  harmonicTone,
  hardClip,
  percussiveHit,
  pitchShift,
  placeEvents,
  planClicks,
  renderClick,
  renderNotes,
  sine,
  sweep,
  timeStretch,
  vibratoTone,
  whiteNoise,
} from '../src';

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

function track(signal: Float32Array, sr: number, algorithm: 'yin' | 'mpm' = 'mpm', frame = 2048, hop = 512) {
  const t = new PitchTracker({ inputSampleRate: sr, algorithm });
  const out = [];
  for (let i = 0; i + frame <= signal.length; i += hop) out.push(t.process(signal.subarray(i, i + frame), i));
  return out;
}

describe('McLeod pitch method', () => {
  const sr = 16000;
  const mpm = new McLeodPitchEstimator({ sampleRate: sr });
  it.each([87.31, 130.81, 220, 392, 698.46])('estimates %s Hz within 10 cents', (f) => {
    const r = mpm.estimate(harmonicTone(f, sr, 1024));
    expect(r.voiced).toBe(true);
    expect(Math.abs(cents(r.frequencyHz!, f))).toBeLessThan(10);
  });
  it('reports noise as unvoiced', () => {
    expect(mpm.estimate(whiteNoise(1024, 0.3, 11)).voiced).toBe(false);
  });
});

describe('decimator', () => {
  it('preserves an in-band tone and attenuates an out-of-band tone', () => {
    const d = new Decimator(48000, 16000);
    expect(d.factor).toBe(3);
    const inBand = d.process(sine(440, 48000, 4800, 1));
    const outBand = d.process(sine(12000, 48000, 4800, 1));
    const rms = (x: Float32Array) => Math.sqrt(x.slice(50, -50).reduce((a, v) => a + v * v, 0) / (x.length - 100));
    expect(rms(inBand)).toBeGreaterThan(0.65);
    expect(rms(outBand)).toBeLessThan(0.01);
  });
});

describe('PitchTracker', () => {
  it.each([44100, 48000])('tracks a steady tone at %i Hz without emitting pitch in silence', (sr) => {
    const signal = concatSignals(new Float32Array(sr / 2), harmonicTone(196, sr, sr), new Float32Array(sr / 2));
    const frames = track(signal, sr);
    const voiced = frames.filter((f) => f.voiced);
    expect(voiced.length).toBeGreaterThan(60);
    for (const f of frames) if (!f.voiced) expect(f.hz).toBeNull();
    const errs = voiced.map((f) => Math.abs(cents(f.hz!, 196))).sort((a, b) => a - b);
    expect(errs[Math.floor(errs.length / 2)]!).toBeLessThan(5);
    // Silence frames at the start must be unvoiced.
    expect(frames.slice(0, 5).every((f) => !f.voiced)).toBe(true);
  });

  it('follows a sweep and reports a monotonically rising contour', () => {
    const sr = 48000;
    const frames = track(sweep(150, 600, sr, 2), sr).filter((f) => f.voiced);
    const first = frames.slice(0, 5).map((f) => f.hz!);
    const last = frames.slice(-5).map((f) => f.hz!);
    expect(Math.min(...last)).toBeGreaterThan(Math.max(...first) * 2.5);
  });

  it('folds brief octave errors back to the established octave', () => {
    const sr = 48000;
    const t = new PitchTracker({ inputSampleRate: sr });
    const base = harmonicTone(220, sr, 2048);
    const octave = harmonicTone(440, sr, 2048);
    const out = [];
    for (let i = 0; i < 6; i++) out.push(t.process(base, i * 512));
    out.push(t.process(octave, 6 * 512)); // one-frame octave jump
    out.push(t.process(base, 7 * 512));
    expect(out[6]!.octaveCorrected).toBe(true);
    expect(Math.abs(cents(out[6]!.hz!, 220))).toBeLessThan(20);
  });

  it('accepts a sustained octave change as real', () => {
    const sr = 48000;
    const t = new PitchTracker({ inputSampleRate: sr });
    const base = harmonicTone(220, sr, 2048);
    const octave = harmonicTone(440, sr, 2048);
    let last;
    for (let i = 0; i < 6; i++) t.process(base, i * 512);
    for (let i = 6; i < 16; i++) last = t.process(octave, i * 512);
    expect(Math.abs(cents(last!.hz!, 440))).toBeLessThan(20);
  });

  it('does not voice broadband noise', () => {
    const sr = 48000;
    const frames = track(whiteNoise(sr, 0.2, 5), sr);
    expect(frames.filter((f) => f.voiced).length / frames.length).toBeLessThan(0.05);
  });

  it('tracks vibrato around the centre pitch', () => {
    const sr = 48000;
    const voiced = track(vibratoTone(330, sr, 1.5, 40, 5.5), sr).filter((f) => f.voiced);
    const centre = voiced.map((f) => cents(f.hz!, 330)).sort((a, b) => a - b)[Math.floor(voiced.length / 2)]!;
    expect(Math.abs(centre)).toBeLessThan(15);
  });

  it('flags clipping', () => {
    const sr = 48000;
    const frames = track(hardClip(harmonicTone(220, sr, sr / 2)), sr);
    expect(frames.some((f) => f.clipped)).toBe(true);
  });
});

describe('noise floor tracker', () => {
  it('tracks the 10th percentile over a rolling window', () => {
    const t = new NoiseFloorTracker(1);
    for (let i = 0; i < 100; i++) t.push(i % 10 === 0 ? -20 : -60, i * 0.01);
    expect(t.value()).toBe(-60);
  });
});

describe('onset detection', () => {
  const sr = 44100;
  it('detects isolated percussive hits within 15 ms', () => {
    const times = [0.5, 1.0, 1.5, 2.0, 2.4];
    const signal = mixSignals(placeEvents(percussiveHit(sr), times, sr, 3), whiteNoise(3 * sr, 0.005, 9));
    const onsets = detectOnsets(signal, { sampleRate: sr });
    expect(onsets).toHaveLength(times.length);
    onsets.forEach((o, i) => expect(Math.abs(o.time - times[i]!)).toBeLessThan(0.015));
  });
  it('returns nothing for silence', () => {
    expect(detectOnsets(new Float32Array(sr), { sampleRate: sr })).toEqual([]);
  });
});

function mixSignals(a: Float32Array, b: Float32Array) {
  return Float32Array.from(a, (v, i) => v + (b[i] ?? 0));
}

describe('latency calibration analysis', () => {
  it('recovers a known round-trip delay from a captured click train', () => {
    const sr = 48000;
    const plan = planClicks(1.0, 8, 0.5);
    const delay = 0.137;
    const captureStart = 0.9;
    const click = renderClick(sr);
    const captured = placeEvents(click, plan.times.map((t) => t + delay - captureStart), sr, 5);
    const noisy = mixSignals(Float32Array.from(captured, (v) => v * 0.3), whiteNoise(captured.length, 0.003, 4));
    const result = analyseCalibration(noisy, sr, captureStart, plan);
    expect(result).not.toBeNull();
    expect(Math.abs(result!.roundTripMs - delay * 1000)).toBeLessThan(8);
    expect(result!.clicksDetected).toBe(8);
  });
  it('returns null when clicks are not heard (headphones)', () => {
    const plan = planClicks(1, 8, 0.5);
    expect(analyseCalibration(whiteNoise(48000 * 5, 0.002, 2), 48000, 0.9, plan)).toBeNull();
  });
});

describe('time stretching and pitch shifting', () => {
  const sr = 22050;
  const yin = new YinPitchEstimator({ sampleRate: sr });
  const pitchOf = (x: Float32Array) => yin.estimate(x.subarray(Math.floor(x.length / 2), Math.floor(x.length / 2) + 2048)).frequencyHz!;

  it('changes duration but not pitch', () => {
    const x = harmonicTone(220, sr, sr);
    const slow = timeStretch(x, 0.75, sr);
    expect(slow.length).toBeCloseTo(x.length / 0.75, -2);
    expect(Math.abs(cents(pitchOf(slow), 220))).toBeLessThan(10);
  });

  it.each([-5, -2, 3, 7])('shifts pitch by %i semitones and keeps duration', (s) => {
    const x = harmonicTone(220, sr, sr);
    const y = pitchShift(x, s, sr);
    expect(y.length).toBe(x.length);
    expect(Math.abs(cents(pitchOf(y), 220 * 2 ** (s / 12)))).toBeLessThan(15);
  });
});

describe('transport', () => {
  function fakeCtx() {
    const ctx = {
      currentTime: 10,
      destination: {},
      createGain: () => ({ connect() {}, disconnect() {}, gain: { value: 1 } }),
      createBufferSource: () => ({ connect() {}, disconnect() {}, start() {}, stop() {}, onended: null as null | (() => void), buffer: null, loop: false, loopStart: 0, loopEnd: 0 }),
    };
    return ctx as unknown as BaseAudioContext & { currentTime: number };
  }
  it('maps context time to reference time with speed and seeking', () => {
    const ctx = fakeCtx();
    const t = new Transport(ctx);
    t.load({ duration: 20 } as AudioBuffer, 0.5); // 20 s buffer at half speed = 10 s of reference
    expect(t.duration).toBe(10);
    const when = t.play(2, 0.1);
    expect(when).toBeCloseTo(10.1);
    (ctx as { currentTime: number }).currentTime = 12.1;
    expect(t.referenceTime()).toBeCloseTo(3); // 2 s of buffer at speed 0.5 = 1 s of reference
    expect(t.contextTimeOf(3)).toBeCloseTo(12.1);
    t.pause();
    expect(t.referenceTime()).toBeCloseTo(3);
    t.setLoop({ start: 1, end: 2 });
    t.play(1, 0);
    (ctx as { currentTime: number }).currentTime = 12.1 + 3; // 1.5 s reference → wraps
    expect(t.referenceTime()).toBeCloseTo(1.5);
  });
});

describe('leakage detection', () => {
  it('flags captured contours that copy the played reference', () => {
    const played = Array.from({ length: 100 }, (_, i) => ({ time: i * 0.01, hz: 220 + i }));
    const leaked = played.map((p) => ({ ...p }));
    expect(detectLeakage(leaked, played).suspected).toBe(true);
    const sung = played.map((p, i) => ({ time: p.time, hz: (p.hz ?? 0) * 2 ** ((40 * Math.sin(i / 3)) / 1200) }));
    expect(detectLeakage(sung, played).suspected).toBe(false);
  });
});

describe('WAV and synthesis', () => {
  it('round-trips WAV encoding', () => {
    const x = sine(440, 16000, 1600, 0.5);
    const { samples, sampleRate } = decodeWavMono(encodeWav([x], 16000));
    expect(sampleRate).toBe(16000);
    expect(samples.length).toBe(x.length);
    expect(Math.abs(samples[100]! - x[100]!)).toBeLessThan(1e-3);
  });
  it('renders notes whose pitch matches the note list', () => {
    const sr = 22050;
    const x = renderNotes([{ start: 0, duration: 0.5, hz: 261.63 }, { start: 0.5, duration: 0.5, hz: 329.63 }], { sampleRate: sr });
    const yin = new YinPitchEstimator({ sampleRate: sr });
    expect(Math.abs(cents(yin.estimate(x.subarray(4000, 6048)).frequencyHz!, 261.63))).toBeLessThan(10);
    expect(Math.abs(cents(yin.estimate(x.subarray(15000, 17048)).frequencyHz!, 329.63))).toBeLessThan(10);
  });
});
