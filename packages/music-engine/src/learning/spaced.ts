import type { AttemptRecord } from './types';

export const SPACED_INTERVAL_DAYS = [1, 2, 4, 8, 16, 32] as const;
export const REVIEW_THRESHOLD = 70;

export interface ReviewItem {
  /** `key` for whole exercises, or `phrase:<key>#<index>` for individual phrases. */
  id: string;
  key: string;
  phraseIndex: number | null;
  /** Leitner box 0–5; passing moves forward, a measured miss resets to 0. */
  box: number;
  dueAt: string;
  overdueDays: number;
  lastOverall: number | null;
  lastAttemptAt: string;
}

const DAY = 86_400_000;

/**
 * Deterministic spaced repetition derived ONLY from recorded attempts. An item enters the schedule when
 * a scored attempt falls below the threshold (or, for phrases, produced a finding on that phrase). Later
 * passing attempts advance it through 1/2/4/8/16/32-day gaps; a miss resets it. Passing past the last box
 * retires it. Insufficient-evidence attempts neither advance nor reset.
 */
export function reviewSchedule(attempts: AttemptRecord[], now: Date = new Date()): ReviewItem[] {
  const sorted = [...attempts].filter((a) => a.status === 'scored' && a.overall !== null).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  type State = { active: boolean; box: number; last: AttemptRecord; phraseIndex: number | null; key: string };
  const states = new Map<string, State>();
  const step = (id: string, key: string, phraseIndex: number | null, passed: boolean, a: AttemptRecord) => {
    const s = states.get(id);
    if (!s) {
      if (!passed) states.set(id, { active: true, box: 0, last: a, phraseIndex, key });
      return;
    }
    s.last = a;
    if (!s.active) {
      if (!passed) {
        s.active = true;
        s.box = 0;
      }
      return;
    }
    if (passed) {
      s.box += 1;
      if (s.box >= SPACED_INTERVAL_DAYS.length) s.active = false;
    } else s.box = 0;
  };
  for (const a of sorted) {
    step(a.key, a.key, null, a.overall! >= REVIEW_THRESHOLD, a);
    if (a.findings) {
      const bad = new Set(a.findings.filter((f) => f.phraseIndex != null).map((f) => f.phraseIndex!));
      const seen = new Set<number>([...bad]);
      for (const p of seen) step(`phrase:${a.key}#${p}`, a.key, p, false, a);
      for (const [id, s] of states) if (id.startsWith(`phrase:${a.key}#`) && s.phraseIndex !== null && !bad.has(s.phraseIndex) && a.overall! >= REVIEW_THRESHOLD) step(id, a.key, s.phraseIndex, true, a);
    }
  }
  const out: ReviewItem[] = [];
  for (const [id, s] of states) {
    if (!s.active) continue;
    const gap = SPACED_INTERVAL_DAYS[Math.min(s.box, SPACED_INTERVAL_DAYS.length - 1)]!;
    const due = new Date(new Date(s.last.createdAt).getTime() + gap * DAY);
    out.push({ id, key: s.key, phraseIndex: s.phraseIndex, box: s.box, dueAt: due.toISOString(), overdueDays: Math.floor((now.getTime() - due.getTime()) / DAY), lastOverall: s.last.overall, lastAttemptAt: s.last.createdAt });
  }
  return out.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export const dueReviews = (attempts: AttemptRecord[], now: Date = new Date()): ReviewItem[] => reviewSchedule(attempts, now).filter((r) => new Date(r.dueAt).getTime() <= now.getTime());
