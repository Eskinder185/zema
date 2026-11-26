import { describe, expect, it } from 'vitest';
import {
  ALL_INSTRUMENT_EXERCISES,
  TRADITIONAL_COLLECTION,
  blankProfile,
  buildPattern,
  centsFromTarget,
  coachInstrument,
  competencyMet,
  matchEvents,
  maxStringUsed,
  nearestString,
  parsePatternSteps,
  qenetTemplate,
  scoreEvents,
  stringHz,
  tuningVerdict,
  validatePatternDef,
  validateTuningProfile,
} from '../src';
import type { DetectedEvent, ExpectedEvent } from '../src';

const exp = (times: number[], extra: Partial<ExpectedEvent> = {}): ExpectedEvent[] => times.map((time, i) => ({ id: `e${i}`, time, type: 'left', ...extra }));
const det = (times: number[], extra: Partial<DetectedEvent> = {}): DetectedEvent[] => times.map((time) => ({ time, strength: 1, source: 'virtual', ...extra }));

describe('pattern parsing', () => {
  it('parses heads, accents, rests and strings', () => {
    const p = parsePatternSteps('L . r ^3 S', 2);
    expect(p.map((s) => [s.type, s.accent, s.beat, s.string])).toEqual([
      ['left', true, 0, undefined],
      ['right', false, 1, undefined],
      ['string', true, 1.5, 3],
      ['strum', true, 2, undefined],
    ]);
  });
  it('rejects unknown tokens and bad strings', () => {
    expect(() => parsePatternSteps('l q', 1)).toThrow(RangeError);
    expect(() => parsePatternSteps('11', 1)).toThrow(RangeError);
  });
  it('builds timed events scaled by speed and repeats', () => {
    const def = ALL_INSTRUMENT_EXERCISES.kebero[0]!;
    const full = buildPattern(def, 1, 2);
    const slow = buildPattern(def, 0.5, 2);
    expect(full.events).toHaveLength(16);
    expect(slow.events[1]!.time).toBeCloseTo(full.events[1]!.time * 2);
    expect(full.duration).toBeCloseTo((8 * 60) / def.bpm * 2);
  });
});

describe('exercise catalogs', () => {
  it.each(['kebero', 'tsenatsil', 'begena', 'krar'] as const)('%s has ≥20 valid generic exercises across all levels', (inst) => {
    const list = ALL_INSTRUMENT_EXERCISES[inst];
    expect(list.length).toBeGreaterThanOrEqual(20);
    expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
    expect(new Set(list.map((e) => e.steps + e.grid + e.bpm + e.beatsPerBar)).size).toBe(list.length); // all distinct patterns
    for (const level of [1, 2, 3] as const) expect(list.filter((e) => e.level === level).length).toBeGreaterThanOrEqual(5);
    for (const e of list) {
      expect(e.provenance).toBe('generic-technique');
      expect(e.sources ?? []).toEqual([]);
      expect(buildPattern(e).events.length).toBeGreaterThanOrEqual(4);
      expect(validatePatternDef({ ...e }).id).toBe(e.id);
    }
  });
  it('keeps the reviewed traditional collection empty and forbids self-declared review', () => {
    expect(TRADITIONAL_COLLECTION).toHaveLength(0);
    const v = validatePatternDef({ id: 'my-pattern', instrument: 'kebero', level: 1, bpm: 60, grid: 1, beatsPerBar: 4, steps: 'l r l r', provenance: 'traditional-reviewed', review: 'reviewed' });
    expect(v.provenance).toBe('unverified-draft');
    expect(v.review).toBe('pending');
  });
  it('flags exercises needing more strings than the active layout', () => {
    expect(maxStringUsed(ALL_INSTRUMENT_EXERCISES.krar.find((e) => e.id === 'krar-six-string-run')!)).toBe(6);
  });
  it('rejects malformed imports', () => {
    expect(() => validatePatternDef({ id: 'X', instrument: 'kebero' })).toThrow();
    expect(() => validatePatternDef({ id: 'ok-id', instrument: 'piano', level: 1, bpm: 60, grid: 1, beatsPerBar: 4, steps: 'l' })).toThrow();
    expect(() => validatePatternDef({ id: 'ok-id', instrument: 'kebero', level: 1, bpm: 600, grid: 1, beatsPerBar: 4, steps: 'l' })).toThrow();
  });
});

describe('one-to-one event matching', () => {
  it('never lets one detection satisfy two expected events', () => {
    const r = matchEvents(exp([1.0, 1.05]), det([1.02]), 0.1);
    expect(r.pairs).toHaveLength(1);
    expect(r.missed).toHaveLength(1);
    expect(r.extra).toHaveLength(0);
  });
  it('never lets two expected events share a detection and reports extras', () => {
    const r = matchEvents(exp([1.0]), det([0.98, 1.03]), 0.1);
    expect(r.pairs).toHaveLength(1);
    expect(r.extra).toHaveLength(1);
  });
  it('rejects matches beyond tolerance', () => {
    const r = matchEvents(exp([1.0]), det([1.3]), 0.1);
    expect(r.pairs).toHaveLength(0);
    expect(r.missed).toEqual([0]);
    expect(r.extra).toEqual([0]);
  });
  it('widens tolerance for flexible events', () => {
    const e = exp([1.0], { flexible: true });
    expect(matchEvents(e, det([1.15]), 0.1).pairs).toHaveLength(1);
  });
});

describe('event scoring (zema.event-match@1.0.0)', () => {
  const beats = Array.from({ length: 16 }, (_, i) => i * 0.5);
  it('scores an accurate performance highly with no findings', () => {
    const s = scoreEvents(exp(beats), det(beats.map((t, i) => t + (i % 2 ? 0.01 : -0.01))), { profile: 'intermediate' });
    expect(s.status).toBe('scored');
    expect(s.overall!).toBeGreaterThan(85);
    expect(s.hits).toBe(16);
    expect(s.findings).toEqual([]);
    expect(s.medianAbsErrorMs!).toBeLessThan(15);
  });
  it('reports early playing as a measured finding, with a slow-down suggestion', () => {
    const s = scoreEvents(exp(beats), det(beats.map((t) => t - 0.07)), { profile: 'intermediate' });
    expect(s.findings[0]!.kind).toBe('early');
    expect(coachInstrument(s)[0]!.messageKey).toBe('early');
  });
  it('reports missed and extra events', () => {
    const missed = scoreEvents(exp(beats), det(beats.filter((_, i) => i % 3 !== 0)));
    expect(missed.missed).toBeGreaterThanOrEqual(5);
    expect(missed.findings.some((f) => f.kind === 'missed')).toBe(true);
    const extraTimes = [...beats, 0.25, 1.25, 2.25, 3.25, 4.25];
    const extra = scoreEvents(exp(beats), det(extraTimes));
    expect(extra.extra).toBe(5);
    expect(extra.findings.some((f) => f.kind === 'extra')).toBe(true);
  });
  it('detects speeding up as tempo drift', () => {
    const s = scoreEvents(exp(beats), det(beats.map((t) => t * 0.982)), { profile: 'beginner' });
    expect(s.tempoRatio!).toBeGreaterThan(1.01);
    expect(s.findings.some((f) => f.kind === 'speeding-up')).toBe(true);
  });
  it('silence and noise cannot score', () => {
    const none = scoreEvents(exp(beats), []);
    expect(none.status).toBe('insufficient-evidence');
    expect(none.overall).toBeNull();
    const noise = scoreEvents(exp(beats), det(Array.from({ length: 80 }, (_, i) => 0.05 + i * 0.1 + 0.037)), { profile: 'advanced' });
    expect(noise.status).toBe('insufficient-evidence');
  });
  it('checks accent consistency only from measured strengths', () => {
    const accents = exp(beats).map((e, i) => ({ ...e, accent: i % 4 === 0 }));
    const flat = scoreEvents(accents, det(beats, { strength: 1 }));
    expect(flat.accentConsistency).toBe(0);
    const loud = scoreEvents(accents, beats.map((t, i) => ({ time: t, strength: i % 4 === 0 ? 2 : 1, source: 'virtual' as const })));
    expect(loud.accentConsistency).toBe(1);
  });
  it('ignores low-confidence types and flags confident wrong types', () => {
    const e = exp(beats);
    const low = scoreEvents(e, det(beats, { type: 'right', typeConfidence: 0.3 }), { checkTypes: true });
    expect(low.typeAccuracy).toBeNull();
    const wrong = scoreEvents(e, det(beats, { type: 'right', typeConfidence: 0.95 }), { checkTypes: true });
    expect(wrong.typeAccuracy).toBe(0);
    expect(wrong.findings.some((f) => f.kind === 'wrong-type')).toBe(true);
  });
  it('scores pitched events against targets with confidence gating', () => {
    const e = exp([0, 1, 2, 3], { type: 'string' }).map((x, i) => ({ ...x, id: `s${i}` }));
    const targetHz = Object.fromEntries(e.map((x) => [x.id, 220]));
    const good = scoreEvents(e, det([0, 1, 2, 3], { pitchHz: 221, pitchConfidence: 0.95 }), { targetHz });
    expect(good.noteAccuracy).toBe(1);
    const flat = scoreEvents(e, det([0, 1, 2, 3], { pitchHz: 205, pitchConfidence: 0.95 }), { targetHz });
    expect(flat.noteAccuracy).toBe(0);
    expect(flat.findings.some((f) => f.kind === 'out-of-tune')).toBe(true);
    const unsure = scoreEvents(e, det([0, 1, 2, 3], { pitchHz: 205, pitchConfidence: 0.4 }), { targetHz });
    expect(unsure.noteAccuracy).toBeNull();
  });
  it('is deterministic and fingerprints its configuration', () => {
    const a = scoreEvents(exp(beats), det(beats), { context: { pattern: 'a' } });
    const b = scoreEvents(exp(beats), det(beats), { context: { pattern: 'a' } });
    const c = scoreEvents(exp(beats), det(beats), { context: { pattern: 'b' } });
    expect(a).toEqual(b);
    expect(a.configHash).not.toBe(c.configHash);
  });
});

describe('competency', () => {
  it('requires scored attempts under one configuration', () => {
    expect(competencyMet([{ configHash: 'a', overall: 80, createdAt: '1' }])).toBe(true);
    expect(competencyMet([{ configHash: 'a', overall: 50, createdAt: '1' }])).toBe(false);
    expect(competencyMet([{ configHash: 'a', overall: 80, createdAt: '1' }, { configHash: 'b', overall: 90, createdAt: '2' }], 70, 2)).toBe(false);
    expect(competencyMet([{ configHash: 'a', overall: null, createdAt: '1' }])).toBe(false);
  });
});

describe('tuning profiles', () => {
  it('computes string frequencies from cents above the tonic', () => {
    const p = blankProfile('krar', 5, 220);
    p.strings[2]!.cents = 700;
    expect(stringHz(p, 3)).toBeCloseTo(220 * 2 ** (700 / 1200));
    expect(stringHz(p, 9)).toBeNull();
  });
  it('folds octaves when measuring deviations and gates on confidence', () => {
    const p = blankProfile('begena', 10, 110);
    expect(centsFromTarget(p, 1, 220 * 2 ** (20 / 1200))).toBeCloseTo(20, 0);
    expect(tuningVerdict(8, 0.95, 15)).toBe('in-tune');
    expect(tuningVerdict(-40, 0.95, 15)).toBe('flat');
    expect(tuningVerdict(40, 0.95, 15)).toBe('sharp');
    expect(tuningVerdict(5, 0.5, 15)).toBe('unmeasurable');
    expect(tuningVerdict(null, 1, 15)).toBe('unmeasurable');
  });
  it('reports ambiguity when several strings share a pitch class', () => {
    const p = blankProfile('begena', 3, 110);
    p.strings[2]!.cents = 400;
    p.strings[1]!.cents = 1200; // string 2 = octave of string 1
    expect(nearestString(p, 110)!.ambiguous).toBe(true);
    p.strings[1]!.cents = 700;
    expect(nearestString(p, 110)!.ambiguous).toBe(false);
  });
  it('qenet templates are unreviewed approximations and carry no authority', () => {
    const t = qenetTemplate('tezeta-major', 'krar', 5);
    expect(t.reviewStatus).toBe('template-unreviewed');
    expect(t.strings.map((s) => s.cents)).toEqual([0, 200, 400, 700, 900]);
    expect(qenetTemplate('bati-minor', 'krar', 6).strings[5]!.cents).toBe(1200);
  });
  it('validates imports and never accepts self-declared expert review', () => {
    const base = { name: 'Mine', instrument: 'krar', tonicHz: 200, strings: [{ string: 1, cents: 0, toleranceCents: 12 }], reviewStatus: 'expert-reviewed' };
    expect(validateTuningProfile(base).reviewStatus).toBe('user-created');
    expect(() => validateTuningProfile({ ...base, tonicHz: 5 })).toThrow();
    expect(() => validateTuningProfile({ ...base, strings: [{ string: 1, cents: 0 }, { string: 1, cents: 5 }] })).toThrow();
    expect(() => validateTuningProfile({ ...base, instrument: 'drum' })).toThrow();
  });
});
