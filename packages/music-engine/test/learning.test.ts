import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS, CURRICULUM, achievements, beforeAfter, buildSessionPlan, coachForKey, coachOverview, compatibleSeries, compatibleTrend, competencyById, consistency,
  courseCompletion, curriculumManifest, curriculumProgress, currentLevel, dueReviews, goalProgress, personalBests, practiceCalendar, recommendCompetencies,
  recurringDifficulties, replacementCandidates, reviewSchedule, totals, validateCurriculum, weeklySummary,
} from '../src/index';
import type { AttemptRecord } from '../src/index';

const day = (n: number, h = 10) => new Date(Date.UTC(2026, 10, 1 + n, h)).toISOString();
let seq = 0;
const att = (key: string, overall: number | null, over: Partial<AttemptRecord> = {}): AttemptRecord => ({
  key,
  configHash: 'cfg1',
  overall,
  status: overall === null ? 'insufficient-evidence' : 'scored',
  createdAt: day(seq++),
  findingKinds: [],
  ...over,
});

describe('curriculum', () => {
  it('is structurally valid for all five academies', () => {
    expect(validateCurriculum()).toEqual([]);
    for (const a of ['mezmur', 'kebero', 'tsenatsil', 'begena', 'krar'] as const) expect(CURRICULUM.filter((c) => c.academy === a).length).toBeGreaterThanOrEqual(7);
  });
  it('detects cycles, unknown prerequisites and unknown exercises', () => {
    const bad = [
      { ...CURRICULUM[0]!, id: 'a', prerequisites: ['b'] },
      { ...CURRICULUM[0]!, id: 'b', prerequisites: ['a'] },
      { ...CURRICULUM[0]!, id: 'c', prerequisites: ['zzz'], exerciseKeys: ['exercise:nope'] },
    ];
    const errors = validateCurriculum(bad).join('|');
    expect(errors).toContain('cycle');
    expect(errors).toContain('unknown prerequisite zzz');
    expect(errors).toContain('unknown exercise exercise:nope');
  });
  it('manifest is stable and changes when a lesson version changes', () => {
    const m1 = curriculumManifest();
    expect(curriculumManifest().hash).toBe(m1.hash);
    const edited = CURRICULUM.map((c, i) => (i === 0 ? { ...c, version: 2 } : c));
    expect(curriculumManifest(edited).hash).not.toBe(m1.hash);
  });
});

describe('mastery and recommendations', () => {
  it('starts empty and never invents progress', () => {
    const p = curriculumProgress([], []);
    expect([...p.values()].every((x) => x.state === 'not-started' && !x.complete)).toBe(true);
    expect(currentLevel('kebero', p)).toBe('foundations');
  });
  it('demonstrates a competency only with enough scored attempts under one configuration', () => {
    const c = competencyById('keb.pulse')!;
    const keys = c.exerciseKeys;
    // two exercises needed (3 listed). Scores split across configs do not count twice for one exercise but different exercises can.
    const a = [att(keys[0]!, 80), att(keys[1]!, 75)];
    expect(curriculumProgress(a, []).get('keb.pulse')!.state).toBe('demonstrated');
    expect(curriculumProgress([att(keys[0]!, 80)], []).get('keb.pulse')!.state).toBe('practising');
    expect(curriculumProgress([att(keys[0]!, 69), att(keys[1]!, 40)], []).get('keb.pulse')!.complete).toBe(false);
  });
  it('insufficient-evidence attempts are practice only', () => {
    const k = competencyById('keb.pulse')!.exerciseKeys[0]!;
    const p = curriculumProgress([att(k, null), att(k, null)], []).get('keb.pulse')!;
    expect(p.state).toBe('practising');
    expect(p.evidence.scoredAttempts).toBe(0);
    expect(p.evidence.best).toBeNull();
  });
  it('manual and instructor confirmation complete work without microphone assessment', () => {
    const keys = competencyById('keb.pulse')!.exerciseKeys;
    const manual = curriculumProgress([], [{ key: keys[0]!, at: day(0), by: 'self' }, { key: keys[1]!, at: day(0), by: 'self' }]).get('keb.pulse')!;
    expect(manual.state).toBe('confirmed-manually');
    const whole = curriculumProgress([], [{ key: 'comp:keb.pulse', at: day(0), by: 'instructor' }]).get('keb.pulse')!;
    expect(whole.state).toBe('confirmed-by-instructor');
    expect(whole.complete).toBe(true);
  });
  it('criterion-style tuning evidence completes the tuning competency', () => {
    const p = curriculumProgress([att('tune:begena', null, { passed: true, status: 'scored' })], []);
    expect(p.get('beg.tune')!.complete).toBe(true);
  });
  it('recommendations resume work, then follow prerequisites, and never lock', () => {
    const p0 = curriculumProgress([], []);
    const r0 = recommendCompetencies('kebero', p0, 5);
    expect(r0.every((r) => r.locked === false)).toBe(true);
    expect(r0[0]!.competencyId).toBe('keb.pulse');
    expect(r0.map((r) => r.competencyId)).not.toContain('keb.meter');
    const p1 = curriculumProgress([att(competencyById('keb.alternate')!.exerciseKeys[0]!, 50)], []);
    expect(recommendCompetencies('kebero', p1, 5)[0]).toMatchObject({ competencyId: 'keb.alternate', reason: 'resume' });
    // An advanced competency can be practised any time: progress for it is computed regardless of prerequisites.
    const adv = competencyById('keb.displaced-accent')!;
    const p2 = curriculumProgress([att(adv.exerciseKeys[0]!, 90), att(adv.exerciseKeys[1]!, 90)], []);
    expect(p2.get('keb.displaced-accent')!.complete).toBe(true);
    expect(p2.get('keb.displaced-accent')!.prerequisitesMet).toBe(false);
  });
  it('course completion needs every competency of a level', () => {
    const all = CURRICULUM.filter((c) => c.academy === 'kebero' && c.level === 'foundations');
    const marks = all.map((c) => ({ key: `comp:${c.id}`, at: day(0), by: 'self' as const }));
    const p = curriculumProgress([], marks);
    expect(courseCompletion('kebero', 'foundations', p).done).toBe(true);
    expect(courseCompletion('kebero', 'beginner', p).done).toBe(false);
    expect(currentLevel('kebero', p)).toBe('beginner');
  });
});

describe('spaced repetition', () => {
  it('schedules only measured difficulties and advances through the boxes', () => {
    seq = 0;
    const k = 'exercise:thirds';
    const list = [att(k, 40), att(k, 80)]; // fail then pass => box 1, gap 2 days
    const [item] = reviewSchedule(list, new Date(day(10)));
    expect(item).toMatchObject({ key: k, box: 1 });
    expect(new Date(item!.dueAt).getTime() - new Date(list[1]!.createdAt).getTime()).toBe(2 * 86_400_000);
    expect(reviewSchedule([att('exercise:hum-tonic', 90)], new Date(day(10)))).toEqual([]);
  });
  it('a later miss resets the box; insufficient evidence changes nothing; mastery retires the item', () => {
    seq = 0;
    const k = 'exercise:thirds';
    expect(reviewSchedule([att(k, 40), att(k, 80), att(k, 50)])[0]!.box).toBe(0);
    expect(reviewSchedule([att(k, 40), att(k, null), att(k, null)])[0]!.box).toBe(0);
    seq = 0;
    const many = [att(k, 40), ...Array.from({ length: 6 }, () => att(k, 85))];
    expect(reviewSchedule(many)).toEqual([]);
  });
  it('tracks difficult phrases separately', () => {
    seq = 0;
    const k = 'song:abc';
    const list = [att(k, 55, { findings: [{ kind: 'start-low', phraseIndex: 2, magnitude: 60 }], findingKinds: ['start-low'] })];
    const items = reviewSchedule(list, new Date(day(5)));
    expect(items.map((i) => i.id)).toContain('phrase:song:abc#2');
    expect(dueReviews(list, new Date(day(0, 11))).length).toBe(0);
    expect(dueReviews(list, new Date(day(5))).length).toBeGreaterThan(0);
  });
});

describe('planner', () => {
  const base = { date: '2026-11-10', attempts: [] as AttemptRecord[], marks: [], songs: [] as { id: string }[] };
  it('is deterministic and fits the requested minutes for every duration', () => {
    for (const minutes of [5, 10, 15, 20, 30] as const) {
      const a = buildSessionPlan({ ...base, minutes, academies: ['mezmur'] });
      const b = buildSessionPlan({ ...base, minutes, academies: ['mezmur'] });
      expect(a).toEqual(b);
      expect(a.totalMinutes).toBeLessThanOrEqual(minutes);
      expect(a.items.length).toBeGreaterThan(0);
      expect(a.items.at(-1)!.slot).toBe('review');
    }
  });
  it('never invents repertoire or difficulties', () => {
    const plan = buildSessionPlan({ ...base, minutes: 30, academies: ['mezmur'] });
    expect(plan.items.some((i) => i.slot === 'repertoire' || i.slot === 'difficult')).toBe(false);
    expect(plan.omitted.map((o) => o.slot)).toEqual(expect.arrayContaining(['repertoire', 'difficult']));
  });
  it('uses measured difficulties (spaced) and the learner’s own songs', () => {
    seq = 0;
    const attempts = [att('exercise:thirds', 40)];
    const plan = buildSessionPlan({ ...base, attempts, songs: [{ id: 's1' }], minutes: 30, academies: ['mezmur'], now: new Date(day(20)) });
    const d = plan.items.find((i) => i.slot === 'difficult')!;
    expect(d.key).toBe('exercise:thirds');
    expect(d.spaced).toBe(true);
    expect(plan.items.find((i) => i.slot === 'repertoire')!.key).toBe('song:s1');
  });
  it('substitutes tuning and pulse preparation for instruments', () => {
    expect(buildSessionPlan({ ...base, minutes: 10, academies: ['krar'] }).items[0]).toMatchObject({ key: 'tune:krar', slot: 'warmup' });
    expect(buildSessionPlan({ ...base, minutes: 10, academies: ['kebero'] }).items[0]!.key).toBe('inst:kebero-left-pulse');
    expect(buildSessionPlan({ ...base, minutes: 10, academies: ['kebero'] }).items.every((i) => i.academy === 'kebero' || i.slot === 'review')).toBe(true);
  });
  it('supports skipping and replacing without breaking the rest', () => {
    const plan = buildSessionPlan({ ...base, minutes: 15, academies: ['mezmur'] });
    const target = plan.items[1]!;
    const skipped = buildSessionPlan({ ...base, minutes: 15, academies: ['mezmur'], skipped: [target.id] });
    expect(skipped.items.length).toBe(plan.items.length - 1);
    const cands = replacementCandidates(target, base);
    expect(cands.length).toBeGreaterThan(0);
    const replaced = buildSessionPlan({ ...base, minutes: 15, academies: ['mezmur'], replacements: { [target.id]: cands[0]! } });
    expect(replaced.items.find((i) => i.id === target.id)).toMatchObject({ key: cands[0], replaced: true });
  });
  it('technique follows recommendations (not-yet-demonstrated exercise)', () => {
    const plan = buildSessionPlan({ ...base, minutes: 10, academies: ['kebero'] });
    expect(plan.items.find((i) => i.slot === 'technique')!.key).toBe('inst:kebero-left-pulse');
  });
});

describe('coaching rule engine', () => {
  it('needs the finding to recur: a single take produces no lecture', () => {
    seq = 0;
    expect(coachForKey([att('exercise:thirds', 60, { findingKinds: ['start-low'] })], 'exercise:thirds')).toEqual([]);
  });
  it('explains a consistent starting-pitch error with traceable inputs and a trend', () => {
    seq = 0;
    const k = 'song:s1';
    const list = [50, 55, 60].map((o) => att(k, o, { findingKinds: ['start-low'], findings: [{ kind: 'start-low', phraseIndex: 1, magnitude: 70 }] }));
    const [advice] = coachForKey(list, k);
    expect(advice).toMatchObject({ ruleId: 'voc-start-low', where: { phrase: 1 }, action: { type: 'exercise', key: 'exercise:start-note-find' } });
    expect(advice!.inputs.find((i) => i.name === 'attemptsWith:start-low')!.value).toBe(3);
    expect(advice!.trend.state).toBe('improved');
    expect(advice!.confidence).toBeGreaterThan(0.5);
  });
  it('covers each instrument example from the brief', () => {
    seq = 0;
    const kb = ['inst:kebero-eighths-alternate'].flatMap((k) => [1, 2].map(() => att(k, 60, { findingKinds: ['early'] })));
    expect(coachForKey(kb, 'inst:kebero-eighths-alternate')[0]).toMatchObject({ ruleId: 'inst-early', action: { type: 'slower-practice', speed: 0.75 } });
    const ts = [1, 2].map(() => att('inst:tsenatsil-offbeat', 60, { findingKinds: ['missed'] }));
    expect(coachForKey(ts, 'inst:tsenatsil-offbeat')[0]!.ruleId).toBe('inst-missed-shake');
    const kr = [1, 2].map(() => att('inst:krar-string-1', 60, { findingKinds: ['out-of-tune'] }));
    expect(coachForKey(kr, 'inst:krar-string-1')[0]).toMatchObject({ ruleId: 'inst-out-of-tune', action: { type: 'tune-check', academy: 'krar' } });
    const beg = [1, 2, 3].map(() => att('tune:begena', 100, { dimensions: { tuneAbsCents: 30 } }));
    expect(coachForKey(beg, 'tune:begena')[0]!.ruleId).toBe('inst-detuned-string');
  });
  it('repeated insufficient evidence is a setup issue, not a performance judgement', () => {
    seq = 0;
    const list = [att('exercise:thirds', null), att('exercise:thirds', null)];
    expect(coachForKey(list, 'exercise:thirds')[0]).toMatchObject({ ruleId: 'setup-insufficient', action: { type: 'check-setup' } });
  });
  it('trend compares only compatible configurations', () => {
    seq = 0;
    const list = [att('x', 40, { configHash: 'old' }), att('x', 90, { configHash: 'new' })];
    expect(compatibleTrend(list).state).toBe('unknown');
    seq = 0;
    expect(compatibleTrend([att('x', 40), att('x', 80)])).toMatchObject({ state: 'improved', delta: 40 });
  });
  it('overview ranks across keys and recurring difficulties come from data only', () => {
    seq = 0;
    const list = [1, 2].flatMap(() => [att('inst:krar-string-1', 60, { findingKinds: ['out-of-tune'] }), att('exercise:thirds', 60, { findingKinds: ['early'] })]);
    const ov = coachOverview(list, 5);
    expect(ov[0]!.ruleId).toBe('inst-out-of-tune');
    expect(recurringDifficulties(list).length).toBe(2);
    expect(recurringDifficulties([])).toEqual([]);
  });
});

describe('progress analytics', () => {
  it('counts only recorded durations and never invents sessions', () => {
    seq = 0;
    const list = [att('exercise:thirds', 70, { durationSec: 120 }), att('exercise:thirds', 80)];
    const t = totals(list, 0);
    expect(t).toMatchObject({ attempts: 2, seconds: 120, attemptsWithoutDuration: 1 });
    expect(totals([], 0)).toMatchObject({ attempts: 0, seconds: 0, daysPracticed: 0 });
    expect(practiceCalendar([], 0).size).toBe(0);
  });
  it('series never mix evaluation configurations', () => {
    seq = 0;
    const list = [att('exercise:thirds', 50), att('exercise:thirds', 60), att('exercise:thirds', 99, { configHash: 'cfg2' })];
    const s = compatibleSeries(list, 'overall');
    expect(s.length).toBe(2);
    expect(s[0]!.points.map((p) => p.value)).toEqual([50, 60]);
  });
  it('personal bests and before/after need compatible attempts', () => {
    seq = 0;
    const list = [att('k', 50), att('k', 70), att('k', 95, { configHash: 'cfg2' })];
    expect(personalBests(list).find((b) => b.configHash === 'cfg1')!.best).toBe(70);
    expect(beforeAfter(list, 'k')).toMatchObject({ delta: 20, attempts: 2 });
    expect(beforeAfter([att('z', 50)], 'z')).toBeNull();
  });
  it('consistency is a count, not a streak, and a skipped day costs nothing', () => {
    seq = 0;
    const list = [att('k', 50, { createdAt: day(0) }), att('k', 50, { createdAt: day(3) }), att('k', 50, { createdAt: day(4) })];
    expect(consistency(list, new Date(day(5)), 28, 0)).toEqual({ daysPracticed: 3, windowDays: 28 });
  });
  it('weekly summary reports real facts only', () => {
    seq = 0;
    const list = [att('k', 50, { createdAt: day(0), durationSec: 60 }), att('k', 80, { createdAt: day(2), durationSec: 90 }), att('k', 10, { createdAt: day(20) })];
    const w = weeklySummary(list, [], '2026-11-01', 0);
    expect(w).toMatchObject({ daysPracticed: 2, attempts: 2, seconds: 150 });
    expect(w.bestImprovements[0]).toMatchObject({ key: 'k' });
  });
  it('achievements start unearned and earn from real data with real timestamps', () => {
    expect(achievements([], []).every((a) => a.earnedAt === null && a.have === 0)).toBe(true);
    seq = 0;
    const list = [att('exercise:thirds', 80)];
    const a = achievements(list, []).find((x) => x.id === 'first-scored')!;
    expect(a.earnedAt).toBe(list[0]!.createdAt);
    expect(achievements(list, []).find((x) => x.id === 'five-days')!.earnedAt).toBeNull();
    expect(ACHIEVEMENTS.length).toBe(achievements([], []).length);
  });
  it('goals measure the current week from recorded attempts', () => {
    seq = 0;
    const now = new Date(Date.UTC(2026, 10, 4, 12)); // Wednesday
    const list = [att('k', 60, { createdAt: new Date(Date.UTC(2026, 10, 2, 9)).toISOString(), durationSec: 600 }), att('k', 60, { createdAt: new Date(Date.UTC(2026, 10, 3, 9)).toISOString(), durationSec: 600 })];
    const [d, m] = goalProgress([{ id: 'g1', kind: 'days-per-week', target: 2 }, { id: 'g2', kind: 'minutes-per-week', target: 30 }], list, [], now, 0);
    expect(d).toMatchObject({ have: 2, met: true });
    expect(m).toMatchObject({ have: 20, met: false });
  });
});
