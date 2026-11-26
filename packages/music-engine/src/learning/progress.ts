import { CURRICULUM } from './curriculum';
import { courseCompletion, curriculumProgress } from './mastery';
import type { AcademyKey, AttemptRecord, ManualMark } from './types';
import { ACADEMY_KEYS, attemptAcademy, CURRICULUM_LEVELS } from './types';

/** Local calendar date (YYYY-MM-DD) of an ISO timestamp, in the supplied time zone offset (minutes, default local). */
export function dayOf(iso: string, tzOffsetMinutes: number = -new Date(iso).getTimezoneOffset()): string {
  return new Date(new Date(iso).getTime() + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

export interface DaySummary {
  date: string;
  attempts: number;
  /** Sum of RECORDED durations only; attempts without a duration add nothing (never estimated). */
  seconds: number;
}

export function practiceCalendar(attempts: AttemptRecord[], tz?: number): Map<string, DaySummary> {
  const m = new Map<string, DaySummary>();
  for (const a of attempts) {
    const d = dayOf(a.createdAt, tz);
    const s = m.get(d) ?? { date: d, attempts: 0, seconds: 0 };
    s.attempts += 1;
    s.seconds += a.durationSec ?? 0;
    m.set(d, s);
  }
  return m;
}

export interface Totals {
  attempts: number;
  scored: number;
  insufficient: number;
  daysPracticed: number;
  seconds: number;
  attemptsWithoutDuration: number;
}

export function totals(attempts: AttemptRecord[], tz?: number): Totals {
  return {
    attempts: attempts.length,
    scored: attempts.filter((a) => a.status === 'scored').length,
    insufficient: attempts.filter((a) => a.status === 'insufficient-evidence').length,
    daysPracticed: practiceCalendar(attempts, tz).size,
    seconds: attempts.reduce((n, a) => n + (a.durationSec ?? 0), 0),
    attemptsWithoutDuration: attempts.filter((a) => a.durationSec === undefined).length,
  };
}

export function perAcademy(attempts: AttemptRecord[], marks: ManualMark[]) {
  const progress = curriculumProgress(attempts, marks);
  return ACADEMY_KEYS.map((academy) => {
    const mine = attempts.filter((a) => attemptAcademy(a) === academy);
    const comps = CURRICULUM.filter((c) => c.academy === academy);
    const done = comps.filter((c) => progress.get(c.id)?.complete).length;
    return {
      academy,
      attempts: mine.length,
      seconds: mine.reduce((n, a) => n + (a.durationSec ?? 0), 0),
      competenciesComplete: done,
      competenciesTotal: comps.length,
      courses: CURRICULUM_LEVELS.map((l) => courseCompletion(academy, l, progress)).filter((c) => c.total > 0),
    };
  });
}

export interface SeriesPoint {
  at: string;
  value: number;
}
export interface CompatibleSeries {
  configHash: string;
  scoreVersion: string | null;
  referenceVersion: string | null;
  points: SeriesPoint[];
}

/**
 * A dimension over time, grouped by evaluation configuration. Points from different configurations are
 * NEVER placed in the same series, so a rubric/reference change cannot masquerade as improvement.
 */
export function compatibleSeries(attempts: AttemptRecord[], dimension: string, filter?: (a: AttemptRecord) => boolean): CompatibleSeries[] {
  const groups = new Map<string, CompatibleSeries>();
  for (const a of [...attempts].sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1))) {
    if (filter && !filter(a)) continue;
    const v = dimension === 'overall' ? a.overall : a.dimensions?.[dimension];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const g = groups.get(a.configHash) ?? { configHash: a.configHash, scoreVersion: a.scoreVersion ?? null, referenceVersion: a.referenceVersion ?? null, points: [] };
    g.points.push({ at: a.createdAt, value: v });
    groups.set(a.configHash, g);
  }
  return [...groups.values()].sort((x, y) => y.points.length - x.points.length);
}

export interface PersonalBest {
  key: string;
  configHash: string;
  best: number;
  at: string;
  attempts: number;
}

export function personalBests(attempts: AttemptRecord[]): PersonalBest[] {
  const m = new Map<string, PersonalBest>();
  for (const a of attempts) {
    if (a.overall === null) continue;
    const id = `${a.key}|${a.configHash}`;
    const cur = m.get(id);
    if (!cur) m.set(id, { key: a.key, configHash: a.configHash, best: a.overall, at: a.createdAt, attempts: 1 });
    else {
      cur.attempts += 1;
      if (a.overall > cur.best) {
        cur.best = a.overall;
        cur.at = a.createdAt;
      }
    }
  }
  return [...m.values()].sort((x, y) => y.best - x.best);
}

export interface BeforeAfter {
  key: string;
  configHash: string;
  first: { overall: number; at: string };
  latest: { overall: number; at: string };
  delta: number;
  attempts: number;
}

/** First vs latest scored attempt under the most-used configuration of a key; null without two compatible attempts. */
export function beforeAfter(attempts: AttemptRecord[], key: string): BeforeAfter | null {
  const mine = attempts.filter((a) => a.key === key && a.overall !== null);
  const counts = new Map<string, number>();
  for (const a of mine) counts.set(a.configHash, (counts.get(a.configHash) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] < 2) return null;
  const list = mine.filter((a) => a.configHash === best[0]).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const first = list[0]!;
  const latest = list.at(-1)!;
  return { key, configHash: best[0], first: { overall: first.overall!, at: first.createdAt }, latest: { overall: latest.overall!, at: latest.createdAt }, delta: Math.round((latest.overall! - first.overall!) * 10) / 10, attempts: list.length };
}

/** Days practised in the last `windowDays`. Deliberately not a streak: a skipped day costs nothing. */
export function consistency(attempts: AttemptRecord[], now: Date = new Date(), windowDays = 28, tz?: number) {
  const cutoff = now.getTime() - windowDays * 86_400_000;
  const days = new Set(attempts.filter((a) => new Date(a.createdAt).getTime() >= cutoff).map((a) => dayOf(a.createdAt, tz)));
  return { daysPracticed: days.size, windowDays };
}

export interface WeeklySummary {
  weekStart: string;
  daysPracticed: number;
  attempts: number;
  seconds: number;
  scored: number;
  competenciesNew: string[];
  bestImprovements: Array<{ key: string; delta: number }>;
}

/** Summary of the 7 days starting at `weekStart` (YYYY-MM-DD). Only recorded facts. */
export function weeklySummary(attempts: AttemptRecord[], marks: ManualMark[], weekStart: string, tz?: number): WeeklySummary {
  const start = new Date(`${weekStart}T00:00:00Z`).getTime();
  const end = start + 7 * 86_400_000;
  const inWeek = (a: AttemptRecord) => {
    const t = new Date(`${dayOf(a.createdAt, tz)}T00:00:00Z`).getTime();
    return t >= start && t < end;
  };
  const week = attempts.filter(inWeek);
  const before = curriculumProgress(attempts.filter((a) => !inWeek(a) && new Date(`${dayOf(a.createdAt, tz)}T00:00:00Z`).getTime() < start), marks.filter((m) => !m.at || new Date(m.at).getTime() < start));
  const after = curriculumProgress(attempts.filter((a) => new Date(`${dayOf(a.createdAt, tz)}T00:00:00Z`).getTime() < end), marks.filter((m) => !m.at || new Date(m.at).getTime() < end));
  const competenciesNew = [...after.values()].filter((p) => p.complete && !before.get(p.id)?.complete).map((p) => p.id);
  const improvements: Array<{ key: string; delta: number }> = [];
  for (const key of new Set(week.map((a) => a.key))) {
    const ba = beforeAfter(attempts.filter((a) => new Date(a.createdAt).getTime() < end), key);
    if (ba && ba.delta > 0 && new Date(ba.latest.at).getTime() >= start) improvements.push({ key, delta: ba.delta });
  }
  const t = totals(week, tz);
  return { weekStart, daysPracticed: t.daysPracticed, attempts: t.attempts, seconds: t.seconds, scored: t.scored, competenciesNew, bestImprovements: improvements.sort((a, b) => b.delta - a.delta).slice(0, 3) };
}

export interface AchievementDef {
  id: string;
  /** Required count; progress is real, never fabricated. */
  need: number;
}
export interface AchievementState {
  id: string;
  have: number;
  need: number;
  earnedAt: string | null;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-scored', need: 1 },
  { id: 'five-days', need: 5 },
  { id: 'first-competency', need: 1 },
  { id: 'five-competencies', need: 5 },
  { id: 'all-academies-tried', need: 5 },
  { id: 'measured-improvement', need: 1 },
  { id: 'first-tuned-string', need: 1 },
  { id: 'course-complete', need: 1 },
  { id: 'twenty-sessions', need: 20 },
];

/** Achievements derived from recorded facts; `earnedAt` is the timestamp of the attempt that completed it. */
export function achievements(attempts: AttemptRecord[], marks: ManualMark[], tz?: number): AchievementState[] {
  const asc = [...attempts].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const at = (n: number, pred: (a: AttemptRecord, i: number) => boolean): string | null => {
    let c = 0;
    for (const [i, a] of asc.entries()) if (pred(a, i) && ++c >= n) return a.createdAt;
    return null;
  };
  const progressNow = curriculumProgress(attempts, marks);
  const doneComps = [...progressNow.values()].filter((p) => p.complete);
  const dayFirst = new Map<string, string>();
  for (const a of asc) if (!dayFirst.has(dayOf(a.createdAt, tz))) dayFirst.set(dayOf(a.createdAt, tz), a.createdAt);
  const academiesSeen = new Map<AcademyKey, string>();
  for (const a of asc) {
    const k = attemptAcademy(a);
    if (k && !academiesSeen.has(k)) academiesSeen.set(k, a.createdAt);
  }
  const nth = (list: string[], n: number) => (list.length >= n ? [...list].sort()[n - 1]! : null);
  // Earliest date a competency count was reached, by replaying attempts chronologically.
  const compDates = (n: number): string | null => {
    if (doneComps.length < n) return null;
    for (const a of asc) {
      const p = curriculumProgress(asc.filter((x) => x.createdAt <= a.createdAt), marks);
      if ([...p.values()].filter((x) => x.complete).length >= n) return a.createdAt;
    }
    return marks.at(-1)?.at || null;
  };
  const improved = [...new Set(attempts.map((a) => a.key))].map((k) => beforeAfter(attempts, k)).find((b) => b && b.delta >= 10);
  const courses = ACADEMY_KEYS.flatMap((ac) => CURRICULUM_LEVELS.map((l) => courseCompletion(ac, l, progressNow))).filter((c) => c.done).length;
  const have = (id: string): number =>
    ({
      'first-scored': attempts.filter((a) => a.status === 'scored').length,
      'five-days': dayFirst.size,
      'first-competency': doneComps.length,
      'five-competencies': doneComps.length,
      'all-academies-tried': academiesSeen.size,
      'measured-improvement': improved ? 1 : 0,
      'first-tuned-string': attempts.filter((a) => a.key.startsWith('tune:') && a.passed === true).length,
      'course-complete': courses,
      'twenty-sessions': attempts.length,
    })[id] ?? 0;
  const earned: Record<string, string | null> = {
    'first-scored': at(1, (a) => a.status === 'scored'),
    'five-days': nth([...dayFirst.values()], 5),
    'first-competency': compDates(1),
    'five-competencies': compDates(5),
    'all-academies-tried': nth([...academiesSeen.values()], 5),
    'measured-improvement': improved ? improved.latest.at : null,
    'first-tuned-string': at(1, (a) => a.key.startsWith('tune:') && a.passed === true),
    'course-complete': courses ? (asc.at(-1)?.createdAt ?? null) : null,
    'twenty-sessions': at(20, () => true),
  };
  return ACHIEVEMENTS.map((d) => ({ id: d.id, need: d.need, have: Math.min(have(d.id), d.need), earnedAt: have(d.id) >= d.need ? (earned[d.id] ?? '') || null : null }));
}

export interface LearningGoal {
  id: string;
  kind: 'days-per-week' | 'minutes-per-week' | 'competencies';
  target: number;
  academy?: AcademyKey;
}
export interface GoalProgress {
  goal: LearningGoal;
  have: number;
  met: boolean;
}

/** Progress towards learner-set goals for the CURRENT calendar week (Mon–Sun, UTC dates of local days). */
export function goalProgress(goals: LearningGoal[], attempts: AttemptRecord[], marks: ManualMark[], now: Date = new Date(), tz?: number): GoalProgress[] {
  const today = dayOf(now.toISOString(), tz);
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weekStart = new Date(new Date(`${today}T00:00:00Z`).getTime() - dow * 86_400_000).toISOString().slice(0, 10);
  const week = weeklySummary(attempts, marks, weekStart, tz);
  const progress = curriculumProgress(attempts, marks);
  return goals.map((goal) => {
    let have = 0;
    if (goal.kind === 'days-per-week') have = week.daysPracticed;
    else if (goal.kind === 'minutes-per-week') have = Math.floor(week.seconds / 60);
    else have = CURRICULUM.filter((c) => (!goal.academy || c.academy === goal.academy) && progress.get(c.id)?.complete).length;
    return { goal, have, met: have >= goal.target };
  });
}
