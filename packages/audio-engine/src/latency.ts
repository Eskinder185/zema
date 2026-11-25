/**
 * Latency model. Phase 1 reports what the browser exposes; Phase 2 adds an
 * active calibration (play a click train, detect it through the microphone)
 * implementing `LatencyCalibrator`.
 */

export interface LatencyEstimate {
  /** AudioContext.baseLatency (s): processing latency of the context. */
  baseLatency: number | null;
  /** AudioContext.outputLatency (s): output path incl. device/Bluetooth. */
  outputLatency: number | null;
  /** MediaTrackSettings.latency (s) for the input, when exposed. */
  inputLatency: number | null;
  /** Sum of available components in milliseconds. */
  totalMs: number | null;
  source: 'browser-reported' | 'calibrated';
  /** Output latency above 100 ms strongly suggests Bluetooth or heavy buffering. */
  highLatencySuspected: boolean;
}

export const HIGH_LATENCY_THRESHOLD_S = 0.1;

export function estimateReportedLatency(
  context: { baseLatency?: number; outputLatency?: number } | null,
  inputLatency?: number,
): LatencyEstimate {
  const base = typeof context?.baseLatency === 'number' ? context.baseLatency : null;
  const output = typeof context?.outputLatency === 'number' && context.outputLatency > 0 ? context.outputLatency : null;
  const input = typeof inputLatency === 'number' ? inputLatency : null;
  const parts = [base, output, input].filter((v): v is number => v !== null);
  return {
    baseLatency: base,
    outputLatency: output,
    inputLatency: input,
    totalMs: parts.length ? parts.reduce((a, b) => a + b, 0) * 1000 : null,
    source: 'browser-reported',
    highLatencySuspected: (output ?? 0) > HIGH_LATENCY_THRESHOLD_S,
  };
}

export interface LatencyCalibrationResult {
  roundTripMs: number;
  /** Standard deviation across detected clicks. */
  jitterMs: number;
  clicksDetected: number;
  clicksPlayed: number;
  measuredAt: string;
  deviceId?: string;
}

/** Implemented in Phase 2 (REQ AUD-LAT-002). */
export interface LatencyCalibrator {
  calibrate(options: { clicks: number; intervalSeconds: number; signal?: AbortSignal }): Promise<LatencyCalibrationResult>;
}
