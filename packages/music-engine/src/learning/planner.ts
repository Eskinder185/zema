import { EXERCISES } from '../exercises';
import { CURRICULUM, competencyById } from './curriculum';
import type { Competency } from './curriculum';
import { curriculumProgress, exerciseDemonstrated, recommendCompetencies } from './mastery';
import { dueReviews } from './spaced';
import type { AcademyKey, AttemptRecord, ManualMark } from './types';
import { hashString } from './types';

export const PLANNER_VERSION = 'zema.planner@1.0.0';
export const SESSION_MINUTES = [5, 10, 15, 20, 30] as const;
export type SessionMinutes = (typeof SESSION_MINUTES)[number];
export type PlanSlot = 'warmup' | 'ear' | 'technique' | 'difficult' | 'repertoire' | 'performance' | 'review';

export interface PlanItem {
  /** Stable for (date, slot, original key): skipping/replacing refers to this id. */
  id: string;
  slot: PlanSlot;
  academy: AcademyKey;
  key: string;
  route: string;
  minutes: number;
  /** i18n key under `plan.reason.` */
  reason: string;
  reasonParams: Record<string, string | number>;
  /** Selected because spaced repetition says it is due. */
  spaced: boolean;
  replaced?: boolean;
}

export interface SessionPlan {
  version: typeof PLANNER_VERSION;
  date: string;
  minutes: SessionMinutes;
  items: PlanItem[];
  totalMinutes: number;
  /** Slots that could not be filled from the learner's own material (and why). */
  omitted: Array<{ slot: PlanSlot; because: string }>;
}

export interface SongRef {
  id: string;
  lastPracticedAt?: string | null;
}

export interface PlannerInput {
  date: string;
  minutes: SessionMinutes;
  academies: AcademyKey[];
  attempts: AttemptRecord[];
  marks: ManualMark[];
  songs?: SongRef[];
  skipped?: string[];
  replacements?: Record<string, string>;
  now?: Date;
}

const BUDGET: Record<SessionMinutes, Array<[PlanSlot, number]>> = {
  5: [['warmup', 1], ['difficult', 3], ['review', 1]],
  10: [['warmup', 2], ['ear', 1], ['technique', 3], ['difficult', 3], ['review', 1]],
  15: [['warmup', 2], ['ear', 2], ['technique', 4], ['difficult', 3], ['repertoire', 3], ['review', 1]],
  20: [['warmup', 3], ['ear', 2], ['technique', 4], ['difficult', 4], ['repertoire', 4], ['performance', 2], ['review', 1]],
  30: [['warmup', 3], ['ear', 3], ['technique', 6], ['difficult', 5], ['repertoire', 6], ['performance', 5], ['review', 2]],
};

export function keyRoute(key: string): string {
  if (key.startsWith('exercise:')) return `/studio/exercise/${key.slice(9)}`;
  if (key.startsWith('song:')) return `/studio/song/${key.slice(5)}`;
  if (key.startsWith('tune:')) return `/academies/${key.slice(5)}?tab=tune`;
  const m = /^inst:((kebero|tsenatsil|begena|krar)-.+)$/.exec(key);
  if (m) return `/academies/${m[2]}/exercise/${m[1]}`;
  return '/studio';
}

export function keyAcademy(key: string): AcademyKey {
  if (key.startsWith('exercise:') || key.startsWith('song:')) return 'mezmur';
  const m = /^(?:inst|tune):(kebero|tsenatsil|begena|krar)/.exec(key);
  return (m?.[1] as AcademyKey) ?? 'mezmur';
}

const pick = <T,>(list: T[], seed: string): T | undefined => (list.length ? list[hashString(seed) % list.length] : undefined);

function nextExerciseFor(c: Competency, attempts: AttemptRecord[], marks: ManualMark[], avoid: Set<string>): string | null {
  const open = c.exerciseKeys.find((k) => !avoid.has(k) && !exerciseDemonstrated(c, k, attempts, marks));
  return open ?? c.exerciseKeys.find((k) => !avoid.has(k)) ?? null;
}

/**
 * Deterministic session builder. The same inputs always give the same plan; nothing here calls an LLM.
 * Difficult items come from measured attempts (spaced repetition), technique from the next un-demonstrated
 * competency exercise, repertoire only from the learner's own imports — nothing is invented.
 */
export function buildSessionPlan(input: PlannerInput): SessionPlan {
  const now = input.now ?? new Date(`${input.date}T12:00:00`);
  const academies = input.academies.length ? input.academies : (['mezmur'] as AcademyKey[]);
  const progress = curriculumProgress(input.attempts, input.marks);
  const due = dueReviews(input.attempts, now);
  const songs = [...(input.songs ?? [])].sort((a, b) => (a.lastPracticedAt ?? '').localeCompare(b.lastPracticedAt ?? ''));
  const items: PlanItem[] = [];
  const omitted: SessionPlan['omitted'] = [];
  const used = new Set<string>();
  // Keys reserved for the spaced-repetition slot, so technique practice never duplicates them.
  const reserved = new Set<string>(due.filter((r) => academies.includes(keyAcademy(r.key))).slice(0, 1).map((r) => r.key));
  const rotate = (slot: PlanSlot): AcademyKey => academies[hashString(`${input.date}-${slot}`) % academies.length]!;

  const make = (slot: PlanSlot, minutes: number, key: string, reason: string, reasonParams: PlanItem['reasonParams'] = {}, spaced = false): PlanItem => ({
    id: `${slot}:${key}`,
    slot,
    academy: keyAcademy(key),
    key,
    route: keyRoute(key),
    minutes,
    reason,
    reasonParams,
    spaced,
  });

  for (const [slot, minutes] of BUDGET[input.minutes]) {
    let item: PlanItem | null = null;
    const academy = rotate(slot);
    const isVoice = academy === 'mezmur';
    if (slot === 'warmup') {
      if (isVoice) {
        const k = pick(['exercise:hum-tonic', 'exercise:breath-plan', 'exercise:glide-third'], `${input.date}-warm`)!;
        item = make(slot, minutes, k, 'warmupGentle');
      } else if (academy === 'begena' || academy === 'krar') item = make(slot, minutes, `tune:${academy}`, 'tuneFirst');
      else item = make(slot, minutes, academy === 'kebero' ? 'inst:kebero-left-pulse' : 'inst:tsenatsil-steady-60', 'pulsePrep');
    } else if (slot === 'ear') {
      if (isVoice) item = make(slot, minutes, 'exercise:higher-lower', 'earTraining');
      else if (academies.includes('mezmur')) item = make(slot, minutes, 'exercise:higher-lower', 'earTraining');
      else omitted.push({ slot, because: 'instrument-only' });
    } else if (slot === 'technique') {
      let chosen: { c: Competency; key: string } | null = null;
      for (const r of recommendCompetencies(academy, progress, 8)) {
        const c = competencyById(r.competencyId)!;
        if (c.keyPrefix) continue;
        const key = nextExerciseFor(c, input.attempts, input.marks, reserved);
        if (key) {
          chosen = { c, key };
          break;
        }
      }
      if (chosen) item = make(slot, minutes, chosen.key, 'nextCompetency', { competency: chosen.c.id });
      else omitted.push({ slot, because: 'all-competencies-complete' });
    } else if (slot === 'difficult') {
      const d = due.find((r) => !used.has(r.key) && academies.includes(keyAcademy(r.key)));
      if (d) item = make(slot, minutes, d.key, d.phraseIndex !== null ? 'dueSpacedPhrase' : 'dueSpaced', { score: Math.round(d.lastOverall ?? 0), days: Math.max(0, d.overdueDays), phrase: d.phraseIndex !== null ? d.phraseIndex + 1 : 0 }, true);
      else omitted.push({ slot, because: 'nothing-measured-as-difficult' });
    } else if (slot === 'repertoire') {
      const s = songs.find((x) => !used.has(`song:${x.id}`));
      if (s && academies.includes('mezmur')) item = make(slot, minutes, `song:${s.id}`, 'ownRepertoire');
      else omitted.push({ slot, because: songs.length ? 'mezmur-not-selected' : 'no-imported-material' });
    } else if (slot === 'performance') {
      const finished = [...progress.values()].filter((p) => p.complete).flatMap((p) => p.evidence.demonstrated).filter((k) => !used.has(k) && academies.includes(keyAcademy(k)));
      const k = pick(finished, `${input.date}-perf`);
      if (k) item = make(slot, minutes, k, 'independentPerformance');
      else omitted.push({ slot, because: 'no-completed-exercise' });
    } else {
      item = { id: 'review:progress', slot, academy: academies[0]!, key: 'review', route: '/history', minutes, reason: 'reviewProgress', reasonParams: {}, spaced: false };
    }
    if (item) {
      used.add(item.key);
      items.push(item);
    }
  }
  // Learner overrides.
  const skipped = new Set(input.skipped ?? []);
  let out = items.filter((i) => !skipped.has(i.id));
  out = out.map((i) => {
    const r = input.replacements?.[i.id];
    return r ? { ...i, key: r, route: keyRoute(r), academy: keyAcademy(r), replaced: true, spaced: false, reason: 'chosenByLearner', reasonParams: {} } : i;
  });
  return { version: PLANNER_VERSION, date: input.date, minutes: input.minutes, items: out, totalMinutes: out.reduce((n, i) => n + i.minutes, 0), omitted };
}

/** Alternatives for "replace this": other exercises of the same academy near the learner's level, never invented. */
export function replacementCandidates(item: PlanItem, input: Pick<PlannerInput, 'attempts' | 'marks'>, limit = 5): string[] {
  const progress = curriculumProgress(input.attempts, input.marks);
  const keys: string[] = [];
  for (const c of CURRICULUM.filter((x) => x.academy === item.academy && !x.keyPrefix)) {
    const p = progress.get(c.id)!;
    if (p.prerequisitesMet || p.state === 'practising') for (const k of c.exerciseKeys) if (k !== item.key && !keys.includes(k)) keys.push(k);
  }
  if (item.academy === 'mezmur') for (const e of EXERCISES) if (!keys.includes(`exercise:${e.id}`) && `exercise:${e.id}` !== item.key && e.level === 1) keys.push(`exercise:${e.id}`);
  return keys.slice(0, limit);
}
