/**
 * Shared learning-engine types. Everything here is deterministic and derived from the learner's own
 * recorded attempts — nothing is inferred beyond measured practice data.
 */
export type AcademyKey = 'mezmur' | 'kebero' | 'tsenatsil' | 'begena' | 'krar';
export const ACADEMY_KEYS: AcademyKey[] = ['mezmur', 'kebero', 'tsenatsil', 'begena', 'krar'];
export type CurriculumLevel = 'foundations' | 'beginner' | 'intermediate' | 'advanced';
export const CURRICULUM_LEVELS: CurriculumLevel[] = ['foundations', 'beginner', 'intermediate', 'advanced'];
export type LearningTrack = 'independent' | 'instructor-led';

export interface AttemptFinding {
  kind: string;
  phraseIndex?: number | null;
  magnitude: number;
}

/** One recorded practice attempt (local copy; the server stores the same facts when signed in). */
export interface AttemptRecord {
  /** `exercise:<id>` | `song:<itemId>` | `inst:<instrument>-<pattern>` | `tune:<instrument>` */
  key: string;
  configHash: string;
  overall: number | null;
  status: 'scored' | 'insufficient-evidence';
  createdAt: string;
  findingKinds: string[];
  academy?: AcademyKey;
  durationSec?: number;
  /** Named measured dimensions, e.g. `pitchAccuracy`, `startNote`, `rhythm`, `timing`, `tuneAbsCents`. */
  dimensions?: Record<string, number | null>;
  findings?: AttemptFinding[];
  /** Algorithm id@version that produced the score. */
  scoreVersion?: string;
  /** Reference/melody version for song attempts. */
  referenceVersion?: string;
  /** Criterion-style evidence (e.g. a string held in tune) when a 0–100 score would be invented. */
  passed?: boolean;
}

/** A completion the learner (or an instructor) confirmed without automatic assessment. */
export interface ManualMark {
  /** An attempt key, or `comp:<competencyId>` for a whole competency. */
  key: string;
  at: string;
  by: 'self' | 'instructor';
}

export function attemptAcademy(a: Pick<AttemptRecord, 'key' | 'academy'>): AcademyKey | null {
  if (a.academy) return a.academy;
  if (a.key.startsWith('exercise:') || a.key.startsWith('song:')) return 'mezmur';
  const m = /^(?:inst|tune):(kebero|tsenatsil|begena|krar)/.exec(a.key);
  return m ? (m[1] as AcademyKey) : null;
}

/** manualDone (legacy) holds bare instrument exercise ids; normalise to attempt keys. */
export function normaliseManualMarks(manualDone: string[], marks: ManualMark[] = []): ManualMark[] {
  const legacy: ManualMark[] = manualDone.map((k) => ({ key: k.includes(':') ? k : `inst:${k}`, at: '', by: 'self' as const }));
  return [...legacy, ...marks];
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
