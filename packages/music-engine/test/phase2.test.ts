import { describe, expect, it } from 'vitest';
import {
  EXERCISES,
  EditHistory,
  analyseVoiceAssessment,
  applyMelodyOps,
  buildExercise,
  chooseTonic,
  coachingFromScore,
  compareCompatible,
  constrainedDtw,
  melodyFromNotes,
  midiToHz,
  phrasesOf,
  planDailyWarmup,
  scoreVocalPerformance,
  suggestTransposition,
  transformMelody,
} from '../src';
import type { PitchSample, ReferenceMelody, VocalFrame } from '../src';

const HOP = 0.0107;

/** Reference: two phrases — a rising line then a held note. */
function reference(): ReferenceMelody {
  return melodyFromNotes([
    { start: 1.0, duration: 0.5, hz: midiToHz(57) },
    { start: 1.5, duration: 0.5, hz: midiToHz(59) },
    { start: 2.0, duration: 0.5, hz: midiToHz(61) },
    { start: 2.5, duration: 0.8, hz: midiToHz(64) },
    { start: 4.0, duration: 1.2, hz: midiToHz(62) },
  ]);
}

/** Simulated singing of the reference with controllable deviations. */
function sing(
  ref: ReferenceMelody,
  opts: { cents?: number; delay?: number; octave?: number; jitter?: number; flat?: boolean; centroid?: number; confidence?: number; contaminated?: boolean; silence?: boolean } = {},
): VocalFrame[] {
  const out: VocalFrame[] = [];
  const dur = ref.hz.length * ref.hop + 1;
  let firstHz: number | null = null;
  for (let t = 0; t < dur; t += HOP) {
    const src = t - (opts.delay ?? 0);
    const i = Math.floor(src / ref.hop);
    let hz = i >= 0 && i < ref.hz.length ? ref.hz[i]! : null;
    if (hz !== null && opts.flat) hz = firstHz ??= hz;
    if (hz !== null) {
      const wobble = opts.jitter ? opts.jitter * Math.sin(t * 37) : 0;
      hz = hz * 2 ** (((opts.cents ?? 0) + wobble) / 1200) * 2 ** (opts.octave ?? 0);
    }
    if (opts.silence) hz = null;
    out.push({ time: t, hz, confidence: hz === null ? 0 : (opts.confidence ?? 0.95), contaminated: opts.contaminated, centroidRatio: hz === null ? null : (opts.centroid ?? 4) });
  }
  return out;
}

describe('melody model', () => {
  it('applies non-destructive edits with undo/redo', () => {
    const base = reference();
    const h = new EditHistory();
    h.push({ op: 'octave', start: 1.0, end: 1.5, octaves: 1 });
    h.push({ op: 'silence', start: 4.0, end: 4.5 });
    const edited = applyMelodyOps(base, h.ops);
    expect(edited.hz[110]).toBeCloseTo(midiToHz(69));
    expect(edited.hz[420]).toBeNull();
    expect(base.hz[110]).toBeCloseTo(midiToHz(57)); // base untouched
    h.undo();
    expect(applyMelodyOps(base, h.ops).hz[420]).not.toBeNull();
    h.redo();
    expect(applyMelodyOps(base, h.ops).hz[420]).toBeNull();
    const restored = applyMelodyOps(base, [...h.ops, { op: 'restore', start: 0, end: 10 }]);
    expect(restored.hz).toEqual(base.hz);
  });

  it('keeps continuous pitch (no quantisation) when shifting by cents', () => {
    const edited = applyMelodyOps(reference(), [{ op: 'shift-cents', start: 1.0, end: 1.5, cents: 37 }]);
    expect(1200 * Math.log2(edited.hz[110]! / midiToHz(57))).toBeCloseTo(37);
  });

  it('detects phrases from silence gaps', () => {
    const p = phrasesOf(reference());
    expect(p).toHaveLength(2);
    expect(p[0]!.start).toBeCloseTo(1);
    expect(p[0]!.end).toBeCloseTo(3.3);
    expect(p[1]!.start).toBeCloseTo(4);
    expect(p[1]!.end).toBeCloseTo(5.2);
  });

  it('transforms pitch and time consistently', () => {
    const t = transformMelody(reference(), { semitones: 3, speed: 0.5 });
    expect(t.hop).toBeCloseTo(0.02);
    expect(t.hz[110]).toBeCloseTo(midiToHz(60));
    expect(phrasesOf(t)[0]!.start).toBeCloseTo(2);
  });

  it('suggests a minimal transposition into the comfortable range', () => {
    const s = suggestTransposition(reference(), { lowMidi: 48, highMidi: 58 });
    expect(s).toEqual({ semitones: -6, fits: true });
    expect(suggestTransposition(reference(), null)).toBeNull();
  });
});

describe('constrained DTW', () => {
  it('aligns a delayed sequence within the band', () => {
    const ref = Array.from({ length: 50 }, (_, i) => ({ time: i * 0.01, value: i < 25 ? 0 : 200 }));
    const perf = ref.map((p) => ({ time: p.time + 0.05, value: p.value }));
    const r = constrainedDtw(ref, perf, 0.1)!;
    expect(r.meanCost).toBe(0);
    expect(constrainedDtw(ref, perf.map((p) => ({ ...p, time: p.time + 1 })), 0.1)).toBeNull();
  });
});

describe('vocal scoring (zema.vocal-score@1.0.0)', () => {
  const ref = reference();

  it('scores an accurate performance highly', () => {
    const r = scoreVocalPerformance(ref, sing(ref, { jitter: 8 }));
    expect(r.status).toBe('scored');
    expect(r.overall!).toBeGreaterThan(85);
    expect(r.findings.filter((f) => ['flat', 'sharp', 'start-low', 'flat-contour'].includes(f.kind))).toEqual([]);
  });

  it('accepts singing in another octave (octave-invariant default)', () => {
    expect(scoreVocalPerformance(ref, sing(ref, { octave: -1 })).overall!).toBeGreaterThan(85);
  });

  it('singing flat reduces pitch accuracy and produces a flat finding', () => {
    const good = scoreVocalPerformance(ref, sing(ref));
    const flat = scoreVocalPerformance(ref, sing(ref, { cents: -90 }));
    expect(flat.dimensions.absoluteAccuracy!).toBeLessThan(good.dimensions.absoluteAccuracy! - 0.5);
    expect(flat.overall!).toBeLessThan(good.overall!);
    expect(flat.findings.some((f) => f.kind === 'flat')).toBe(true);
    // Relative (key-invariant) accuracy stays high: the melody shape was right.
    expect(flat.dimensions.relativeAccuracy!).toBeGreaterThan(0.9);
  });

  it('silence cannot earn a score', () => {
    const r = scoreVocalPerformance(ref, sing(ref, { silence: true }));
    expect(r.status).toBe('insufficient-evidence');
    expect(r.overall).toBeNull();
    expect(r.reasons).toContain('insufficient-coverage');
  });

  it('low-confidence (noisy) frames are excluded and cannot pass', () => {
    const r = scoreVocalPerformance(ref, sing(ref, { confidence: 0.3 }));
    expect(r.status).toBe('insufficient-evidence');
  });

  it('detects a flat contour where the melody rises', () => {
    const r = scoreVocalPerformance(ref, sing(ref, { flat: true }));
    const items = coachingFromScore(r);
    expect(r.findings.some((f) => f.kind === 'flat-contour' && f.phraseIndex === 0)).toBe(true);
    expect(items.some((c) => c.messageKey === 'flatContour')).toBe(true);
  });

  it('measures early starts separately from pitch alignment', () => {
    const r = scoreVocalPerformance(ref, sing(ref, { delay: -0.3 }), { profile: 'intermediate' });
    expect(r.findings.some((f) => f.kind === 'early')).toBe(true);
    expect(r.dimensions.absoluteAccuracy!).toBeGreaterThan(0.9); // DTW still aligns pitch
    expect(r.dimensions.timing!).toBeLessThan(0.7);
  });

  it('aligns pitch when the learner was already voicing before the phrase (regression)', () => {
    const target = melodyFromNotes([{ start: 2, duration: 4, hz: midiToHz(59) }]);
    const frames = Array.from({ length: 600 }, (_, i) => ({ time: i * HOP, hz: midiToHz(59) * 2 ** (-80 / 1200), confidence: 0.95 }));
    const r = scoreVocalPerformance(target, frames);
    expect(r.dimensions.absoluteAccuracy).toBe(0);
    expect(r.findings.some((f) => f.kind === 'flat')).toBe(true);
    const good = scoreVocalPerformance(target, frames.map((f) => ({ ...f, hz: midiToHz(59) })));
    expect(good.dimensions.absoluteAccuracy).toBe(1);
  });

  it('transposition changes targets: singing the original key against a +3 target is penalised', () => {
    const transposed = transformMelody(ref, { semitones: 3, speed: 1 });
    expect(scoreVocalPerformance(transposed, sing(transposed)).overall!).toBeGreaterThan(85);
    const wrongKey = scoreVocalPerformance(transposed, sing(ref));
    expect(wrongKey.dimensions.absoluteAccuracy!).toBeLessThan(0.2);
  });

  it('rejects humming in a lyric assessment but not in melody practice', () => {
    const hummed = sing(ref, { centroid: 1.4 });
    expect(scoreVocalPerformance(ref, hummed, { mode: 'lyrics' }).reasons).toContain('humming-suspected');
    expect(scoreVocalPerformance(ref, hummed, { mode: 'melody' }).status).toBe('scored');
  });

  it('refuses to score reference leakage', () => {
    const r = scoreVocalPerformance(ref, sing(ref, { contaminated: true }));
    expect(r.reasons).toContain('reference-leakage');
    expect(coachingFromScore(r)[0]!.suggestion).toEqual({ type: 'use-headphones' });
  });

  it('is deterministic and fingerprints its configuration', () => {
    const a = scoreVocalPerformance(ref, sing(ref, { cents: 20 }), { context: { reference: 'v1' } });
    const b = scoreVocalPerformance(ref, sing(ref, { cents: 20 }), { context: { reference: 'v1' } });
    const c = scoreVocalPerformance(ref, sing(ref, { cents: 20 }), { context: { reference: 'v2' } });
    expect(a).toEqual(b);
    expect(a.configHash).not.toBe(c.configHash);
  });

  it('compares progress only between compatible attempts', () => {
    expect(compareCompatible({ configHash: 'x', overall: 80, createdAt: '2026-02' }, [{ configHash: 'y', overall: 60, createdAt: '2026-01' }])).toBeNull();
    expect(compareCompatible({ configHash: 'x', overall: 80, createdAt: '2026-02' }, [{ configHash: 'x', overall: 60, createdAt: '2026-01' }])).toEqual({ previous: 60, current: 80, delta: 20, attempts: 2 });
  });
});

describe('exercise engine', () => {
  it('defines 20 original technique exercises covering every required kind', () => {
    expect(EXERCISES).toHaveLength(20);
    const kinds = new Set(EXERCISES.map((e) => e.kind));
    for (const k of ['hum', 'start-note', 'sustain', 'interval', 'glide', 'phrase-imitation', 'call-response', 'stability', 'register', 'rhythm', 'ear-training', 'breath', 'vowel']) {
      expect(kinds.has(k as never)).toBe(true);
    }
    expect(EXERCISES.every((e) => e.provenance === 'original-technique-exercise')).toBe(true);
  });

  it('personalises the tonic to the comfortable range', () => {
    const def = EXERCISES.find((e) => e.id === 'fifth-leap')!;
    const tonic = chooseTonic(def, { lowMidi: 50, highMidi: 62 });
    expect(tonic).toBeGreaterThanOrEqual(50);
    expect(tonic + 7).toBeLessThanOrEqual(62);
  });

  it('builds call-and-response with the answer after the call', () => {
    const built = buildExercise(EXERCISES.find((e) => e.id === 'call-answer-1')!, 57, 1);
    expect(built.singStart).toBeGreaterThan(0);
    expect(phrasesOf(built.target)[0]!.start).toBeCloseTo(built.singStart);
    const slower = buildExercise(EXERCISES.find((e) => e.id === 'call-answer-1')!, 57, 0.5);
    expect(slower.singStart).toBeCloseTo(built.singStart * 2);
  });

  it('plans a deterministic daily warm-up that starts gently and includes measured difficulties', () => {
    const a = planDailyWarmup({ date: '2026-11-25', minutes: 10, recentDifficulties: ['thirds'] });
    const b = planDailyWarmup({ date: '2026-11-25', minutes: 10, recentDifficulties: ['thirds'] });
    expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id));
    expect(a[0]!.id).toBe('breath-plan');
    expect(a[1]!.id).toBe('hum-tonic');
    expect(a.map((e) => e.id)).toContain('thirds');
    expect(planDailyWarmup({ date: '2026-11-26', minutes: 30 }).length).toBeGreaterThan(a.length);
  });
});

describe('voice assessment', () => {
  const frames = (midis: number[], t0 = 0, step = HOP, confidence = 0.95): PitchSample[] =>
    midis.map((m, i) => ({ time: t0 + i * step, frequencyHz: midiToHz(m), confidence, voiced: true }));
  const glide = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
  const hold = (m: number, n: number) => Array.from({ length: n }, () => m);

  it('separates observed from comfortable range and keeps voice types provisional', () => {
    const r = analyseVoiceAssessment([
      { task: 'speaking', frames: frames(hold(50, 200)) },
      { task: 'sustain', frames: frames(hold(53, 200)) },
      { task: 'descend', frames: frames([...glide(53, 43, 150), ...hold(43, 40)]) },
      { task: 'ascend', frames: frames([...glide(53, 65, 150), ...hold(65, 40)]) },
      { task: 'match', frames: frames([...hold(52.1, 150), ...hold(55, 150)], 0), targets: [{ start: 0, end: 1.5, hz: midiToHz(52) }, { start: 1.6, end: 3.2, hz: midiToHz(55) }] },
    ]);
    expect(r.observedLowMidi).toBeCloseTo(43, 0);
    expect(r.observedHighMidi).toBeCloseTo(65, 0);
    expect(r.comfortableLowMidi).toBe(45);
    expect(r.comfortableHighMidi).toBe(62);
    expect(r.matchingErrorCents!).toBeLessThan(15);
    expect(['low', 'moderate']).toContain(r.confidence);
    expect(r.provisionalVoiceTypes.length).toBeGreaterThan(0);
  });

  it('reports insufficient evidence without range data', () => {
    const r = analyseVoiceAssessment([{ task: 'speaking', frames: frames(hold(50, 10)) }]);
    expect(r.confidence).toBe('insufficient');
    expect(r.provisionalVoiceTypes).toEqual([]);
  });
});
