/**
 * AudioWorklet processor.
 *  1. Collects render quanta into fixed-size level blocks posted to the main
 *     thread (cheap metering), stamped with the sample-clock frame index.
 *  2. Keeps a ring buffer of the last `frameSize` samples and, every `hopSize`
 *     samples, posts an analysis window to an optional analysis port (a
 *     MessageChannel port connected to the pitch Web Worker), so expensive DSP
 *     never runs on the UI thread or the audio thread.
 *
 * Loaded by the app with `?worker&url` so Vite bundles it as a standalone module.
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
  frameSize?: number;
  hopSize?: number;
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

export interface AnalysisWindowMessage {
  type: 'window';
  /** Sample-clock index of window[0]. */
  frameIndex: number;
  sampleRate: number;
  samples: Float32Array;
}

const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.floor(v)));

class ZemaFrameProcessor extends AudioWorkletProcessor {
  private readonly blockSize: number;
  private block: Float32Array;
  private writeIndex = 0;
  private blockStartFrame = 0;
  private running = true;

  private readonly frameSize: number;
  private readonly hopSize: number;
  private readonly ring: Float32Array;
  private ringWrite = 0;
  private ringFilled = 0;
  private sinceHop = 0;
  private analysisPort: MessagePort | null = null;

  constructor(options?: { processorOptions?: ProcessorOptions }) {
    super(options);
    const p = options?.processorOptions ?? {};
    this.blockSize = clampInt(p.blockSize ?? 2048, 128, 16384);
    this.block = new Float32Array(this.blockSize);
    this.frameSize = clampInt(p.frameSize ?? 2048, 256, 16384);
    this.hopSize = clampInt(p.hopSize ?? 512, 64, this.frameSize);
    this.ring = new Float32Array(this.frameSize);
    this.port.onmessage = (event: MessageEvent<{ type: string; port?: MessagePort }>) => {
      if (event.data?.type === 'stop') {
        this.running = false;
        this.analysisPort?.close();
        this.analysisPort = null;
      } else if (event.data?.type === 'connect-analysis' && event.data.port) {
        this.analysisPort = event.data.port;
      }
    };
  }

  process(inputs: Float32Array[][]): boolean {
    if (!this.running) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      const v = channel[i]!;
      if (this.writeIndex === 0) this.blockStartFrame = currentFrame + i;
      this.block[this.writeIndex++] = v;
      if (this.writeIndex === this.blockSize) this.flushBlock();

      this.ring[this.ringWrite] = v;
      this.ringWrite = (this.ringWrite + 1) % this.frameSize;
      if (this.ringFilled < this.frameSize) this.ringFilled++;
      if (++this.sinceHop >= this.hopSize) {
        this.sinceHop = 0;
        if (this.analysisPort && this.ringFilled === this.frameSize) this.flushWindow(currentFrame + i + 1);
      }
    }
    return true;
  }

  private flushWindow(endFrameExclusive: number): void {
    const out = new Float32Array(this.frameSize);
    const tail = this.frameSize - this.ringWrite;
    out.set(this.ring.subarray(this.ringWrite), 0);
    out.set(this.ring.subarray(0, this.ringWrite), tail);
    const message: AnalysisWindowMessage = {
      type: 'window',
      frameIndex: endFrameExclusive - this.frameSize,
      sampleRate,
      samples: out,
    };
    this.analysisPort!.postMessage(message, [out.buffer]);
  }

  private flushBlock(): void {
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
