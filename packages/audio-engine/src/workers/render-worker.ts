/**
 * Web Worker rendering practice versions (pitch shift + time stretch) off the
 * UI thread. Protocol: { id, channels: Float32Array[], sampleRate, semitones, speed }
 * → { id, channels } (buffers transferred both ways).
 */
import { renderPracticeVersion } from '../playback/wsola';

declare const self: { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

export interface RenderRequest {
  id: number;
  channels: Float32Array[];
  sampleRate: number;
  semitones: number;
  speed: number;
}

self.onmessage = (event: MessageEvent<RenderRequest>) => {
  const { id, channels, sampleRate, semitones, speed } = event.data;
  try {
    const out = channels.map((c) => renderPracticeVersion(c, sampleRate, semitones, speed));
    self.postMessage({ id, channels: out }, out.map((c) => c.buffer));
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
