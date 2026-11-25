/**
 * Reference-leakage detection: when the reference plays through speakers the
 * microphone hears it, and its pitch must not be scored as the learner's.
 * We compare the captured pitch contour with the *played* reference contour at
 * the measured round-trip lag; frames whose pitch matches the reference while
 * the learner's own voicing cannot be separated are flagged as contaminated.
 *
 * This is a conservative heuristic (flags rather than separates). Assessment
 * mode with headphones or listen-then-sing avoids leakage entirely.
 */

export interface ContourPoint {
  time: number;
  hz: number | null;
}

export interface LeakageReport {
  /** Fraction of voiced captured frames that coincide with the played reference within tolerance. */
  matchRatio: number;
  /** Pearson correlation of captured RMS envelope with the played reference envelope (−1..1), if provided. */
  envelopeCorrelation: number | null;
  suspected: boolean;
}

export function envelopeCorrelation(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 10) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i]!;
    mb += b[i]!;
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : null;
}

/**
 * `played` = reference contour actually audible at those times (after transposition
 * and with the output latency applied); `captured` = microphone contour (same timebase).
 */
export function detectLeakage(
  captured: ContourPoint[],
  played: ContourPoint[],
  options: { toleranceCents?: number; maxGapSeconds?: number; envelope?: { captured: number[]; played: number[] } } = {},
): LeakageReport {
  const tol = options.toleranceCents ?? 35;
  const gap = options.maxGapSeconds ?? 0.02;
  let voiced = 0;
  let matches = 0;
  let j = 0;
  for (const c of captured) {
    if (c.hz === null) continue;
    voiced++;
    while (j + 1 < played.length && played[j + 1]!.time <= c.time) j++;
    const p = played[j];
    if (!p || p.hz === null || Math.abs(p.time - c.time) > gap) continue;
    if (Math.abs(1200 * Math.log2(c.hz / p.hz)) <= tol) matches++;
  }
  const matchRatio = voiced ? matches / voiced : 0;
  const corr = options.envelope ? envelopeCorrelation(options.envelope.captured, options.envelope.played) : null;
  // Exact pitch coincidence on most frames is far tighter than human singing typically achieves.
  const suspected = (voiced >= 20 && matchRatio > 0.85) || (corr !== null && corr > 0.9 && matchRatio > 0.5);
  return { matchRatio, envelopeCorrelation: corr, suspected };
}
