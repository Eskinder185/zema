import { compareCompatible } from '@zema/music-engine';
import type { VocalScoreResult } from '@zema/music-engine';
import type { PracticeSessionCreate } from '@zema/contracts';
import { useProfile } from '../../app/store';
import type { LocalAttempt } from '../../app/store';
import { api } from '../../lib/api';

export interface SaveAttemptInput {
  key: string;
  score: VocalScoreResult | null;
  session: Omit<PracticeSessionCreate, 'score' | 'config_hash'>;
}

/**
 * Persists an attempt locally (always) and to the API when signed in.
 * Returns the previous compatible attempt comparison, if one exists.
 */
export async function saveAttempt({ key, score, session }: SaveAttemptInput) {
  const profile = useProfile.getState();
  const createdAt = new Date().toISOString();
  const attempt: LocalAttempt = {
    key,
    configHash: score?.configHash ?? 'unscored',
    overall: score?.overall ?? null,
    status: score?.status ?? 'insufficient-evidence',
    createdAt,
    findingKinds: score?.findings.map((f) => f.kind) ?? [],
  };
  const history = profile.attempts.filter((a) => a.key === key);
  const comparison = score ? compareCompatible({ configHash: attempt.configHash, overall: attempt.overall, createdAt }, history) : null;
  profile.set({ attempts: [attempt, ...profile.attempts].slice(0, 300) });
  if (profile.devIdentity) {
    try {
      await api.createPracticeSession({
        ...session,
        config_hash: score?.configHash ?? null,
        score: score
          ? {
              algorithm_key: score.algorithm.id,
              algorithm_version: score.algorithm.version,
              status: score.status,
              overall: score.overall,
              coverage: score.coverage,
              dimensions: score.dimensions,
              reasons: score.reasons,
              findings: score.findings.map((f) => ({ ...f, evidence: undefined, ...f.evidence })),
            }
          : null,
      });
    } catch {
      /* offline or API unavailable: the local copy remains */
    }
  }
  return comparison;
}

/** Exercise ids with a recent measured difficulty (for the daily warm-up planner). */
export function recentDifficulties(limit = 3): string[] {
  const out: string[] = [];
  for (const a of useProfile.getState().attempts) {
    if (!a.key.startsWith('exercise:')) continue;
    const id = a.key.slice('exercise:'.length);
    if ((a.overall !== null && a.overall < 70) || a.findingKinds.length >= 2) if (!out.includes(id)) out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}
