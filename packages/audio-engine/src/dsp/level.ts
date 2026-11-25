/** Floor used instead of -Infinity so values stay serialisable and plottable. */
export const DBFS_FLOOR = -120;
/** |sample| at or above this is counted as clipped (≈ -0.01 dBFS). */
export const CLIP_THRESHOLD = 0.999;

export function toDbfs(amplitude: number): number {
  if (!(amplitude > 0)) return DBFS_FLOOR;
  return Math.max(DBFS_FLOOR, 20 * Math.log10(amplitude));
}

export interface BlockLevel {
  rms: number;
  peak: number;
  rmsDbfs: number;
  peakDbfs: number;
  clippedSamples: number;
}

export function computeBlockLevel(samples: ArrayLike<number>): BlockLevel {
  let sumSquares = 0;
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    const a = Math.abs(v);
    sumSquares += v * v;
    if (a > peak) peak = a;
    if (a >= CLIP_THRESHOLD) clipped++;
  }
  const rms = samples.length > 0 ? Math.sqrt(sumSquares / samples.length) : 0;
  return { rms, peak, rmsDbfs: toDbfs(rms), peakDbfs: toDbfs(peak), clippedSamples: clipped };
}

/**
 * Peak-hold meter ballistics (attack instantly, release at `releaseDbPerSecond`).
 * Pure function: returns the new displayed value given elapsed audio time.
 */
export function meterBallistics(
  previousDb: number,
  currentDb: number,
  elapsedSeconds: number,
  releaseDbPerSecond = 24,
): number {
  if (currentDb >= previousDb) return currentDb;
  return Math.max(currentDb, previousDb - releaseDbPerSecond * Math.max(0, elapsedSeconds));
}
