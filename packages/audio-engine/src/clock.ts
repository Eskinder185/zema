import type { ContextSeconds, SessionSeconds } from './types';

/**
 * Converts between sample frames, AudioContext seconds and session seconds.
 * The sample clock is authoritative; see types.ts for the timebase contract.
 */
export class AudioTimebase {
  readonly sampleRate: number;
  /** AudioContext frame at which the session started. */
  readonly startFrame: number;

  constructor(sampleRate: number, startFrame = 0) {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
      throw new RangeError(`Invalid sample rate: ${sampleRate}`);
    }
    if (!Number.isFinite(startFrame) || startFrame < 0) {
      throw new RangeError(`Invalid start frame: ${startFrame}`);
    }
    this.sampleRate = sampleRate;
    this.startFrame = startFrame;
  }

  frameToContextSeconds(frame: number): ContextSeconds {
    return frame / this.sampleRate;
  }

  contextSecondsToFrame(seconds: ContextSeconds): number {
    return Math.round(seconds * this.sampleRate);
  }

  frameToSessionSeconds(frame: number): SessionSeconds {
    return (frame - this.startFrame) / this.sampleRate;
  }

  sessionSecondsToFrame(seconds: SessionSeconds): number {
    return this.startFrame + Math.round(seconds * this.sampleRate);
  }

  contextToSessionSeconds(seconds: ContextSeconds): SessionSeconds {
    return seconds - this.startFrame / this.sampleRate;
  }

  /** Session time of a block's centre (useful for windowed estimators). */
  blockCentreSessionSeconds(frameIndex: number, blockLength: number): SessionSeconds {
    return this.frameToSessionSeconds(frameIndex + blockLength / 2);
  }
}

/**
 * Maps AudioContext time to performance.now() for UI scheduling only, using
 * AudioContext.getOutputTimestamp() when available. Never use the result to
 * timestamp analysis data.
 */
export function contextTimeToPerformanceTime(
  context: Pick<AudioContext, 'currentTime' | 'getOutputTimestamp'>,
  contextTime: ContextSeconds,
  now: () => number = () => performance.now(),
): number {
  const ts = typeof context.getOutputTimestamp === 'function' ? context.getOutputTimestamp() : null;
  if (ts && typeof ts.contextTime === 'number' && typeof ts.performanceTime === 'number') {
    return ts.performanceTime + (contextTime - ts.contextTime) * 1000;
  }
  return now() + (contextTime - context.currentTime) * 1000;
}
