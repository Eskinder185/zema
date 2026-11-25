/**
 * Constrained dynamic time warping between two time-stamped sequences with a
 * Sakoe–Chiba band expressed in seconds. Used to align pitch contours within a
 * phrase; timing is scored separately so warping cannot hide rhythm errors.
 */

export interface DtwPoint {
  time: number;
  value: number;
}

export interface DtwResult {
  /** Pairs of indices (reference i, performance j). */
  path: Array<[number, number]>;
  /** Mean cost along the path. */
  meanCost: number;
}

export function constrainedDtw(
  ref: DtwPoint[],
  perf: DtwPoint[],
  bandSeconds: number,
  cost: (a: number, b: number) => number = (a, b) => Math.abs(a - b),
): DtwResult | null {
  const n = ref.length;
  const m = perf.length;
  if (!n || !m) return null;
  const INF = Number.POSITIVE_INFINITY;
  const D = new Float64Array((n + 1) * (m + 1)).fill(INF);
  const at = (i: number, j: number) => i * (m + 1) + j;
  // Open begin (subsequence DTW): the reference may start anywhere in the
  // performance window, so voicing before the phrase never blocks alignment.
  for (let j = 0; j <= m; j++) D[at(0, j)] = 0;
  // Band limits per row (perf indices whose time is within ±band of ref time).
  let lo = 0;
  for (let i = 1; i <= n; i++) {
    const t = ref[i - 1]!.time;
    while (lo < m && perf[lo]!.time < t - bandSeconds) lo++;
    for (let j = Math.max(1, lo + 1); j <= m; j++) {
      const pt = perf[j - 1]!.time;
      if (pt > t + bandSeconds) break;
      const c = cost(ref[i - 1]!.value, perf[j - 1]!.value);
      const best = Math.min(D[at(i - 1, j - 1)]!, D[at(i - 1, j)]!, D[at(i, j - 1)]!);
      if (best < INF) D[at(i, j)] = c + best;
    }
  }
  // End at the best reachable cell in the last row (performance may be shorter).
  let endJ = -1;
  for (let j = m; j >= 1; j--) if (D[at(n, j)]! < INF && (endJ === -1 || D[at(n, j)]! < D[at(n, endJ)]!)) endJ = j;
  if (endJ === -1) return null;
  const path: Array<[number, number]> = [];
  let i = n;
  let j = endJ;
  while (i > 0 && j > 0) {
    path.push([i - 1, j - 1]);
    const diag = D[at(i - 1, j - 1)]!;
    const up = D[at(i - 1, j)]!;
    const left = D[at(i, j - 1)]!;
    if (diag <= up && diag <= left) {
      i--;
      j--;
    } else if (up <= left) i--;
    else j--;
  }
  path.reverse();
  return { path, meanCost: D[at(n, endJ)]! / path.length };
}
