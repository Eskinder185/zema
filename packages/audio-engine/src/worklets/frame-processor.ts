/**
 * AudioWorklet processor: collects 128-sample render quanta from the first
 * input channel into fixed-size analysis blocks and posts them to the main
 * thread, stamped with the authoritative sample-clock frame index.
 *
 * Loaded by the app with `?worker&url` so Vite bundles it as a standalone module.
 * Runs in AudioWorkletGlobalScope — no DOM, no imports.
 */

declare const currentFrame: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}

export const FRAME_PROCESSOR_NAME = 'zema-frame-processor';

interface ProcessorOptions {
  blockSize?: number;
}

export interface FrameBlockMessage {
  type: 'block';
  frameIndex: number;
  sampleRate: number;
  samples: Float32Array;
  rms: number;
  peak: number;
  clippedSamples: number;
}

class ZemaFrameProcessor extends AudioWorkletProcessor {
  private readonly blockSize: number;
  private block: Float32Array;
  private writeIndex = 0;
  private blockStartFrame = 0;
  private running = true;

  constructor(options?: { processorOptions?: ProcessorOptions }) {
    super(options);
    const requested = options?.processorOptions?.blockSize ?? 2048;
    this.blockSize = Math.max(128, Math.min(16384, Math.floor(requested)));
    this.block = new Float32Array(this.blockSize);
    this.port.onmessage = (event: MessageEvent<{ type: string }>) => {
      if (event.data?.type === 'stop') this.running = false;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    if (!this.running) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true; // input disconnected momentarily; keep alive
    for (let i = 0; i < channel.length; i++) {
      if (this.writeIndex === 0) this.blockStartFrame = currentFrame + i;
      this.block[this.writeIndex++] = channel[i]!;
      if (this.writeIndex === this.blockSize) this.flush();
    }
    return true;
  }

  private flush(): void {
    const samples = this.block;
    let sumSquares = 0;
    let peak = 0;
    let clipped = 0;
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i]!;
      const a = v < 0 ? -v : v;
      sumSquares += v * v;
      if (a > peak) peak = a;
      if (a >= 0.999) clipped++;
    }
    const message: FrameBlockMessage = {
      type: 'block',
      frameIndex: this.blockStartFrame,
      sampleRate,
      samples,
      rms: Math.sqrt(sumSquares / samples.length),
      peak,
      clippedSamples: clipped,
    };
    this.port.postMessage(message, [samples.buffer]);
    this.block = new Float32Array(this.blockSize);
    this.writeIndex = 0;
  }
}

registerProcessor(FRAME_PROCESSOR_NAME, ZemaFrameProcessor);
