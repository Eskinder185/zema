import { estimateReportedLatency } from '@zema/audio-engine';
import type { MicrophoneTrackInfo } from '@zema/audio-engine';
import { usePreferences } from '../../app/store';

export interface LatencyInfo {
  seconds: number;
  source: 'calibrated' | 'browser-reported' | 'assumed';
}

/**
 * Round-trip delay used to align microphone frames with what was played.
 * Calibrated value (same device) → browser-reported → conservative default.
 */
export function currentLatency(ctx: AudioContext | null, track: MicrophoneTrackInfo | null): LatencyInfo {
  const { calibratedLatencyMs, calibratedDeviceLabel } = usePreferences.getState();
  if (calibratedLatencyMs != null && (!calibratedDeviceLabel || calibratedDeviceLabel === track?.label)) {
    return { seconds: calibratedLatencyMs / 1000, source: 'calibrated' };
  }
  const reported = estimateReportedLatency(ctx, track?.reportedLatency);
  if (reported.totalMs != null) return { seconds: reported.totalMs / 1000, source: 'browser-reported' };
  return { seconds: 0.08, source: 'assumed' };
}
