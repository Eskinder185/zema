/**
 * Active round-trip latency calibration: a click train is scheduled on the
 * AudioContext clock, played through the speakers, captured by the microphone
 * and located with onset detection. Round trip = captured time − scheduled time.
 *
 * Requires an acoustic path (speakers, not headphones). With headphones the
 * user can instead tap along (manual calibration) — not implemented yet.
 */
import { detectOnsets } from './dsp/onset';
import type { LatencyCalibrationResult } from './latency';

export const CALIBRATION_ALGORITHM = { id: 'zema.latency-clicks', version: '1.0.0' } as const;

/** Renders a short band-limited click (decaying 2 kHz burst). */
export function renderClick(sampleRate: number, durationS = 0.012): Float32Array {
  const n = Math.round(sampleRate * durationS);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * 2000 * i) / sampleRate) * Math.exp(-i / (n / 5)) * 0.9;
  return out;
}

export interface ClickPlan {
  /** Context times at which each click starts. */
  times: number[];
  intervalSeconds: number;
}

export function planClicks(startTime: number, count: number, intervalSeconds: number): ClickPlan {
  return { times: Array.from({ length: count }, (_, i) => startTime + i * intervalSeconds), intervalSeconds };
}

/**
 * Pure analysis step (unit-tested): given the captured mono signal starting at
 * `captureStartTime` (context seconds) and the scheduled click times, return
 * the median round-trip delay. Each click is matched to the first onset within
 * [scheduled, scheduled + maxLatency].
 */
export function analyseCalibration(
  captured: Float32Array,
  sampleRate: number,
  captureStartTime: number,
  plan: ClickPlan,
  maxLatencySeconds = 0.5,
): LatencyCalibrationResult | null {
  const onsets = detectOnsets(captured, { sampleRate, hopSize: 128, frameSize: 512, minInterOnsetSeconds: 0.08, multiplier: 2, delta: 0.15 });
  const delays: number[] = [];
  for (const scheduled of plan.times) {
    const candidate = onsets.find((o) => {
      const t = captureStartTime + o.time;
      return t >= scheduled && t <= scheduled + maxLatencySeconds;
    });
    if (candidate) delays.push(captureStartTime + candidate.time - scheduled);
  }
  if (delays.length < Math.max(3, Math.ceil(plan.times.length / 2))) return null;
  const sorted = [...delays].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const mean = delays.reduce((a, b) => a + b, 0) / delays.length;
  const jitter = Math.sqrt(delays.reduce((a, b) => a + (b - mean) ** 2, 0) / delays.length);
  return {
    roundTripMs: median * 1000,
    jitterMs: jitter * 1000,
    clicksDetected: delays.length,
    clicksPlayed: plan.times.length,
    measuredAt: new Date().toISOString(),
  };
}
