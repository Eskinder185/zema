/**
 * Confidence-aware vocal scoring rubric `zema.vocal-score@1.0.0`.
 *
 * Compares a learner's continuous pitch contour with a continuous reference
 * melody, phrase by phrase:
 *   - pitch: DTW-aligned (Sakoe–Chiba band) logarithmic distance in cents,
 *     octave-invariant by default, absolute or key-relative;
 *   - timing: phrase onset offset measured directly (NOT from the DTW path);
 *   - starting note, melodic direction, intervals, stability, completion.
 * Unreliable frames (low confidence, flagged leakage) are excluded. When
 * evidence is inadequate the result is `insufficient-evidence` with reasons —
 * never a fabricated score. Silence cannot pass.
 */
import { constrainedDtw } from './dtw';
import type { DtwPoint } from './dtw';
import { phrasesOf } from './melody';
import type { ReferenceMelody } from './melody';

export const VOCAL_SCORE_ALGORITHM = { id: 'zema.vocal-score', version: '1.0.0' } as const;

export type ToleranceProfileName = 'beginner' | 'intermediate' | 'advanced';

export interface ToleranceProfile {
  pitchCents: number;
  startCents: number;
  timingMs: number;
  bandSeconds: number;
  stabilityCents: number;
  minCoverage: number;
}

export const TOLERANCE_PROFILES: Record<ToleranceProfileName, ToleranceProfile> = {
  beginner: { pitchCents: 75, startCents: 100, timingMs: 300, bandSeconds: 0.35, stabilityCents: 60, minCoverage: 0.5 },
  intermediate: { pitchCents: 50, startCents: 70, timingMs: 200, bandSeconds: 0.25, stabilityCents: 40, minCoverage: 0.55 },
  advanced: { pitchCents: 30, startCents: 40, timingMs: 120, bandSeconds: 0.15, stabilityCents: 25, minCoverage: 0.65 },
};

export interface VocalFrame {
  /** Seconds on the (transformed) reference timeline, latency-compensated. */
  time: number;
  hz: number | null;
  confidence: number;
  /** True when the frame may contain reference playback leakage. */
  contaminated?: boolean;
  /** Spectral centroid / f0 (hum heuristic). */
  centroidRatio?: number | null;
}

export interface VocalScoreOptions {
  profile?: ToleranceProfileName;
  /** 'lyrics' additionally rejects assessments that appear to be hummed. */
  mode?: 'melody' | 'lyrics';
  pitchReference?: 'absolute' | 'relative';
  octaveInvariant?: boolean;
  minConfidence?: number;
  /** Extra identity for compatibility hashing (reference version, transform …). */
  context?: Record<string, string | number | boolean>;
}

export type FindingKind =
  | 'start-low'
  | 'start-high'
  | 'flat'
  | 'sharp'
  | 'flat-contour'
  | 'not-sustained'
  | 'early'
  | 'late'
  | 'incomplete'
  | 'unstable';

export interface Finding {
  kind: FindingKind;
  phraseIndex: number;
  start: number;
  end: number;
  /** Natural unit: cents, ms or fraction. */
  magnitude: number;
  /** 0..1 — how much measured evidence supports the finding. */
  confidence: number;
  evidence: Record<string, number>;
}

export interface PhraseScore {
  index: number;
  start: number;
  end: number;
  completion: number;
  absoluteAccuracy: number | null;
  relativeAccuracy: number | null;
  meanOffsetCents: number | null;
  startErrorCents: number | null;
  onsetErrorMs: number | null;
  directionAgreement: number | null;
  intervalErrorCents: number | null;
  stabilityCents: number | null;
}

export type ScoreInsufficientReason =
  | 'no-reference'
  | 'insufficient-coverage'
  | 'too-little-voicing'
  | 'humming-suspected'
  | 'reference-leakage';

export interface VocalScoreResult {
  algorithm: typeof VOCAL_SCORE_ALGORITHM;
  status: 'scored' | 'insufficient-evidence';
  reasons: ScoreInsufficientReason[];
  overall: number | null;
  dimensions: Record<string, number | null>;
  coverage: number;
  phrases: PhraseScore[];
  findings: Finding[];
  profile: ToleranceProfileName;
  configHash: string;
}

const toCents = (hz: number) => 1200 * Math.log2(hz / 440);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** FNV-1a 32-bit hex — deterministic configuration fingerprint. */
export function hashConfig(value: unknown): string {
  const s = JSON.stringify(value, Object.keys(value as object).sort());
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function vocalScoreConfigHash(options: VocalScoreOptions): string {
  const o = {
    algorithm: `${VOCAL_SCORE_ALGORITHM.id}@${VOCAL_SCORE_ALGORITHM.version}`,
    profile: options.profile ?? 'beginner',
    mode: options.mode ?? 'melody',
    pitchReference: options.pitchReference ?? 'absolute',
    octaveInvariant: options.octaveInvariant ?? true,
    ...(options.context ?? {}),
  };
  return hashConfig(o);
}

function toleranceAt(m: ReferenceMelody, t: number, base: number): { tol: number; ornament: boolean; flexible: boolean } {
  let tol = base;
  let ornament = false;
  let flexible = false;
  for (const r of m.regions) {
    if (t < r.start || t >= r.end) continue;
    if (r.kind === 'ornament') {
      ornament = true;
      tol = Math.max(tol, r.toleranceCents ?? base * 2);
    } else if (r.toleranceCents) tol = r.toleranceCents;
    if (r.kind === 'flexible-timing') flexible = true;
  }
  return { tol, ornament, flexible };
}

export function scoreVocalPerformance(
  reference: ReferenceMelody,
  performance: VocalFrame[],
  options: VocalScoreOptions = {},
): VocalScoreResult {
  const profileName = options.profile ?? 'beginner';
  const P = TOLERANCE_PROFILES[profileName];
  const minConf = options.minConfidence ?? 0.7;
  const octaveInvariant = options.octaveInvariant ?? true;
  const relative = (options.pitchReference ?? 'absolute') === 'relative';
  const configHash = vocalScoreConfigHash(options);
  const perf = performance
    .filter((f) => f.hz !== null && f.hz > 0 && f.confidence >= minConf && !f.contaminated)
    .sort((a, b) => a.time - b.time);
  const voicedAll = performance.filter((f) => f.hz !== null && f.confidence >= minConf);
  const phrases = phrasesOf(reference);

  const phraseScores: PhraseScore[] = [];
  const findings: Finding[] = [];
  let refVoicedTotal = 0;
  let completedTotal = 0;
  const absHits: number[] = [];
  const relHits: number[] = [];

  phrases.forEach((ph, index) => {
    const refPts: Array<DtwPoint & { tol: number; ornament: boolean }> = [];
    for (let i = Math.floor(ph.start / reference.hop); i < Math.ceil(ph.end / reference.hop) && i < reference.hz.length; i++) {
      const hz = reference.hz[i];
      if (hz == null || (reference.confidence[i] ?? 1) < 0.5) continue;
      const t = i * reference.hop;
      const { tol, ornament } = toleranceAt(reference, t, P.pitchCents);
      refPts.push({ time: t, value: toCents(hz), tol, ornament });
    }
    if (refPts.length < 5) return;
    refVoicedTotal += refPts.length;
    const refStart = refPts[0]!.time;
    const flexibleStart = toleranceAt(reference, refStart, P.pitchCents).flexible;
    const window = perf.filter((f) => f.time >= ph.start - Math.max(P.bandSeconds, 1) && f.time <= ph.end + P.bandSeconds);
    const blank: PhraseScore = {
      index, start: ph.start, end: ph.end, completion: 0, absoluteAccuracy: null, relativeAccuracy: null, meanOffsetCents: null,
      startErrorCents: null, onsetErrorMs: null, directionAgreement: null, intervalErrorCents: null, stabilityCents: null,
    };
    if (window.length < 3) {
      phraseScores.push(blank);
      findings.push({ kind: 'incomplete', phraseIndex: index, start: ph.start, end: ph.end, magnitude: 1, confidence: 1, evidence: { completion: 0 } });
      return;
    }

    // Timing: first sustained voicing (3 consecutive frames) near the phrase start.
    let onset: number | null = null;
    for (let k = 0; k + 2 < window.length; k++) {
      if (window[k]!.time < refStart - 1) continue;
      if (window[k]!.time > refStart + 1) break;
      if (window[k + 2]!.time - window[k]!.time < 0.06) {
        onset = window[k]!.time;
        break;
      }
    }
    const onsetOffset = onset === null ? 0 : Math.max(-P.bandSeconds, Math.min(P.bandSeconds, onset - refStart));

    // Completion: reference frames with learner voicing near the (onset-shifted) time.
    const perfTimes = window.map((f) => f.time);
    const hasVoiceNear = (t: number) => {
      let lo = 0;
      let hi = perfTimes.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (perfTimes[mid]! < t - 0.05) lo = mid + 1;
        else hi = mid;
      }
      return Math.abs(perfTimes[lo]! - t) <= 0.05;
    };
    const completed = refPts.map((r) => hasVoiceNear(r.time + onsetOffset));
    const completion = completed.filter(Boolean).length / refPts.length;
    completedTotal += completed.filter(Boolean).length;

    // Octave fold: global per-phrase octave offset.
    const perfPts: DtwPoint[] = window.map((f) => ({ time: f.time - onsetOffset, value: toCents(f.hz!) }));
    const roughDiffs = perfPts.map((p) => {
      const r = refPts.reduce((best, x) => (Math.abs(x.time - p.time) < Math.abs(best.time - p.time) ? x : best));
      return p.value - r.value;
    });
    const k = octaveInvariant ? Math.round(median(roughDiffs) / 1200) : 0;
    for (const p of perfPts) p.value -= k * 1200;

    const dtw = constrainedDtw(refPts, perfPts, P.bandSeconds, (a, b) => Math.min(600, Math.abs(a - b)));
    const errByRef: Array<number | null> = refPts.map(() => null);
    const perfByRef: Array<number | null> = refPts.map(() => null);
    if (dtw) {
      for (const [i, j] of dtw.path) {
        if (!completed[i]) continue;
        const e = perfPts[j]!.value - refPts[i]!.value;
        if (errByRef[i] === null || Math.abs(e) < Math.abs(errByRef[i]!)) {
          errByRef[i] = e;
          perfByRef[i] = perfPts[j]!.value;
        }
      }
    }
    const errs = errByRef.filter((e): e is number => e !== null);
    const meanOffset = errs.length ? median(errs) : null;
    let absIn = 0;
    let relIn = 0;
    errByRef.forEach((e, i) => {
      if (e === null) return;
      const tol = refPts[i]!.tol;
      if (Math.abs(e) <= tol) absIn++;
      if (meanOffset !== null && Math.abs(e - meanOffset) <= tol) relIn++;
    });
    const absoluteAccuracy = errs.length ? absIn / errs.length : null;
    const relativeAccuracy = errs.length ? relIn / errs.length : null;
    errs.forEach((e) => absHits.push(Math.abs(e)));
    if (meanOffset !== null) errs.forEach((e) => relHits.push(Math.abs(e - meanOffset)));

    // Starting note: first 250 ms of the phrase vs the learner's first 250 ms.
    let startErrorCents: number | null = null;
    if (onset !== null) {
      const refHead = refPts.filter((r) => r.time < refStart + 0.25).map((r) => r.value);
      const perfHead = perfPts.filter((p) => p.time >= refStart && p.time < refStart + 0.25).map((p) => p.value);
      if (refHead.length >= 3 && perfHead.length >= 3) startErrorCents = median(perfHead) - median(refHead);
    }

    // Melodic direction over 150 ms windows where the reference moves ≥ 80 cents.
    let agree = 0;
    let total = 0;
    const step = Math.max(1, Math.round(0.15 / reference.hop));
    for (let i = 0; i + step < refPts.length; i += step) {
      const a = perfByRef[i];
      const b = perfByRef[i + step];
      if (a == null || b == null || refPts[i + step]!.time - refPts[i]!.time > 0.3) continue;
      const rs = refPts[i + step]!.value - refPts[i]!.value;
      if (Math.abs(rs) < 80) continue;
      total++;
      const ps = b - a;
      if (Math.sign(ps) === Math.sign(rs) && Math.abs(ps) >= 0.3 * Math.abs(rs)) agree++;
    }
    const directionAgreement = total >= 2 ? agree / total : null;

    // Stable reference segments (≥ 0.4 s within ±30 cents, not ornaments) → notes.
    const segments: Array<{ from: number; to: number; refMedian: number }> = [];
    let s0 = 0;
    for (let i = 1; i <= refPts.length; i++) {
      const breakHere =
        i === refPts.length ||
        Math.abs(refPts[i]!.value - refPts[s0]!.value) > 30 ||
        refPts[i]!.time - refPts[i - 1]!.time > 0.05 ||
        refPts[i]!.ornament;
      if (breakHere) {
        if (refPts[i - 1]!.time - refPts[s0]!.time >= 0.4 && !refPts[s0]!.ornament) {
          segments.push({ from: s0, to: i - 1, refMedian: median(refPts.slice(s0, i).map((r) => r.value)) });
        }
        s0 = i;
      }
    }
    const stds: number[] = [];
    const segPerfMedians: Array<number | null> = [];
    for (const seg of segments) {
      const e: number[] = [];
      for (let i = seg.from; i <= seg.to; i++) if (errByRef[i] !== null) e.push(errByRef[i]!);
      segPerfMedians.push(e.length >= 5 ? seg.refMedian + median(e) : null);
      if (e.length >= 10) {
        const mu = e.reduce((a, b) => a + b, 0) / e.length;
        stds.push(Math.sqrt(e.reduce((a, b) => a + (b - mu) ** 2, 0) / e.length));
        // Reached the target but did not stay there.
        const firstIn = e.findIndex((x) => Math.abs(x) <= P.pitchCents);
        if (firstIn >= 0) {
          const after = e.slice(firstIn);
          const held = after.filter((x) => Math.abs(x) <= P.pitchCents).length / after.length;
          if (held < 0.5 && after.length >= 10) {
            findings.push({
              kind: 'not-sustained', phraseIndex: index, start: refPts[seg.from]!.time, end: refPts[seg.to]!.time,
              magnitude: 1 - held, confidence: clamp01(after.length / 40), evidence: { heldFraction: held },
            });
          }
        }
      }
    }
    const stabilityCents = stds.length ? stds.reduce((a, b) => a + b, 0) / stds.length : null;
    const ivErr: number[] = [];
    for (let i = 1; i < segments.length; i++) {
      const a = segPerfMedians[i - 1];
      const b = segPerfMedians[i];
      if (a == null || b == null) continue;
      ivErr.push(Math.abs(b - a - (segments[i]!.refMedian - segments[i - 1]!.refMedian)));
    }
    const intervalErrorCents = ivErr.length ? ivErr.reduce((a, b) => a + b, 0) / ivErr.length : null;
    const onsetErrorMs = onset === null ? null : (onset - refStart) * 1000;

    phraseScores.push({
      index, start: ph.start, end: ph.end, completion, absoluteAccuracy, relativeAccuracy, meanOffsetCents: meanOffset,
      startErrorCents, onsetErrorMs, directionAgreement, intervalErrorCents, stabilityCents,
    });

    // Findings (only with measured evidence).
    if (completion < 0.6) {
      findings.push({ kind: 'incomplete', phraseIndex: index, start: ph.start, end: ph.end, magnitude: 1 - completion, confidence: 1, evidence: { completion } });
    }
    if (startErrorCents !== null && Math.abs(startErrorCents) > P.startCents) {
      findings.push({
        kind: startErrorCents < 0 ? 'start-low' : 'start-high', phraseIndex: index, start: refStart, end: refStart + 0.25,
        magnitude: Math.abs(startErrorCents), confidence: 0.8, evidence: { startErrorCents },
      });
    }
    if (meanOffset !== null && !relative && Math.abs(meanOffset) > P.pitchCents * 0.75 && errs.length >= 20) {
      findings.push({
        kind: meanOffset < 0 ? 'flat' : 'sharp', phraseIndex: index, start: ph.start, end: ph.end,
        magnitude: Math.abs(meanOffset), confidence: clamp01(errs.length / 60), evidence: { meanOffsetCents: meanOffset },
      });
    }
    // Flat contour: the reference rises/falls ≥ 200 cents but the learner moves < 60 cents.
    const refVals = refPts.filter((_, i) => perfByRef[i] != null).map((r) => r.value);
    const perfVals = perfByRef.filter((v): v is number => v != null);
    if (refVals.length >= 20) {
      const refSpan = Math.max(...refVals) - Math.min(...refVals);
      const perfSpan = Math.max(...perfVals) - Math.min(...perfVals);
      if (refSpan >= 200 && perfSpan < 60) {
        findings.push({ kind: 'flat-contour', phraseIndex: index, start: ph.start, end: ph.end, magnitude: refSpan - perfSpan, confidence: 0.9, evidence: { refSpanCents: refSpan, perfSpanCents: perfSpan } });
      }
    }
    if (onsetErrorMs !== null && !flexibleStart && Math.abs(onsetErrorMs) > P.timingMs) {
      findings.push({
        kind: onsetErrorMs < 0 ? 'early' : 'late', phraseIndex: index, start: Math.min(refStart, onset!), end: Math.max(refStart, onset!),
        magnitude: Math.abs(onsetErrorMs), confidence: 0.85, evidence: { onsetErrorMs },
      });
    }
    if (stabilityCents !== null && stabilityCents > P.stabilityCents * 1.5) {
      findings.push({ kind: 'unstable', phraseIndex: index, start: ph.start, end: ph.end, magnitude: stabilityCents, confidence: 0.7, evidence: { stabilityCents } });
    }
  });

  const coverage = refVoicedTotal ? completedTotal / refVoicedTotal : 0;
  const reasons: ScoreInsufficientReason[] = [];
  if (refVoicedTotal === 0) reasons.push('no-reference');
  const voicedSeconds = perf.length >= 2 ? perf.length * medianFrameStep(perf) : 0;
  if (refVoicedTotal > 0 && coverage < P.minCoverage) reasons.push('insufficient-coverage');
  if (voicedSeconds < 1) reasons.push('too-little-voicing');
  const contaminatedFraction = voicedAll.length ? voicedAll.filter((f) => f.contaminated).length / voicedAll.length : 0;
  // Leakage explains the other symptoms, so it is reported first.
  if (contaminatedFraction > 0.3) reasons.unshift('reference-leakage');
  if ((options.mode ?? 'melody') === 'lyrics') {
    const shaped = perf.filter((f) => f.centroidRatio != null);
    const humLike = shaped.filter((f) => f.centroidRatio! < 2.2).length;
    if (shaped.length >= 20 && humLike / shaped.length > 0.7) reasons.push('humming-suspected');
  }

  const meanOf = (xs: Array<number | null>) => {
    const v = xs.filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const pitch = meanOf(phraseScores.map((p) => (relative ? p.relativeAccuracy : p.absoluteAccuracy)));
  const startAbs = meanOf(phraseScores.map((p) => (p.startErrorCents === null ? null : Math.abs(p.startErrorCents))));
  const onsetAbs = meanOf(phraseScores.map((p) => (p.onsetErrorMs === null ? null : Math.abs(p.onsetErrorMs))));
  const stability = meanOf(phraseScores.map((p) => p.stabilityCents));
  const dimensions: Record<string, number | null> = {
    pitchAccuracy: pitch,
    absoluteAccuracy: meanOf(phraseScores.map((p) => p.absoluteAccuracy)),
    relativeAccuracy: meanOf(phraseScores.map((p) => p.relativeAccuracy)),
    startNote: startAbs === null ? null : clamp01(1 - startAbs / (3 * P.startCents)),
    direction: meanOf(phraseScores.map((p) => p.directionAgreement)),
    stability: stability === null ? null : clamp01(1 - stability / (3 * P.stabilityCents)),
    timing: onsetAbs === null ? null : clamp01(1 - onsetAbs / (3 * P.timingMs)),
    completion: meanOf(phraseScores.map((p) => p.completion)),
    medianAbsCents: absHits.length ? median(absHits) : null,
    medianRelativeCents: relHits.length ? median(relHits) : null,
    meanOnsetErrorMs: onsetAbs,
    intervalErrorCents: meanOf(phraseScores.map((p) => p.intervalErrorCents)),
  };

  let overall: number | null = null;
  if (!reasons.length) {
    const weights: Array<[string, number]> = [
      ['pitchAccuracy', 0.4], ['startNote', 0.1], ['direction', 0.1], ['stability', 0.1], ['timing', 0.15], ['completion', 0.15],
    ];
    let wsum = 0;
    let acc = 0;
    for (const [k, w] of weights) {
      const v = dimensions[k];
      if (v === null || v === undefined) continue;
      acc += v * w;
      wsum += w;
    }
    overall = wsum ? Math.round((1000 * acc) / wsum) / 10 : null;
  }

  findings.sort((a, b) => b.confidence * severity(b) - a.confidence * severity(a));
  return {
    algorithm: VOCAL_SCORE_ALGORITHM,
    status: reasons.length ? 'insufficient-evidence' : 'scored',
    reasons,
    overall,
    dimensions,
    coverage,
    phrases: phraseScores,
    findings,
    profile: profileName,
    configHash,
  };
}

function medianFrameStep(frames: VocalFrame[]): number {
  const d: number[] = [];
  for (let i = 1; i < frames.length; i++) {
    const g = frames[i]!.time - frames[i - 1]!.time;
    if (g > 0 && g < 0.1) d.push(g);
  }
  return d.length ? median(d) : 0;
}

function severity(f: Finding): number {
  switch (f.kind) {
    case 'incomplete':
      return 3 * f.magnitude;
    case 'flat-contour':
      return 2.5;
    case 'start-low':
    case 'start-high':
      return 1 + f.magnitude / 200;
    case 'flat':
    case 'sharp':
      return 1 + f.magnitude / 150;
    case 'early':
    case 'late':
      return 1 + f.magnitude / 400;
    case 'not-sustained':
      return 1.2;
    case 'unstable':
      return 1 + f.magnitude / 100;
  }
}
