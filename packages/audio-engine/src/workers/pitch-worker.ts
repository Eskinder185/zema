/**
 * Dedicated Web Worker running the PitchTracker off the UI thread.
 *
 * Protocol (main → worker):
 *   { type: 'init', algorithm, minFrequency, maxFrequency, port }  // port: MessageChannel end from the worklet
 *   { type: 'reset' } | { type: 'close' }
 * Worker → main: { type: 'frame', frame: TrackedFrame, processingMs }
 *
 * Bundled by the app with `new Worker(new URL(...), { type: 'module' })`.
 */
import { PitchTracker } from '../pitch/tracker';
import type { PitchAlgorithm, TrackedFrame } from '../pitch/tracker';
import type { AnalysisWindowMessage } from '../worklets/frame-processor';

export interface PitchWorkerInit {
  type: 'init';
  algorithm?: PitchAlgorithm;
  minFrequency?: number;
  maxFrequency?: number;
  port: MessagePort;
}

export interface PitchWorkerFrameMessage {
  type: 'frame';
  frame: TrackedFrame;
  processingMs: number;
}

declare const self: {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  close(): void;
};

let tracker: PitchTracker | null = null;
let config: Omit<PitchWorkerInit, 'type' | 'port'> = {};
let windowPort: MessagePort | null = null;

function onWindow(event: MessageEvent<AnalysisWindowMessage>) {
  const msg = event.data;
  if (msg?.type !== 'window') return;
  if (!tracker || tracker === null) {
    tracker = new PitchTracker({ inputSampleRate: msg.sampleRate, ...config });
  }
  const t0 = performance.now();
  const frame = tracker.process(msg.samples, msg.frameIndex);
  const out: PitchWorkerFrameMessage = { type: 'frame', frame, processingMs: performance.now() - t0 };
  self.postMessage(out);
}

self.onmessage = (event: MessageEvent<PitchWorkerInit | { type: 'reset' | 'close' }>) => {
  const data = event.data;
  if (data.type === 'init') {
    config = { algorithm: data.algorithm, minFrequency: data.minFrequency, maxFrequency: data.maxFrequency };
    tracker = null;
    windowPort?.close();
    windowPort = data.port;
    windowPort.onmessage = onWindow;
  } else if (data.type === 'reset') {
    tracker?.reset();
  } else if (data.type === 'close') {
    windowPort?.close();
    windowPort = null;
    tracker = null;
    self.close();
  }
};
