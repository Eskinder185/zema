import type { Competency } from './curriculum';
import { CURRICULUM } from './curriculum';
import type { AcademyKey, AttemptRecord, CurriculumLevel, ManualMark } from './types';
import { CURRICULUM_LEVELS } from './types';

export type CompetencyState = 'not-started' | 'practising' | 'demonstrated' | 'confirmed-manually' | 'confirmed-by-instructor';

export interface CompetencyProgress {
  id: string;
  state: CompetencyState;
  /** True when the exercises were demonstrated automatically or confirmed. */
  complete: boolean;
  /** Every prerequisite is complete. When false the competency is still fully open — this only affects ordering. */
  prerequisitesMet: boolean;
  evidence: {
    attempted: string[];
    demonstrated: string[];
    scoredAttempts: number;
    best: number | null;
    lastAt: string | null;
  };
}

function matches(c: Competency, key: string): boolean {
  return c.exerciseKeys.includes(key) || (!!c.keyPrefix && key.startsWith(c.keyPrefix));
}

/**
 * An exercise is demonstrated when `needed` scored attempts reach `threshold` under the SAME scoring
 * configuration (so a rubric change cannot be gamed or silently reinterpreted), when a criterion-style
 * attempt passed, or when it was confirmed manually. Insufficient-evidence attempts count as practice
 * only — never as failure and never as success.
 */
export function exerciseDemonstrated(c: Competency, key: string, attempts: AttemptRecord[], marks: ManualMark[]): 'assessed' | 'manual' | 'instructor' | null {
  const byConfig = new Map<string, number>();
  for (const a of attempts) {
    if (a.key !== key) continue;
    if (a.passed === true || (a.overall !== null && a.overall >= c.threshold)) byConfig.set(a.configHash, (byConfig.get(a.configHash) ?? 0) + 1);
  }
  if ([...byConfig.values()].some((n) => n >= c.needed)) return 'assessed';
  const m = marks.find((x) => x.key === key);
  if (m) return m.by === 'instructor' ? 'instructor' : 'manual';
  return null;
}

export function competencyProgress(c: Competency, attempts: AttemptRecord[], marks: ManualMark[], all: Map<string, CompetencyProgress> | null = null): CompetencyProgress {
  const mine = attempts.filter((a) => matches(c, a.key));
  const keys = c.keyPrefix ? [...new Set(mine.map((a) => a.key))] : c.exerciseKeys;
  const demonstrated = keys.filter((k) => exerciseDemonstrated(c, k, attempts, marks));
  const attempted = [...new Set(mine.map((a) => a.key))];
  const scored = mine.filter((a) => a.overall !== null);
  const wholeMark = marks.find((m) => m.key === `comp:${c.id}`);
  let state: CompetencyState;
  if (wholeMark) state = wholeMark.by === 'instructor' ? 'confirmed-by-instructor' : 'confirmed-manually';
  else if (demonstrated.length >= c.requires) {
    const methods = demonstrated.map((k) => exerciseDemonstrated(c, k, attempts, marks));
    state = methods.every((m) => m === 'instructor') ? 'confirmed-by-instructor' : methods.some((m) => m === 'assessed') ? 'demonstrated' : 'confirmed-manually';
  } else state = mine.length || demonstrated.length ? 'practising' : 'not-started';
  const complete = state === 'demonstrated' || state === 'confirmed-manually' || state === 'confirmed-by-instructor';
  const prereqs = c.prerequisites.map((p) => all?.get(p)?.complete ?? false);
  return {
    id: c.id,
    state,
    complete,
    prerequisitesMet: all ? prereqs.every(Boolean) : c.prerequisites.length === 0,
    evidence: {
      attempted,
      demonstrated,
      scoredAttempts: scored.length,
      best: scored.length ? Math.max(...scored.map((a) => a.overall!)) : null,
      lastAt: mine.length ? mine.map((a) => a.createdAt).sort().at(-1)! : null,
    },
  };
}

/** Progress for the whole curriculum (prerequisites resolved in dependency order). */
export function curriculumProgress(attempts: AttemptRecord[], marks: ManualMark[], curriculum: Competency[] = CURRICULUM): Map<string, CompetencyProgress> {
  const result = new Map<string, CompetencyProgress>();
  const resolve = (c: Competency) => {
    if (result.has(c.id)) return;
    for (const p of c.prerequisites) {
      const pc = curriculum.find((x) => x.id === p);
      if (pc) resolve(pc);
    }
    result.set(c.id, competencyProgress(c, attempts, marks, result));
  };
  curriculum.forEach(resolve);
  return result;
}

export interface CourseCompletion {
  academy: AcademyKey;
  level: CurriculumLevel;
  total: number;
  complete: number;
  /** A level is a "course"; it is complete when every competency in it is complete. */
  done: boolean;
}

export function courseCompletion(academy: AcademyKey, level: CurriculumLevel, progress: Map<string, CompetencyProgress>, curriculum: Competency[] = CURRICULUM): CourseCompletion {
  const list = curriculum.filter((x) => x.academy === academy && x.level === level);
  const complete = list.filter((x) => progress.get(x.id)?.complete).length;
  return { academy, level, total: list.length, complete, done: list.length > 0 && complete === list.length };
}

/** The first level with unfinished competencies (what the learner is currently working towards). */
export function currentLevel(academy: AcademyKey, progress: Map<string, CompetencyProgress>, curriculum: Competency[] = CURRICULUM): CurriculumLevel | 'all-complete' {
  for (const l of CURRICULUM_LEVELS) {
    const cc = courseCompletion(academy, l, progress, curriculum);
    if (cc.total && !cc.done) return l;
  }
  return 'all-complete';
}

export interface Recommendation {
  competencyId: string;
  reason: 'resume' | 'next-step' | 'starter';
  /** Always false: recommendations never lock anything. */
  locked: false;
  prerequisitesMet: boolean;
}

/**
 * Next competencies to work on for an academy: resume anything already started, then competencies
 * whose prerequisites are complete (by level order), then — only if nothing else — others as starters.
 */
export function recommendCompetencies(academy: AcademyKey, progress: Map<string, CompetencyProgress>, limit = 3, curriculum: Competency[] = CURRICULUM): Recommendation[] {
  const open = curriculum.filter((x) => x.academy === academy && !progress.get(x.id)?.complete);
  const lvl = (x: Competency) => CURRICULUM_LEVELS.indexOf(x.level);
  const out: Recommendation[] = [];
  const add = (x: Competency, reason: Recommendation['reason']) => {
    if (!out.some((o) => o.competencyId === x.id)) out.push({ competencyId: x.id, reason, locked: false, prerequisitesMet: progress.get(x.id)?.prerequisitesMet ?? false });
  };
  for (const x of open.filter((o) => progress.get(o.id)?.state === 'practising').sort((a, b) => lvl(a) - lvl(b))) add(x, 'resume');
  for (const x of open.filter((o) => progress.get(o.id)?.prerequisitesMet).sort((a, b) => lvl(a) - lvl(b))) add(x, x.prerequisites.length ? 'next-step' : 'starter');
  if (!out.length) for (const x of open.sort((a, b) => lvl(a) - lvl(b))) add(x, 'starter');
  return out.slice(0, limit);
}
