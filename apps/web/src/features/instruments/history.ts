import { competencyMet } from '@zema/music-engine';
import type { EventScore } from '@zema/music-engine';
import { useProfile } from '../../app/store';
import type { LocalAttempt } from '../../app/store';
import type { PracticeSessionCreate } from '@zema/contracts';
import { api } from '../../lib/api';
import { enqueueSession } from '../sync/outbox';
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
    academy: a.academy,
    ...(Number.isFinite(Date.parse(a.startedAt)) && Number.isFinite(Date.parse(a.endedAt)) && Date.parse(a.endedAt) >= Date.parse(a.startedAt)
      ? { durationSec: Math.round((Date.parse(a.endedAt) - Date.parse(a.startedAt)) / 1000) }
      : {}),
    dimensions: {
      precision: a.score.precision,
      recall: a.score.recall,
      medianTimingMs: a.score.medianAbsErrorMs,
      signedTimingMs: a.score.meanSignedErrorMs,
      tempoRatio: a.score.tempoRatio,
    },
    scoreVersion: `${a.score.algorithm.id}@${a.score.algorithm.version}`,
    findings: a.score.findings.map((f) => ({ kind: f.kind, magnitude: f.magnitude })),
  };
  const earlier = profile.attempts.filter((x) => x.key === attempt.key && x.configHash === attempt.configHash && x.overall !== null);
  const comparison = a.score.overall !== null && earlier.length ? { previous: earlier[0]!.overall!, current: a.score.overall, delta: Math.round((a.score.overall - earlier[0]!.overall!) * 10) / 10 } : null;
  profile.set({ attempts: [attempt, ...profile.attempts].slice(0, 500) });
  if (profile.devIdentity) {
    const sessionBody: PracticeSessionCreate = {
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
    };
    try {
      await api.createPracticeSession(sessionBody);
    } catch {
      /* offline: the local copy remains and the result waits in the outbox */
      enqueueSession(sessionBody);
    }
  }
  return comparison;
}

/** Progress for one exercise: scored attempts under one configuration, or a manual mark (never blocked by recognition). */
export function exerciseDone(id: string, attempts: LocalAttempt[], manualDone: string[]): 'assessed' | 'manual' | null {
  if (competencyMet(attempts.filter((x) => x.key === instKey(id)))) return 'assessed';
  return manualDone.includes(id) ? 'manual' : null;
}

/**
 * A tuning check: recorded when a confident reading stays stable. It is criterion evidence (within the
 * profile's own tolerance), not a 0–100 score, and it never claims a traditional tuning is "correct".
 */
export function saveTuneAttempt(instrument: 'begena' | 'krar', string: number, absCents: number, toleranceCents: number): void {
  const profile = useProfile.getState();
  const attempt: LocalAttempt = {
    key: `tune:${instrument}`,
    configHash: `tune@1:${toleranceCents}`,
    overall: null,
    status: 'scored',
    createdAt: new Date().toISOString(),
    findingKinds: [],
    academy: instrument,
    passed: absCents <= toleranceCents,
    dimensions: { tuneAbsCents: Math.round(absCents * 10) / 10, string },
    scoreVersion: 'zema.string-pitch@1.0.0',
  };
  profile.set({ attempts: [attempt, ...profile.attempts].slice(0, 500) });
}
