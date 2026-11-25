import { describe, expect, it } from 'vitest';
import {
  QENETS,
  LITURGICAL_MODES,
  centsBetween,
  estimateVocalRange,
  foldCents,
  hzToMidi,
  midiToHz,
  nearestNote,
  qenetPitches,
  scoreOnsetTiming,
  scorePitchAccuracy,
} from '../src';
import type { PitchSample } from '../src';

describe('pitch conversions', () => {
  it('maps A4 and middle C', () => {
    expect(hzToMidi(440)).toBe(69);
    expect(midiToHz(60)).toBeCloseTo(261.626, 2);
    expect(nearestNote(261.626).label).toBe('C4');
  });

  it('measures and folds cents', () => {
    expect(centsBetween(880, 440)).toBeCloseTo(1200);
    expect(foldCents(1210)).toBeCloseTo(10);
    expect(foldCents(-1190)).toBeCloseTo(10);
    expect(nearestNote(445).cents).toBeCloseTo(19.56, 1);
  });

  it('rejects non-positive frequencies', () => {
    expect(() => hzToMidi(0)).toThrow(RangeError);
  });
});

describe('Ethiopian modes', () => {
  it('defines six pentatonic qenet approximations', () => {
    expect(QENETS).toHaveLength(6);
    for (const q of QENETS) {
      expect(q.semitones).toHaveLength(5);
      expect(q.reviewStatus).toBe('approximation-published');
    }
  });

  it('does not invent interval sets for liturgical modes', () => {
    for (const m of LITURGICAL_MODES) {
      expect(m.reviewStatus).toBe('requires-expert-definition');
      expect(m).not.toHaveProperty('semitones');
    }
  });

  it('expands a qenet across a range', () => {
    expect(qenetPitches('tezeta-major', 60, 60, 72)).toEqual([60, 62, 64, 67, 69, 72]);
  });
});

describe('vocal range estimation guardrails', () => {
  const hop = 0.02;
  const glide = (fromMidi: number, toMidi: number, n: number, confidence = 0.95): PitchSample[] =>
    Array.from({ length: n }, (_, i) => ({
      time: i * hop,
      frequencyHz: midiToHz(fromMidi + ((toMidi - fromMidi) * i) / (n - 1)),
      confidence,
      voiced: true,
    }));

  it('refuses to classify from too little data', () => {
    const r = estimateVocalRange(glide(48, 67, 20), hop);
    expect(r.status).toBe('insufficient-data');
    if (r.status === 'insufficient-data') {
      expect(r.reasons).toEqual(expect.arrayContaining(['too-few-voiced-samples', 'too-little-voiced-time']));
    }
  });

  it('refuses when the explored span is too narrow', () => {
    const r = estimateVocalRange(glide(57, 60, 400), hop);
    expect(r).toMatchObject({ status: 'insufficient-data', reasons: ['span-too-narrow'] });
  });

  it('ignores low-confidence frames', () => {
    const r = estimateVocalRange(glide(45, 69, 400, 0.5), hop);
    expect(r.status).toBe('insufficient-data');
  });

  it('returns candidate voice types — never a single definitive label', () => {
    const r = estimateVocalRange(glide(45, 67, 400), hop);
    expect(r.status).toBe('estimated');
    if (r.status === 'estimated') {
      expect(r.candidates.length).toBeGreaterThan(0);
      expect(r.candidates[0]!.type).toBe('baritone');
      expect(['low', 'moderate']).toContain(r.confidence);
      expect(r.disclaimerKey).toBe('voice.disclaimer');
    }
  });
});

describe('pitch accuracy scoring (zema.pitch-accuracy@0.1.0)', () => {
  const ref = Array.from({ length: 100 }, (_, i) => ({ time: i * 0.01, midi: 60 }));

  it('scores a perfectly sung contour at 100', () => {
    const perf = ref.map((r) => ({ time: r.time, frequencyHz: midiToHz(60), voiced: true }));
    const s = scorePitchAccuracy(ref, perf);
    expect(s.overall).toBe(100);
    expect(s.coverage).toBe(1);
    expect(s.mistakes).toEqual([]);
    expect(s.algorithm).toEqual({ id: 'zema.pitch-accuracy', version: '0.1.0' });
  });

  it('accepts an octave transposition when octave-invariant', () => {
    const perf = ref.map((r) => ({ time: r.time, frequencyHz: midiToHz(48), voiced: true }));
    expect(scorePitchAccuracy(ref, perf).overall).toBe(100);
    expect(scorePitchAccuracy(ref, perf, { octaveInvariant: false }).overall).toBe(0);
  });

  it('reports a sustained flat passage as a mistake', () => {
    const perf = ref.map((r, i) => ({ time: r.time, frequencyHz: midiToHz(i >= 50 ? 59.2 : 60), voiced: true }));
    const s = scorePitchAccuracy(ref, perf);
    expect(s.overall).toBe(50);
    expect(s.mistakes).toHaveLength(1);
    expect(s.mistakes[0]).toMatchObject({ kind: 'pitch-flat', magnitude: 80 });
  });

  it('reduces coverage for unvoiced performance frames', () => {
    const perf = ref.map((r, i) => ({ time: r.time, frequencyHz: i < 25 ? null : midiToHz(60), voiced: i >= 25 }));
    const s = scorePitchAccuracy(ref, perf);
    expect(s.coverage).toBe(0.75);
    expect(s.overall).toBe(75);
  });
});

describe('onset timing scoring (zema.onset-timing@0.1.0)', () => {
  it('matches onsets within tolerance and reports early/late/missed/extra', () => {
    const expected = [0, 0.5, 1, 1.5];
    const detected = [0.005, 0.54, 1.49, 2.2];
    const s = scoreOnsetTiming(expected, detected, 0.06);
    expect(s.dimensions).toMatchObject({ hits: 3, missed: 1, extra: 1 });
    const kinds = s.mistakes.map((m) => m.kind);
    expect(kinds).toEqual(expect.arrayContaining(['late', 'missed-note', 'extra-note']));
  });
});
