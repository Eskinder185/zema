/**
 * One-to-one event matching and rhythm scoring plugin `zema.event-match@1.0.0`.
 *
 * Matching is a monotone dynamic program: each detected event can satisfy at
 * most ONE expected event and vice versa. Cost of a match is |Δt|; leaving an
 * event unmatched costs `tolerance`. Matches farther than the tolerance are
 * not allowed.
 */
import type { DetectedEvent, ExpectedEvent } from './events';

export const EVENT_MATCH_ALGORITHM = { id: 'zema.event-match', version: '1.0.0' } as const;

export interface EventPair {
  expectedIndex: number;
  detectedIndex: number;
  /** detected − expected, seconds (negative = early). */
  error: number;
}

export interface MatchResult {
  pairs: EventPair[];
  missed: number[];
  extra: number[];
}

export function matchEvents(
  expected: Array<Pick<ExpectedEvent, 'time'> & { flexible?: boolean }>,
  detected: Array<Pick<DetectedEvent, 'time'>>,
  toleranceSeconds: number,
  flexibleFactor = 2,
): MatchResult {
  const n = expected.length;
  const m = detected.length;
  const D = new Float64Array((n + 1) * (m + 1));
  // Choice matrix (0 = match, 1 = leave expected unmatched, 2 = leave detected unmatched): no float equality in backtracking.
  const C = new Uint8Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  const tolOf = (i: number) => toleranceSeconds * (expected[i]!.flexible ? flexibleFactor : 1);
  for (let i = 1; i <= n; i++) {
    D[at(i, 0)] = i * toleranceSeconds;
    C[at(i, 0)] = 1;
  }
  for (let j = 1; j <= m; j++) {
    D[at(0, j)] = j * toleranceSeconds;
    C[at(0, j)] = 2;
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const dt = Math.abs(detected[j - 1]!.time - expected[i - 1]!.time);
      let best = D[at(i - 1, j)]! + toleranceSeconds;
      let choice = 1;
      const skipDetected = D[at(i, j - 1)]! + toleranceSeconds;
      if (skipDetected < best) {
        best = skipDetected;
        choice = 2;
      }
      if (dt <= tolOf(i - 1)) {
        const matchCost = D[at(i - 1, j - 1)]! + dt;
        if (matchCost <= best) {
          best = matchCost;
          choice = 0;
        }
      }
      D[at(i, j)] = best;
      C[at(i, j)] = choice;
    }
  }
  const pairs: EventPair[] = [];
  const missed: number[] = [];
  const extra: number[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const choice = C[at(i, j)];
    if (choice === 0) {
      pairs.push({ expectedIndex: i - 1, detectedIndex: j - 1, error: detected[j - 1]!.time - expected[i - 1]!.time });
      i--;
      j--;
    } else if (choice === 1) {
      missed.push(i - 1);
      i--;
    } else {
      extra.push(j - 1);
      j--;
    }
  }
  return { pairs: pairs.reverse(), missed: missed.reverse(), extra: extra.reverse() };
}

export type RhythmProfileName = 'beginner' | 'intermediate' | 'advanced';
export const RHYTHM_PROFILES: Record<RhythmProfileName, { toleranceMs: number; minRecall: number }> = {
  beginner: { toleranceMs: 150, minRecall: 0.4 },
  intermediate: { toleranceMs: 100, minRecall: 0.5 },
  advanced: { toleranceMs: 60, minRecall: 0.6 },
};

export type EventFindingKind = 'early' | 'late' | 'missed' | 'extra' | 'speeding-up' | 'slowing-down' | 'accent-flat' | 'wrong-type' | 'out-of-tune';

export interface EventFinding {
  kind: EventFindingKind;
  magnitude: number;
  confidence: number;
  /** Time range on the timeline (seconds). */
  start: number;
  end: number;
  evidence: Record<string, number>;
}

export interface EventResult {
  expectedId: string;
  status: 'hit' | 'missed';
  errorMs: number | null;
  typeMatched: boolean | null;
  /** Cents error for pitched events when measured with confidence. */
  centsError: number | null;
}

export interface EventScore {
  algorithm: typeof EVENT_MATCH_ALGORITHM;
  status: 'scored' | 'insufficient-evidence';
  reasons: Array<'no-events-detected' | 'too-many-extra-events' | 'low-recall'>;
  overall: number | null;
  hits: number;
  missed: number;
  extra: number;
  precision: number;
  recall: number;
  medianAbsErrorMs: number | null;
  meanSignedErrorMs: number | null;
  /** Standard deviation of timing error after removing a linear drift (ms). */
  timingSpreadMs: number | null;
  /** Estimated tempo as a ratio of the expected tempo (1 = on tempo). */
  tempoRatio: number | null;
  patternCompletion: number;
  accentConsistency: number | null;
  typeAccuracy: number | null;
  noteAccuracy: number | null;
  results: EventResult[];
  extraTimes: number[];
  findings: EventFinding[];
  profile: RhythmProfileName;
  configHash: string;
}

export interface ScoreEventsOptions {
  profile?: RhythmProfileName;
  /** Also compare event types (only when detections carry a confident type). */
  checkTypes?: boolean;
  minTypeConfidence?: number;
  /** Cents tolerance for pitched events. */
  pitchToleranceCents?: number;
  /** Per-event target frequency (Hz) by expected id, for string instruments. */
  targetHz?: Record<string, number>;
  context?: Record<string, string | number | boolean>;
}

const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2;
};

function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function eventScoreConfigHash(options: ScoreEventsOptions): string {
  return fnv(
    JSON.stringify({
      a: `${EVENT_MATCH_ALGORITHM.id}@${EVENT_MATCH_ALGORITHM.version}`,
      p: options.profile ?? 'beginner',
      t: options.checkTypes ?? false,
      c: options.pitchToleranceCents ?? 0,
      x: options.context ?? {},
    }),
  );
}

export function scoreEvents(expected: ExpectedEvent[], detected: DetectedEvent[], options: ScoreEventsOptions = {}): EventScore {
  const profileName = options.profile ?? 'beginner';
  const profile = RHYTHM_PROFILES[profileName];
  const tol = profile.toleranceMs / 1000;
  const sorted = [...detected].sort((a, b) => a.time - b.time);
  const { pairs, missed, extra } = matchEvents(expected, sorted, tol);
  const hits = pairs.length;
  const precision = sorted.length ? hits / sorted.length : 0;
  const recall = expected.length ? hits / expected.length : 0;

  const errs = pairs.filter((p) => !expected[p.expectedIndex]!.flexible).map((p) => p.error);
  const medianAbs = errs.length ? median(errs.map(Math.abs)) * 1000 : null;
  const meanSigned = errs.length ? (errs.reduce((a, b) => a + b, 0) / errs.length) * 1000 : null;

  // Tempo & drift: linear fit of detected time against expected time.
  let tempoRatio: number | null = null;
  let spread: number | null = null;
  let drift = 0;
  if (pairs.length >= 4) {
    const xs = pairs.map((p) => expected[p.expectedIndex]!.time);
    const ys = pairs.map((p) => sorted[p.detectedIndex]!.time);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0;
    let den = 0;
    for (let i = 0; i < xs.length; i++) {
      num += (xs[i]! - mx) * (ys[i]! - my);
      den += (xs[i]! - mx) ** 2;
    }
    const slope = den > 0 ? num / den : 1;
    const intercept = my - slope * mx;
    tempoRatio = slope > 0 ? 1 / slope : null;
    drift = slope - 1;
    const res = xs.map((x, i) => ys[i]! - (slope * x + intercept));
    spread = Math.sqrt(res.reduce((a, b) => a + b * b, 0) / res.length) * 1000;
  }

  // Accent consistency (only when strengths are meaningful): accented events stronger than the median unaccented.
  let accentConsistency: number | null = null;
  const accented = pairs.filter((p) => expected[p.expectedIndex]!.accent);
  const plain = pairs.filter((p) => !expected[p.expectedIndex]!.accent);
  if (accented.length >= 2 && plain.length >= 2) {
    const base = median(plain.map((p) => sorted[p.detectedIndex]!.strength));
    accentConsistency = accented.filter((p) => sorted[p.detectedIndex]!.strength > base * 1.15).length / accented.length;
  }

  // Event types (virtual input always carries types; microphone only when calibrated and confident).
  const minTypeConf = options.minTypeConfidence ?? 0.7;
  let typeChecked = 0;
  let typeRight = 0;
  const typeMatched = new Map<number, boolean>();
  if (options.checkTypes) {
    for (const p of pairs) {
      const d = sorted[p.detectedIndex]!;
      const e = expected[p.expectedIndex]!;
      if (!d.type || (d.typeConfidence ?? 1) < minTypeConf) continue;
      typeChecked++;
      const ok = d.type === e.type || (e.alternatives ?? []).includes(d.type);
      if (ok) typeRight++;
      typeMatched.set(p.expectedIndex, ok);
    }
  }

  // Pitched events.
  const pitchTol = options.pitchToleranceCents ?? 30;
  const cents = new Map<number, number>();
  let pitchChecked = 0;
  let pitchRight = 0;
  if (options.targetHz) {
    for (const p of pairs) {
      const d = sorted[p.detectedIndex]!;
      const target = options.targetHz[expected[p.expectedIndex]!.id];
      if (!target || !d.pitchHz || (d.pitchConfidence ?? 0) < 0.8) continue;
      const c = 1200 * Math.log2(d.pitchHz / target);
      const folded = c - 1200 * Math.round(c / 1200);
      cents.set(p.expectedIndex, folded);
      pitchChecked++;
      if (Math.abs(folded) <= pitchTol) pitchRight++;
    }
  }

  const byExpected = new Map(pairs.map((p) => [p.expectedIndex, p] as const));
  const results: EventResult[] = expected.map((e, i) => {
    const p = byExpected.get(i);
    return {
      expectedId: e.id,
      status: p ? 'hit' : 'missed',
      errorMs: p ? p.error * 1000 : null,
      typeMatched: typeMatched.get(i) ?? null,
      centsError: cents.get(i) ?? null,
    };
  });

  const reasons: EventScore['reasons'] = [];
  if (!sorted.length) reasons.push('no-events-detected');
  else {
    if (sorted.length > expected.length * 3 && precision < 0.3) reasons.push('too-many-extra-events');
    if (recall < profile.minRecall) reasons.push('low-recall');
  }

  const findings: EventFinding[] = [];
  const span = (idx: number[], list: Array<{ time: number }>) => (idx.length ? { start: list[idx[0]!]!.time, end: list[idx[idx.length - 1]!]!.time } : { start: 0, end: 0 });
  if (meanSigned !== null && pairs.length >= 6 && Math.abs(meanSigned) > profile.toleranceMs * 0.35) {
    findings.push({
      kind: meanSigned < 0 ? 'early' : 'late',
      magnitude: Math.abs(meanSigned),
      confidence: Math.min(1, pairs.length / 16),
      start: expected[pairs[0]!.expectedIndex]!.time,
      end: expected[pairs[pairs.length - 1]!.expectedIndex]!.time,
      evidence: { meanSignedErrorMs: meanSigned, events: pairs.length },
    });
  }
  if (expected.length && missed.length / expected.length >= 0.25) {
    findings.push({ kind: 'missed', magnitude: missed.length, confidence: 1, ...span(missed, expected), evidence: { missed: missed.length, expected: expected.length } });
  }
  if (sorted.length && extra.length / sorted.length >= 0.2 && extra.length >= 3) {
    findings.push({ kind: 'extra', magnitude: extra.length, confidence: 0.8, ...span(extra, sorted), evidence: { extra: extra.length, detected: sorted.length } });
  }
  if (tempoRatio !== null && pairs.length >= 8 && Math.abs(drift) > 0.015) {
    findings.push({
      kind: drift < 0 ? 'speeding-up' : 'slowing-down',
      magnitude: Math.abs(drift) * 100,
      confidence: Math.min(1, pairs.length / 20),
      start: expected[pairs[0]!.expectedIndex]!.time,
      end: expected[pairs[pairs.length - 1]!.expectedIndex]!.time,
      evidence: { tempoRatio, driftPercent: drift * 100 },
    });
  }
  if (accentConsistency !== null && accentConsistency < 0.5) {
    findings.push({ kind: 'accent-flat', magnitude: 1 - accentConsistency, confidence: 0.6, start: 0, end: 0, evidence: { accentConsistency } });
  }
  if (typeChecked >= 4 && typeRight / typeChecked < 0.7) {
    findings.push({ kind: 'wrong-type', magnitude: 1 - typeRight / typeChecked, confidence: 0.8, start: 0, end: 0, evidence: { checked: typeChecked, right: typeRight } });
  }
  if (pitchChecked >= 3 && pitchRight / pitchChecked < 0.7) {
    findings.push({ kind: 'out-of-tune', magnitude: 1 - pitchRight / pitchChecked, confidence: 0.8, start: 0, end: 0, evidence: { checked: pitchChecked, right: pitchRight } });
  }
  findings.sort((a, b) => b.confidence * Math.min(10, b.magnitude) - a.confidence * Math.min(10, a.magnitude));

  let overall: number | null = null;
  if (!reasons.length) {
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    const timing = medianAbs === null ? 0 : Math.max(0, 1 - medianAbs / profile.toleranceMs);
    const parts = [f1 * 0.6, timing * 0.4];
    overall = Math.round(100 * (parts[0]! + parts[1]!) * 10) / 10;
  }

  return {
    algorithm: EVENT_MATCH_ALGORITHM,
    status: reasons.length ? 'insufficient-evidence' : 'scored',
    reasons,
    overall,
    hits,
    missed: missed.length,
    extra: extra.length,
    precision,
    recall,
    medianAbsErrorMs: medianAbs,
    meanSignedErrorMs: meanSigned,
    timingSpreadMs: spread,
    tempoRatio,
    patternCompletion: recall,
    accentConsistency,
    typeAccuracy: typeChecked ? typeRight / typeChecked : null,
    noteAccuracy: pitchChecked ? pitchRight / pitchChecked : null,
    results,
    extraTimes: extra.map((j) => sorted[j]!.time),
    findings,
    profile: profileName,
    configHash: eventScoreConfigHash(options),
  };
}
