import { describe, expect, it } from 'vitest';
import {
  analyzeStrikes,
  classifyStrike,
  detectPlucks,
  estimateHarmonicPitch,
  groupShakeBursts,
  harmonicTone,
  mixSignals,
  placeEvents,
  renderDrumHit,
  renderPluck,
  renderShake,
  trainStrikeClassifier,
  whiteNoise,
} from '../src';

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
const SR = 44100;

describe('strike detection', () => {
  it('detects clean synthetic drum hits within 20 ms and does not double count', () => {
    const times = [0.5, 1.0, 1.25, 1.75, 2.5];
    const left = renderDrumHit('left', SR);
    const sig = placeEvents(left, times, SR, 3.5);
    const strikes = analyzeStrikes(sig, SR);
    expect(strikes).toHaveLength(times.length);
    strikes.forEach((s, i) => expect(Math.abs(s.time - times[i]!)).toBeLessThan(0.02));
  });
  it('ignores low-level noise and silence', () => {
    expect(analyzeStrikes(new Float32Array(SR * 2), SR)).toEqual([]);
    expect(analyzeStrikes(whiteNoise(SR * 2, 0.004, 5), SR).length).toBe(0);
  });
  it('finds hits in moderate noise', () => {
    const times = [0.4, 0.9, 1.4, 1.9];
    const sig = mixSignals(placeEvents(renderDrumHit('right', SR), times, SR, 2.6), whiteNoise(SR * 2.6, 0.01, 8));
    expect(analyzeStrikes(sig, SR)).toHaveLength(4);
  });
  it('respects the minimum inter-onset interval', () => {
    const hit = renderDrumHit('left', SR);
    const sig = placeEvents(hit, [0.5, 0.53], SR, 1.5);
    expect(analyzeStrikes(sig, SR, { minInterOnsetSeconds: 0.08 }).length).toBe(1);
  });
});

describe('calibration and classification', () => {
  const collect = (zone: 'left' | 'right') => {
    const times = [0.3, 0.8, 1.3, 1.8, 2.3, 2.8];
    return analyzeStrikes(placeEvents(renderDrumHit(zone, SR), times, SR, 3.4), SR).map((s) => ({ label: zone, features: s.features }));
  };
  it('separates two clearly different timbres and classifies new strikes', () => {
    const clf = trainStrikeClassifier([...collect('left'), ...collect('right')]);
    expect(clf.usable).toBe(true);
    expect(clf.separability).toBeGreaterThanOrEqual(3);
    const test = analyzeStrikes(placeEvents(renderDrumHit('right', SR), [0.5], SR, 1.5), SR)[0]!;
    const c = classifyStrike(clf, test.features)!;
    expect(c.label).toBe('right');
    expect(c.confidence).toBeGreaterThan(0.7);
  });
  it('falls back (not usable) when classes are the same sound — no invented labels', () => {
    const same = collect('left');
    const clf = trainStrikeClassifier([...same.map((s) => ({ ...s, label: 'a' })), ...collect('left').map((s) => ({ ...s, label: 'b' }))]);
    expect(clf.usable).toBe(false);
    expect(clf.reason).toBe('classes-not-separable');
    expect(classifyStrike(clf, same[0]!.features)).toBeNull();
  });
  it('requires enough samples and two classes', () => {
    expect(trainStrikeClassifier(collect('left')).reason).toBe('need-two-classes');
    expect(trainStrikeClassifier([...collect('left').slice(0, 2), ...collect('right').slice(0, 2)]).reason).toBe('too-few-samples');
  });
});

describe('shaker bursts', () => {
  it('merges internal rattles into single shake events', () => {
    const times = [0.5, 1.2, 1.9];
    const sig = placeEvents(renderShake(SR), times, SR, 2.6);
    const strikes = analyzeStrikes(sig, SR, { minInterOnsetSeconds: 0.015 });
    const bursts = groupShakeBursts(strikes);
    expect(bursts).toHaveLength(3);
    bursts.forEach((b, i) => expect(Math.abs(b.time - times[i]!)).toBeLessThan(0.04));
  });
  it('groups several internal transients into one shake and keeps separate shakes apart', () => {
    const f = { lowRatio: 0.1, midRatio: 0.3, highRatio: 0.6, centroidHz: 4000, peak: 0.3, rms: 0.1 };
    const strikes = [0.5, 0.52, 0.55, 0.58, 1.2, 1.23].map((time) => ({ time, strength: 0.1, features: f }));
    const bursts = groupShakeBursts(strikes);
    expect(bursts.map((b) => b.transients)).toEqual([4, 2]);
    expect(bursts.map((b) => b.time)).toEqual([0.5, 1.2]);
  });
  it('ignores dark low-frequency thumps', () => {
    const sig = placeEvents(renderDrumHit('left', SR), [0.5, 1.0], SR, 2);
    expect(groupShakeBursts(analyzeStrikes(sig, SR))).toHaveLength(0);
  });
});

describe('harmonic-aware plucked-string pitch', () => {
  it.each([82.41, 110, 146.83, 196, 261.63, 440])('estimates a synthetic pluck at %s Hz within 15 cents (synthesis itself is quantised to an integer delay line)', (f) => {
    const sig = renderPluck(f, SR, 1.0);
    const r = estimateHarmonicPitch(sig.subarray(Math.floor(0.06 * SR), Math.floor(0.46 * SR)), SR);
    expect(r.hz).not.toBeNull();
    expect(Math.abs(cents(r.hz!, f))).toBeLessThan(15);
    expect(r.confidence).toBeGreaterThan(0.75);
  });
  it('reports slightly detuned strings accurately enough to show flat/sharp', () => {
    const r = estimateHarmonicPitch(renderPluck(196 * 2 ** (-35 / 1200), SR, 0.8).subarray(3000, 20000), SR);
    expect(cents(r.hz!, 196)).toBeLessThan(-25);
    expect(cents(r.hz!, 196)).toBeGreaterThan(-45);
  });
  it('refuses a precise value on noise and on silence', () => {
    expect(estimateHarmonicPitch(whiteNoise(SR / 2, 0.2, 3), SR).hz).toBeNull();
    expect(estimateHarmonicPitch(new Float32Array(SR / 2), SR).hz).toBeNull();
  });
  it('is not fooled by a strong second harmonic with a buzzy, weak fundamental', () => {
    const f = 130.81;
    const h2 = harmonicTone(f * 2, SR, SR / 2, 4, 0.3);
    const h1 = harmonicTone(f, SR, SR / 2, 1, 0.05);
    const mixed = Float32Array.from(h2, (v, i) => v + h1[i]!);
    const r = estimateHarmonicPitch(mixed, SR);
    // Either the true fundamental or an explicit ambiguity flag — never a confident wrong octave.
    if (r.hz && !r.octaveAmbiguous) expect(Math.abs(cents(r.hz, f))).toBeLessThan(30);
    else expect(r.octaveAmbiguous || r.hz === null).toBe(true);
  });
  it('detects plucks and pitches them', () => {
    const hz = [196, 220, 246.94];
    const times = [0.4, 1.4, 2.4];
    let sig: Float32Array = new Float32Array(Math.floor(3.5 * SR));
    hz.forEach((f, i) => {
      sig = mixSignals(sig, placeEvents(renderPluck(f, SR, 1.0), [times[i]!], SR, 3.5));
    });
    const plucks = detectPlucks(sig, SR);
    expect(plucks).toHaveLength(3);
    plucks.forEach((p, i) => {
      expect(Math.abs(p.time - times[i]!)).toBeLessThan(0.03);
      expect(p.pitch.hz).not.toBeNull();
      expect(Math.abs(cents(p.pitch.hz!, hz[i]!))).toBeLessThan(15);
    });
  });
});
