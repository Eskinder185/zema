/**
 * Core audio types shared by the ZEMA browser audio engine.
 *
 * TIMEBASE (see docs/AUDIO_ENGINE_SPEC.md §2):
 *  - The authoritative clock is the audio sample clock of the AudioContext.
 *  - `frameIndex` is the absolute index of the first sample of a block on the
 *    AudioContext sample clock (AudioWorkletGlobalScope.currentFrame).
 *  - Context time in seconds is `frameIndex / sampleRate` and is equivalent to
 *    `AudioContext.currentTime` for the same sample.
 *  - Session time is `(frameIndex - session.startFrame) / sampleRate`.
 *  - requestAnimationFrame / performance.now() are NEVER authoritative; they
 *    are only used to schedule drawing of already-timestamped data.
 */

/** Seconds on the AudioContext clock. */
export type ContextSeconds = number;
/** Seconds relative to the start of a practice session (session.startFrame). */
export type SessionSeconds = number;

export interface AudioFrame {
  /** Absolute sample index (AudioContext clock) of samples[0]. */
  frameIndex: number;
  /** Sample rate of the AudioContext that produced the frame (Hz). */
  sampleRate: number;
  /** Mono PCM samples in the range [-1, 1]. */
  samples: Float32Array;
}

export interface LevelReading {
  /** Context time of the start of the analysed block. */
  time: ContextSeconds;
  rms: number;
  peak: number;
  rmsDbfs: number;
  peakDbfs: number;
  /** Number of samples whose magnitude reached the clipping threshold. */
  clippedSamples: number;
}

export interface PitchEstimate {
  time: ContextSeconds;
  /** Fundamental frequency in Hz, or null when unvoiced / undetectable. */
  frequencyHz: number | null;
  /** 0..1 — algorithm-specific confidence (YIN: 1 - aperiodicity). */
  confidence: number;
  voiced: boolean;
}

export interface OnsetEvent {
  time: ContextSeconds;
  /** Detection function strength (algorithm-specific, normalised 0..1). */
  strength: number;
}

export interface BeatEvent {
  time: ContextSeconds;
  /** Beat position in the bar, 1-based, when a meter is known. */
  beatInBar?: number;
  confidence: number;
}

export type MicrophoneState =
  | 'idle'
  | 'requesting'
  | 'running'
  | 'suspended'
  | 'interrupted'
  | 'ended'
  | 'released'
  | 'error';

export interface AudioInputDevice {
  deviceId: string;
  groupId: string;
  label: string;
  isDefault: boolean;
  /** Heuristic from the device label only — never authoritative. */
  bluetoothSuspected: boolean;
}

export interface CaptureProcessingOptions {
  /** Voice processing alters pitch/dynamics; ZEMA disables it by default for analysis. */
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export const ANALYSIS_CAPTURE: CaptureProcessingOptions = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};
