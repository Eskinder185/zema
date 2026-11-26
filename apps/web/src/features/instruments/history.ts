import { competencyMet } from '@zema/music-engine';
import type { EventScore } from '@zema/music-engine';
import { useProfile } from '../../app/store';
import type { LocalAttempt } from '../../app/store';
import { api } from '../../lib/api';
import type { RunMode } from './useInstrumentRun';

export const instKey = (id: string) => `inst:${id}`;

export interface SaveInstrumentAttempt {
  patternId: string;
  academy: 'kebero' | 'tsenatsil' | 'begena' | 'krar';
  mode: RunMode;
  score: EventScore;
  startedAt: string;
  endedAt: string;
  speed: number;
  latencySeconds: number;
  deviceLabel?: string | null;
  sampleRate?: number;
}

/** Stores the attempt locally (always) and on the server when signed in. Insufficient evidence is stored without a number. */
export async function saveInstrumentAttempt(a: SaveInstrumentAttempt): Promise<{ previous: number; current: number; delta: number } | null> {
  const profile = useProfile.getState();
  const createdAt = new Date().toISOString();
  const attempt: LocalAttempt = {
    key: instKey(a.patternId),
    configHash: a.score.configHash,
    overall: a.score.overall,
    status: a.score.status,
    createdAt,
    findingKinds: a.score.findings.map((f) => f.kind),
  };
  const earlier = profile.attempts.filter((x) => x.key === attempt.key && x.configHash === attempt.configHash && x.overall !== null);
  const comparison = a.score.overall !== null && earlier.length ? { previous: earlier[0]!.overall!, current: a.score.overall, delta: Math.round((a.score.overall - earlier[0]!.overall!) * 10) / 10 } : null;
  profile.set({ attempts: [attempt, ...profile.attempts].slice(0, 500) });
  if (profile.devIdentity) {
    try {
      await api.createPracticeSession({
        academy_id: a.academy,
        exercise_key: a.patternId,
        mode: 'exercise',
        speed: a.speed,
        transposition_semitones: 0,
        started_at: a.startedAt,
        ended_at: a.endedAt,
        latency_ms: a.latencySeconds * 1000,
        latency_source: a.mode === 'virtual' ? 'output-latency' : 'calibrated-or-reported',
        input_device_label: a.deviceLabel ?? null,
        client_sample_rate: a.sampleRate ?? null,
        config_hash: a.score.configHash,
        score: {
          algorithm_key: a.score.algorithm.id,
          algorithm_version: a.score.algorithm.version,
          status: a.score.status,
          overall: a.score.overall,
          coverage: a.score.recall,
          dimensions: {
            precision: a.score.precision,
            recall: a.score.recall,
            medianAbsErrorMs: a.score.medianAbsErrorMs,
            meanSignedErrorMs: a.score.meanSignedErrorMs,
            tempoRatio: a.score.tempoRatio,
            hits: a.score.hits,
            missed: a.score.missed,
            extra: a.score.extra,
          },
          reasons: a.score.reasons,
          findings: a.score.findings.map((f) => ({ kind: f.kind, start: f.start, end: f.end, magnitude: f.magnitude })),
        },
      });
    } catch {
      /* offline: the local copy remains */
    }
  }
  return comparison;
}

/** Progress for one exercise: scored attempts under one configuration, or a manual mark (never blocked by recognition). */
export function exerciseDone(id: string, attempts: LocalAttempt[], manualDone: string[]): 'assessed' | 'manual' | null {
  if (competencyMet(attempts.filter((x) => x.key === instKey(id)))) return 'assessed';
  return manualDone.includes(id) ? 'manual' : null;
}
