/**
 * Contracts for analysis stages implemented in later phases. Keeping them here
 * lets the UI, worker and scoring code be written against stable shapes.
 * Every algorithm carries an id + semantic version that is persisted with any
 * result it produces, so historic results stay interpretable (DATA_MODEL §5).
 */
import type { AudioFrame, BeatEvent, ContextSeconds, OnsetEvent, PitchEstimate } from '../types';

export interface AlgorithmRef {
  id: string;
  version: string;
}

/** Streaming frame-level estimator (pitch, onset, …). */
export interface FrameAnalyzer<TOut> {
  readonly algorithm: AlgorithmRef;
  process(frame: AudioFrame): TOut[];
  reset(): void;
}

export type PitchTrackerContract = FrameAnalyzer<PitchEstimate>;
/** Phase 4: spectral-flux / complex-domain onset detection for kebero & tsenatsil. */
export type OnsetDetector = FrameAnalyzer<OnsetEvent>;
/** Phase 4: tempo + beat-phase tracking. */
export type BeatTracker = FrameAnalyzer<BeatEvent>;

export interface ReferenceSyncState {
  /** Offset to add to performance session time to land on reference time. */
  offsetSeconds: number;
  /** Measured or assumed latency compensation already applied (ms). */
  latencyCompensationMs: number;
}

/** Phase 3: aligns live input with reference audio (fixed offset → DTW). */
export interface ReferenceSynchronizer {
  readonly algorithm: AlgorithmRef;
  align(performanceTime: ContextSeconds): number;
  state(): ReferenceSyncState;
}

export type MistakeKind =
  | 'pitch-flat'
  | 'pitch-sharp'
  | 'pitch-unstable'
  | 'early'
  | 'late'
  | 'missed-note'
  | 'extra-note'
  | 'missed-stroke'
  | 'wrong-stroke'
  | 'tempo-drift'
  | 'string-out-of-tune';

export interface MistakeEvent {
  kind: MistakeKind;
  startTime: number;
  endTime: number;
  /** Magnitude in the kind's natural unit (cents, ms, BPM …). */
  magnitude: number;
  detail?: Record<string, unknown>;
}

export interface ScoreResult {
  algorithm: AlgorithmRef;
  /** 0..100 */
  overall: number;
  dimensions: Record<string, number>;
  mistakes: MistakeEvent[];
  /** Fraction of the exercise that was actually analysable (0..1). */
  coverage: number;
}

export interface PerformanceScorer<TInput> {
  readonly algorithm: AlgorithmRef;
  score(input: TInput): ScoreResult;
}

export type InstrumentId = 'voice' | 'kebero' | 'tsenatsil' | 'begena' | 'krar';

/** Phase 4: per-instrument technique evaluation built on onset/pitch analysers. */
export interface InstrumentEvaluator<TInput = unknown> extends PerformanceScorer<TInput> {
  readonly instrument: InstrumentId;
}

export type ProcessingJobType = 'diagnostics.ping' | 'audio.selftest' | 'audio.analyze_reference' | 'audio.analyze_take';
export type ProcessingJobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface ProcessingJob {
  id: string;
  type: ProcessingJobType;
  status: ProcessingJobStatus;
  attempts: number;
  result?: Record<string, unknown> | null;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}
