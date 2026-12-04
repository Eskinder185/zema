import { AudioTimebase } from './clock';
import { toDbfs } from './dsp/level';
import { AudioEngineError, toAudioEngineError } from './errors';
import type { AudioFrame, CaptureProcessingOptions, LevelReading, MicrophoneState } from './types';
import { ANALYSIS_CAPTURE } from './types';

/** Must match FRAME_PROCESSOR_NAME in worklets/frame-processor.ts (not imported: worklet scope). */
const PROCESSOR_NAME = 'zema-frame-processor';

export interface MicrophoneSessionOptions {
  /** URL of the bundled frame-processor worklet module. */
  workletUrl: string;
  deviceId?: string;
  /** Samples per analysis block (default 2048 ≈ 43 ms at 48 kHz). */
  blockSize?: number;
  processing?: CaptureProcessingOptions;
  /** Analyser FFT size for spectrum/waveform visualisation. */
  analyserFftSize?: number;
  /** Analysis window and hop (samples) for the worker port (see connectAnalysis). */
  frameSize?: number;
  hopSize?: number;
  /**
   * Shared AudioContext (e.g. the practice transport's) so capture and playback
   * use one clock. A shared context is NOT closed by release().
   */
  context?: AudioContext;
  /** Injection points for tests and non-standard environments. */
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>;
  createAudioContext?: () => AudioContext;
  createWorkletNode?: (context: AudioContext, name: string, options: AudioWorkletNodeOptions) => AudioWorkletNode;
}

export interface MicrophoneTrackInfo {
  deviceId: string | undefined;
  label: string;
  sampleRate: number;
  /** Track-reported input latency (s) if the browser exposes it. */
  reportedLatency: number | undefined;
  channelCount: number | undefined;
}

type Events = {
  state: MicrophoneState;
  frame: AudioFrame;
  level: LevelReading;
  error: AudioEngineError;
};
type Listener<K extends keyof Events> = (payload: Events[K]) => void;

interface BlockMessage {
  type: 'block';
  frameIndex: number;
  sampleRate: number;
  samples: Float32Array;
  rms: number;
  peak: number;
  clippedSamples: number;
}

/**
 * Owns one microphone capture graph:
 *   MediaStream → MediaStreamAudioSourceNode → [AnalyserNode, AudioWorkletNode]
 * The worklet output is not routed to the speakers (no monitoring feedback).
 *
 * Lifecycle: idle → requesting → running ⇄ suspended/interrupted → ended | released | error.
 * `release()` is idempotent and frees tracks, nodes and the AudioContext.
 */
/**
 * `AudioContext.resume()` can stay pending indefinitely (no output device, autoplay policy). Wait only briefly: the
 * session then reports `suspended`, which the UI offers to resume, instead of looking hung.
 */
export async function resumeWithin(ctx: Pick<AudioContext, 'resume'>, timeoutMs = 3000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((done) => {
    timer = setTimeout(done, timeoutMs);
  });
  try {
    await Promise.race([ctx.resume(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class MicrophoneSession {
  private readonly options: MicrophoneSessionOptions;
  private listeners: { [K in keyof Events]: Set<Listener<K>> } = {
    state: new Set(),
    frame: new Set(),
    level: new Set(),
    error: new Set(),
  };
  private _state: MicrophoneState = 'idle';
  private _error: AudioEngineError | null = null;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private sink: GainNode | null = null;
  private _timebase: AudioTimebase | null = null;
  private cleanupFns: Array<() => void> = [];

  constructor(options: MicrophoneSessionOptions) {
    this.options = options;
  }

  get state(): MicrophoneState {
    return this._state;
  }
  get error(): AudioEngineError | null {
    return this._error;
  }
  get analyser(): AnalyserNode | null {
    return this.analyserNode;
  }
  get context(): AudioContext | null {
    return this.ctx;
  }
  get mediaStream(): MediaStream | null {
    return this.stream;
  }
  /** Timebase anchored at the first frame captured after start(). */
  get timebase(): AudioTimebase | null {
    return this._timebase;
  }

  get trackInfo(): MicrophoneTrackInfo | null {
    const track = this.stream?.getAudioTracks()[0];
    if (!track || !this.ctx) return null;
    const settings = track.getSettings() as MediaTrackSettings & { latency?: number };
    return {
      deviceId: settings.deviceId,
      label: track.label,
      sampleRate: this.ctx.sampleRate,
      reportedLatency: typeof settings.latency === 'number' ? settings.latency : undefined,
      channelCount: settings.channelCount,
    };
  }

  on<K extends keyof Events>(event: K, listener: Listener<K>): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  private emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    for (const l of this.listeners[event]) l(payload);
  }

  private setState(next: MicrophoneState): void {
    if (this._state === next) return;
    this._state = next;
    this.emit('state', next);
  }

  private fail(error: unknown): AudioEngineError {
    const err = toAudioEngineError(error);
    this._error = err;
    this.setState('error');
    this.emit('error', err);
    return err;
  }

  /** Must be called from a user gesture on iOS/Safari so the context can start. */
  async start(): Promise<void> {
    if (this._state === 'running' || this._state === 'requesting') return;
    if (this._state === 'released' || this._state === 'ended' || this._state === 'error') {
      throw new AudioEngineError('aborted', 'A released session cannot be restarted; create a new one.');
    }
    const md = this.options.mediaDevices ?? globalThis.navigator?.mediaDevices;
    if (!md?.getUserMedia) throw this.fail(new AudioEngineError('unsupported', 'getUserMedia is unavailable'));

    this.setState('requesting');
    const processing = this.options.processing ?? ANALYSIS_CAPTURE;
    try {
      this.stream = await md.getUserMedia({
        audio: {
          ...(this.options.deviceId ? { deviceId: { exact: this.options.deviceId } } : {}),
          channelCount: { ideal: 1 },
          echoCancellation: processing.echoCancellation,
          noiseSuppression: processing.noiseSuppression,
          autoGainControl: processing.autoGainControl,
        },
        video: false,
      });
      // release() may have been called while the permission prompt was open.
      if ((this._state as MicrophoneState) === 'released') {
        this.stopTracks();
        return;
      }
      this.ctx = this.options.context ?? this.options.createAudioContext?.() ?? new AudioContext({ latencyHint: 'interactive' });
      await this.ctx.audioWorklet.addModule(this.options.workletUrl);
      if (this.ctx.state === 'suspended') await resumeWithin(this.ctx);

      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = this.options.analyserFftSize ?? 2048;
      this.analyserNode.smoothingTimeConstant = 0.6;

      const nodeOptions: AudioWorkletNodeOptions = {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: {
          blockSize: this.options.blockSize ?? 2048,
          frameSize: this.options.frameSize ?? 2048,
          hopSize: this.options.hopSize ?? 512,
        },
      };
      this.worklet =
        this.options.createWorkletNode?.(this.ctx, PROCESSOR_NAME, nodeOptions) ??
        new AudioWorkletNode(this.ctx, PROCESSOR_NAME, nodeOptions);
      this.worklet.port.onmessage = (event: MessageEvent<BlockMessage>) => this.handleBlock(event.data);

      // Keep the worklet pulled by the graph without audible output.
      this.sink = this.ctx.createGain();
      this.sink.gain.value = 0;
      this.source.connect(this.analyserNode);
      this.source.connect(this.worklet);
      this.worklet.connect(this.sink);
      this.sink.connect(this.ctx.destination);

      this.attachLifecycleHandlers();
      this.setState(this.ctx.state === 'running' ? 'running' : 'suspended');
    } catch (error) {
      const err = this.fail(error);
      await this.teardown();
      throw err;
    }
  }

  private handleBlock(msg: BlockMessage): void {
    if (msg?.type !== 'block') return;
    if (!this._timebase) this._timebase = new AudioTimebase(msg.sampleRate, msg.frameIndex);
    const time = msg.frameIndex / msg.sampleRate;
    this.emit('frame', { frameIndex: msg.frameIndex, sampleRate: msg.sampleRate, samples: msg.samples });
    this.emit('level', {
      time,
      rms: msg.rms,
      peak: msg.peak,
      rmsDbfs: toDbfs(msg.rms),
      peakDbfs: toDbfs(msg.peak),
      clippedSamples: msg.clippedSamples,
    });
  }

  private attachLifecycleHandlers(): void {
    const ctx = this.ctx!;
    const onCtxState = () => {
      const s = ctx.state as AudioContextState | 'interrupted';
      if (this._state === 'released' || this._state === 'ended') return;
      if (s === 'running') this.setState('running');
      else if (s === 'interrupted') this.setState('interrupted');
      else if (s === 'suspended') this.setState('suspended');
    };
    ctx.addEventListener('statechange', onCtxState);
    this.cleanupFns.push(() => ctx.removeEventListener('statechange', onCtxState));

    for (const track of this.stream?.getAudioTracks() ?? []) {
      const onEnded = () => {
        // Device unplugged, permission revoked, or OS took the device.
        this.setState('ended');
        void this.teardown();
      };
      track.addEventListener('ended', onEnded);
      this.cleanupFns.push(() => track.removeEventListener('ended', onEnded));
    }
  }

  /**
   * Routes overlapping analysis windows from the worklet to `port` (the other
   * end typically belongs to the pitch Web Worker). Transfers ownership of `port`.
   */
  connectAnalysis(port: MessagePort): void {
    if (!this.worklet) throw new AudioEngineError('aborted', 'Microphone is not running');
    this.worklet.port.postMessage({ type: 'connect-analysis', port }, [port]);
  }

  /** Attempts to resume after suspension/interruption (call from a user gesture). */
  async resume(): Promise<void> {
    if (!this.ctx || this._state === 'released' || this._state === 'ended') return;
    try {
      await this.ctx.resume();
    } catch (error) {
      this.emit('error', new AudioEngineError('interrupted', 'Audio could not resume', error));
    }
  }

  private stopTracks(): void {
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
  }

  private async teardown(): Promise<void> {
    for (const fn of this.cleanupFns.splice(0)) fn();
    if (this.worklet) {
      this.worklet.port.onmessage = null;
      try {
        this.worklet.port.postMessage({ type: 'stop' });
      } catch {
        /* port already closed */
      }
    }
    for (const node of [this.source, this.analyserNode, this.worklet, this.sink]) {
      try {
        node?.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this.source = this.analyserNode = this.worklet = this.sink = null;
    this.stopTracks();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx !== this.options.context && ctx.state !== 'closed') {
      try {
        await ctx.close();
      } catch {
        /* closing twice is harmless */
      }
    }
  }

  /** Stops capture and frees every resource. Safe to call multiple times. */
  async release(): Promise<void> {
    if (this._state === 'released') return;
    this.setState('released');
    await this.teardown();
  }
}
