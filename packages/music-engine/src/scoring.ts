import { centsBetween, foldCents, midiToHz } from './pitch';

/** Mirrors `AlgorithmRef` / `ScoreResult` in @zema/audio-engine (kept dependency-free). */
export interface AlgorithmRef {
  id: string;
  version: string;
}
export interface ScoredMistake {
  kind: 'pitch-flat' | 'pitch-sharp' | 'early' | 'late' | 'missed-note' | 'extra-note';
  startTime: number;
  endTime: number;
  magnitude: number;
}
export interface ScoreResult {
  algorithm: AlgorithmRef;
  overall: number;
  dimensions: Record<string, number>;
  mistakes: ScoredMistake[];
  coverage: number;
}

export const PITCH_ACCURACY_ALGORITHM: AlgorithmRef = { id: 'zema.pitch-accuracy', version: '0.1.0' };
export const ONSET_TIMING_ALGORITHM: AlgorithmRef = { id: 'zema.onset-timing', version: '0.1.0' };

export interface ReferenceFrame {
  /** Seconds on the reference timeline. */
  time: number;
  /** Target pitch as (fractional) MIDI, or null for rests. */
  midi: number | null;
}
export interface PerformanceFrame {
  /** Seconds, already aligned to the reference timeline. */
  time: number;
  frequencyHz: number | null;
  voiced: boolean;
}
export interface PitchAccuracyOptions {
  toleranceCents?: number;
  /** Allow singing the melody in another octave (mixed-voice choirs). Default true. */
  octaveInvariant?: boolean;
  /** Max |Δt| when pairing a performance frame with a reference frame. */
  maxPairingGapSeconds?: number;
  /** Runs of off-pitch frames shorter than this are not reported as mistakes. */
  minMistakeSeconds?: number;
}

/**
 * Deterministic pitch-accuracy scoring over aligned contours.
 * overall = % of voiced reference frames sung within tolerance.
 */
export function scorePitchAccuracy(
  reference: ReferenceFrame[],
  performance: PerformanceFrame[],
  options: PitchAccuracyOptions = {},
): ScoreResult {
  const tolerance = options.toleranceCents ?? 50;
  const octaveInvariant = options.octaveInvariant ?? true;
  const maxGap = options.maxPairingGapSeconds ?? 0.03;
  const minMistake = options.minMistakeSeconds ?? 0.25;
  const perf = [...performance].sort((a, b) => a.time - b.time);

  let j = 0;
  let targetFrames = 0;
  let analysed = 0;
  let inTune = 0;
  let absCentsSum = 0;
  const deviations: Array<{ time: number; cents: number | null }> = [];

  for (const ref of reference) {
    if (ref.midi === null) continue;
    targetFrames++;
    while (j + 1 < perf.length && Math.abs(perf[j + 1]!.time - ref.time) <= Math.abs(perf[j]!.time - ref.time)) j++;
    const p = perf[j];
    if (!p || Math.abs(p.time - ref.time) > maxGap || !p.voiced || !p.frequencyHz) {
      deviations.push({ time: ref.time, cents: null });
      continue;
    }
    let cents = centsBetween(p.frequencyHz, midiToHz(ref.midi));
    if (octaveInvariant) cents = foldCents(cents);
    analysed++;
    absCentsSum += Math.abs(cents);
    if (Math.abs(cents) <= tolerance) inTune++;
    deviations.push({ time: ref.time, cents });
  }

  // Group consecutive same-direction deviations beyond tolerance into mistakes.
  const mistakes: ScoredMistake[] = [];
  let run: { kind: 'pitch-flat' | 'pitch-sharp'; start: number; end: number; worst: number } | null = null;
  const closeRun = () => {
    if (run && run.end - run.start >= minMistake) {
      mistakes.push({ kind: run.kind, startTime: run.start, endTime: run.end, magnitude: Math.round(run.worst) });
    }
    run = null;
  };
  for (const d of deviations) {
    const kind = d.cents === null || Math.abs(d.cents) <= tolerance ? null : d.cents < 0 ? 'pitch-flat' : 'pitch-sharp';
    if (!kind) {
      closeRun();
      continue;
    }
    if (run && run.kind === kind) {
      run.end = d.time;
      run.worst = Math.max(run.worst, Math.abs(d.cents!));
    } else {
      closeRun();
      run = { kind, start: d.time, end: d.time, worst: Math.abs(d.cents!) };
    }
  }
  closeRun();

  const coverage = targetFrames ? analysed / targetFrames : 0;
  const overall = targetFrames ? (100 * inTune) / targetFrames : 0;
  return {
    algorithm: PITCH_ACCURACY_ALGORITHM,
    overall: Math.round(overall * 10) / 10,
    dimensions: {
      inTunePercent: analysed ? Math.round((1000 * inTune) / analysed) / 10 : 0,
      meanAbsCents: analysed ? Math.round((10 * absCentsSum) / analysed) / 10 : 0,
      toleranceCents: tolerance,
    },
    mistakes,
    coverage,
  };
}

/**
 * Greedy onset matching for rhythm exercises (kebero / tsenatsil foundations).
 * Each expected onset matches the nearest unused detected onset within tolerance.
 */
export function scoreOnsetTiming(expected: number[], detected: number[], toleranceSeconds = 0.06): ScoreResult {
  const used = new Set<number>();
  const mistakes: ScoredMistake[] = [];
  let hits = 0;
  let absErrSum = 0;
  let signedErrSum = 0;
  for (const t of [...expected].sort((a, b) => a - b)) {
    let best = -1;
    for (let i = 0; i < detected.length; i++) {
      if (used.has(i)) continue;
      const err = Math.abs(detected[i]! - t);
      if (err <= toleranceSeconds && (best === -1 || err < Math.abs(detected[best]! - t))) best = i;
    }
    if (best === -1) {
      mistakes.push({ kind: 'missed-note', startTime: t, endTime: t, magnitude: 0 });
      continue;
    }
    used.add(best);
    hits++;
    const err = detected[best]! - t;
    absErrSum += Math.abs(err);
    signedErrSum += err;
    if (Math.abs(err) > toleranceSeconds / 2) {
      mistakes.push({ kind: err < 0 ? 'early' : 'late', startTime: t, endTime: detected[best]!, magnitude: Math.round(Math.abs(err) * 1000) });
    }
  }
  const extras = detected.filter((_, i) => !used.has(i));
  for (const t of extras) mistakes.push({ kind: 'extra-note', startTime: t, endTime: t, magnitude: 0 });
  const denom = expected.length + extras.length * 0.5;
  return {
    algorithm: ONSET_TIMING_ALGORITHM,
    overall: denom ? Math.round((1000 * hits) / denom) / 10 : 0,
    dimensions: {
      hits,
      missed: expected.length - hits,
      extra: extras.length,
      meanAbsErrorMs: hits ? Math.round((absErrSum / hits) * 1000) : 0,
      meanSignedErrorMs: hits ? Math.round((signedErrSum / hits) * 1000) : 0,
    },
    mistakes: mistakes.sort((a, b) => a.startTime - b.startTime),
    coverage: expected.length ? 1 : 0,
  };
}
