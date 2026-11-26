import type { AcademyKey, AttemptRecord } from './types';
import { attemptAcademy } from './types';

/**
 * Deterministic coaching rule engine. Each rule reads measured attempts only, cites its inputs, and
 * produces an explanation (what / where / why / how) plus a trend across COMPATIBLE attempts. No rule
 * comments on anything ZEMA cannot measure (posture, breathing, hand technique, tone quality).
 */
export const COACH_ENGINE_VERSION = 'zema.coach-engine@1.0.0';

export type TrendState = 'improved' | 'unchanged' | 'worse' | 'unknown';
export interface CoachInput {
  name: string;
  value: number | string | null;
}
export type CoachAction =
  | { type: 'exercise'; key: string }
  | { type: 'tune-check'; academy: AcademyKey }
  | { type: 'slower-practice'; key: string; speed: number }
  | { type: 'listen-first'; key: string }
  | { type: 'check-setup' };

export interface CoachAdvice {
  ruleId: string;
  /** i18n keys under `coachx.<ruleId>.*` */
  what: string;
  why: string;
  how: string;
  params: Record<string, string | number>;
  where: { phrase: number | null };
  action: CoachAction;
  priority: number;
  confidence: number;
  trend: { state: TrendState; delta: number | null; compared: number };
  inputs: CoachInput[];
  /** The attempt key the advice is about. */
  key: string;
}

const WINDOW = 5;
const newestFirst = (a: AttemptRecord, b: AttemptRecord) => (a.createdAt < b.createdAt ? 1 : -1);

/** Trend between the newest scored attempt and earlier attempts that share its scoring configuration. */
export function compatibleTrend(attempts: AttemptRecord[]): CoachAdvice['trend'] {
  const scored = attempts.filter((a) => a.overall !== null).sort(newestFirst);
  const latest = scored[0];
  if (!latest) return { state: 'unknown', delta: null, compared: 0 };
  const earlier = scored.slice(1).filter((a) => a.configHash === latest.configHash);
  if (!earlier.length) return { state: 'unknown', delta: null, compared: 0 };
  const base = earlier.reduce((n, a) => n + a.overall!, 0) / earlier.length;
  const delta = Math.round((latest.overall! - base) * 10) / 10;
  return { state: delta >= 5 ? 'improved' : delta <= -5 ? 'worse' : 'unchanged', delta, compared: earlier.length };
}

interface RuleDef {
  id: string;
  kind: string;
  scope: 'vocal' | 'instrument';
  /** Only for these academies (default all in scope). */
  academies?: AcademyKey[];
  priority: number;
  /** Minimum attempts showing the finding. */
  min: number;
  action: (key: string, academy: AcademyKey) => CoachAction;
  params?: (stats: { count: number; window: number; phrase: number | null; mean: number }) => Record<string, string | number>;
}

const RULES: RuleDef[] = [
  { id: 'voc-start-low', kind: 'start-low', scope: 'vocal', priority: 85, min: 2, action: () => ({ type: 'exercise', key: 'exercise:start-note-find' }) },
  { id: 'voc-start-high', kind: 'start-high', scope: 'vocal', priority: 85, min: 2, action: () => ({ type: 'exercise', key: 'exercise:start-note-find' }) },
  { id: 'voc-flat', kind: 'flat', scope: 'vocal', priority: 75, min: 2, action: (k) => ({ type: 'listen-first', key: k }) },
  { id: 'voc-sharp', kind: 'sharp', scope: 'vocal', priority: 75, min: 2, action: (k) => ({ type: 'listen-first', key: k }) },
  { id: 'voc-unstable', kind: 'unstable', scope: 'vocal', priority: 60, min: 2, action: () => ({ type: 'exercise', key: 'exercise:steady-hold' }) },
  { id: 'voc-early', kind: 'early', scope: 'vocal', priority: 55, min: 2, action: () => ({ type: 'exercise', key: 'exercise:pulse-ta' }) },
  { id: 'voc-late', kind: 'late', scope: 'vocal', priority: 55, min: 2, action: () => ({ type: 'exercise', key: 'exercise:pulse-ta' }) },
  { id: 'voc-incomplete', kind: 'incomplete', scope: 'vocal', priority: 70, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.75 }) },
  { id: 'inst-early', kind: 'early', scope: 'instrument', priority: 80, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.75 }) },
  { id: 'inst-late', kind: 'late', scope: 'instrument', priority: 80, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.75 }) },
  { id: 'inst-missed-shake', kind: 'missed', scope: 'instrument', academies: ['tsenatsil'], priority: 82, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.7 }) },
  { id: 'inst-missed', kind: 'missed', scope: 'instrument', priority: 78, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.75 }) },
  { id: 'inst-extra', kind: 'extra', scope: 'instrument', priority: 50, min: 2, action: () => ({ type: 'check-setup' }) },
  { id: 'inst-speeding-up', kind: 'speeding-up', scope: 'instrument', priority: 65, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.85 }) },
  { id: 'inst-slowing-down', kind: 'slowing-down', scope: 'instrument', priority: 65, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.85 }) },
  { id: 'inst-wrong-type', kind: 'wrong-type', scope: 'instrument', priority: 68, min: 2, action: (k) => ({ type: 'slower-practice', key: k, speed: 0.7 }) },
  { id: 'inst-out-of-tune', kind: 'out-of-tune', scope: 'instrument', academies: ['begena', 'krar'], priority: 90, min: 2, action: (_k, a) => ({ type: 'tune-check', academy: a }) },
];

const isVocalKey = (k: string) => k.startsWith('exercise:') || k.startsWith('song:');

/**
 * Advice for ONE exercise/song from its recent attempts. A rule fires only when the same measured finding
 * recurs in at least `min` of the last five scored attempts, so a single unlucky take never produces a lecture.
 */
export function coachForKey(attemptsForKey: AttemptRecord[], key: string): CoachAdvice[] {
  const recent = attemptsForKey.filter((a) => a.key === key).sort(newestFirst).slice(0, WINDOW);
  if (!recent.length) return [];
  const academy = attemptAcademy({ key, academy: recent[0]!.academy }) ?? 'mezmur';
  const scope = isVocalKey(key) ? 'vocal' : 'instrument';
  const scored = recent.filter((a) => a.status === 'scored');
  const trend = compatibleTrend(recent);
  const out: CoachAdvice[] = [];
  for (const rule of RULES) {
    if (rule.scope !== scope) continue;
    if (rule.academies && !rule.academies.includes(academy)) continue;
    const hits = scored.filter((a) => a.findingKinds.includes(rule.kind));
    if (hits.length < rule.min) continue;
    const phrases = new Map<number, number>();
    let magnitude = 0;
    for (const h of hits)
      for (const f of h.findings ?? []) if (f.kind === rule.kind) {
        magnitude += f.magnitude;
        if (f.phraseIndex != null) phrases.set(f.phraseIndex, (phrases.get(f.phraseIndex) ?? 0) + 1);
      }
    const topPhrase = [...phrases.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const mean = hits.length ? magnitude / hits.length : 0;
    const share = hits.length / scored.length;
    out.push({
      ruleId: rule.id,
      what: `coachx.${rule.id}.what`,
      why: `coachx.${rule.id}.why`,
      how: `coachx.${rule.id}.how`,
      params: { count: hits.length, window: scored.length, phrase: topPhrase === null ? 0 : topPhrase + 1, mean: Math.round(mean * 10) / 10, ...(rule.params?.({ count: hits.length, window: scored.length, phrase: topPhrase, mean }) ?? {}) },
      where: { phrase: topPhrase },
      action: rule.action(key, academy),
      priority: rule.priority,
      confidence: Math.round(Math.min(1, 0.35 + 0.65 * share * Math.min(1, hits.length / 3)) * 100) / 100,
      trend,
      inputs: [
        { name: 'attemptsInWindow', value: scored.length },
        { name: `attemptsWith:${rule.kind}`, value: hits.length },
        { name: 'meanMagnitude', value: Math.round(mean * 10) / 10 },
        { name: 'topPhraseIndex', value: topPhrase },
        { name: 'trend', value: trend.state },
      ],
      key,
    });
  }
  // Tuning measured directly (string held vs tolerance) across tune checks.
  if (scope === 'instrument' && key.startsWith('tune:')) {
    const errs = scored.map((a) => a.dimensions?.tuneAbsCents).filter((v): v is number => typeof v === 'number');
    if (errs.length >= 2 && errs.filter((e) => e > 15).length >= 2)
      out.push({ ruleId: 'inst-detuned-string', what: 'coachx.inst-detuned-string.what', why: 'coachx.inst-detuned-string.why', how: 'coachx.inst-detuned-string.how', params: { cents: Math.round(errs.reduce((n, v) => n + v, 0) / errs.length) }, where: { phrase: null }, action: { type: 'tune-check', academy }, priority: 90, confidence: 0.8, trend, inputs: [{ name: 'meanAbsCents', value: Math.round(errs.reduce((n, v) => n + v, 0) / errs.length) }, { name: 'checks', value: errs.length }], key });
  }
  // Repeated insufficient evidence is a setup issue, not a performance judgement.
  const lastTwo = recent.slice(0, 2);
  if (lastTwo.length === 2 && lastTwo.every((a) => a.status === 'insufficient-evidence'))
    out.push({ ruleId: 'setup-insufficient', what: 'coachx.setup-insufficient.what', why: 'coachx.setup-insufficient.why', how: 'coachx.setup-insufficient.how', params: {}, where: { phrase: null }, action: { type: 'check-setup' }, priority: 95, confidence: 0.9, trend: { state: 'unknown', delta: null, compared: 0 }, inputs: [{ name: 'consecutiveInsufficient', value: 2 }], key });
  return out.sort((a, b) => b.priority * b.confidence - a.priority * a.confidence);
}

/** Top advice across the learner's recent keys (for the Home and Progress pages). */
export function coachOverview(attempts: AttemptRecord[], limit = 3, maxKeys = 12): CoachAdvice[] {
  const keys: string[] = [];
  for (const a of [...attempts].sort(newestFirst)) if (!keys.includes(a.key)) keys.push(a.key);
  const all = keys.slice(0, maxKeys).flatMap((k) => coachForKey(attempts, k));
  return all.sort((a, b) => b.priority * b.confidence - a.priority * a.confidence).slice(0, limit);
}

export interface RecurringDifficulty {
  key: string;
  kind: string;
  count: number;
  window: number;
}

/** "Recurring measurable difficulties" for the learner profile: same finding in ≥ 2 of the last five attempts. */
export function recurringDifficulties(attempts: AttemptRecord[], limit = 6): RecurringDifficulty[] {
  const out: RecurringDifficulty[] = [];
  const keys = [...new Set(attempts.map((a) => a.key))];
  for (const key of keys) {
    const recent = attempts.filter((a) => a.key === key && a.status === 'scored').sort(newestFirst).slice(0, WINDOW);
    const counts = new Map<string, number>();
    for (const a of recent) for (const k of new Set(a.findingKinds)) counts.set(k, (counts.get(k) ?? 0) + 1);
    for (const [kind, count] of counts) if (count >= 2) out.push({ key, kind, count, window: recent.length });
  }
  return out.sort((a, b) => b.count / b.window - a.count / a.window).slice(0, limit);
}
