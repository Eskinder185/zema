/**
 * Rolling noise-floor estimate: the 10th percentile of block RMS (dBFS) over a
 * time window (default 3 s). Used for adaptive voicing and onset thresholds.
 */
export class NoiseFloorTracker {
  private readonly window: Array<{ t: number; db: number }> = [];

  constructor(
    private readonly windowSeconds = 3,
    private readonly percentile = 10,
  ) {}

  push(db: number, time: number): number {
    this.window.push({ t: time, db });
    while (this.window.length > 1 && time - this.window[0]!.t > this.windowSeconds) this.window.shift();
    return this.value();
  }

  value(): number {
    if (this.window.length === 0) return -120;
    const sorted = this.window.map((x) => x.db).sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((this.percentile / 100) * sorted.length))]!;
  }

  reset(): void {
    this.window.length = 0;
  }
}

/** True when a block is silence relative to the tracked floor. */
export function isSilent(rmsDbfs: number, noiseFloorDbfs: number, marginDb = 6, absoluteDbfs = -70): boolean {
  return rmsDbfs < Math.max(absoluteDbfs, noiseFloorDbfs + marginDb);
}
