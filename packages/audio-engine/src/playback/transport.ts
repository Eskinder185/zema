/**
 * Shared transport on the AudioContext clock. Plays an AudioBuffer (reference
 * audio or synthesized guide) and exposes the playhead in *reference seconds*
 * so visual targets, lyrics and scoring all use one clock.
 *
 *   referenceTime(ctxTime) = offset + (ctxTime − startCtxTime) × speed
 *
 * `speed` is applied by playing a pre-rendered time-stretched buffer (pitch
 * preserved), so referenceTime advances `speed` × faster than the buffer clock.
 */

export interface TransportState {
  playing: boolean;
  /** Reference seconds at the moment of the last start/seek. */
  offset: number;
  startCtxTime: number;
  speed: number;
  loop: { start: number; end: number } | null;
}

export class Transport {
  private source: AudioBufferSourceNode | null = null;
  private readonly gain: GainNode;
  private state: TransportState = { playing: false, offset: 0, startCtxTime: 0, speed: 1, loop: null };
  private buffer: AudioBuffer | null = null;
  private onEnded: (() => void) | null = null;

  constructor(private readonly ctx: BaseAudioContext) {
    this.gain = ctx.createGain();
    this.gain.connect(ctx.destination);
  }

  /** `buffer` must already be rendered at `speed` (duration = reference duration / speed). */
  load(buffer: AudioBuffer, speed = 1): void {
    this.stop();
    this.buffer = buffer;
    this.state.speed = speed;
    this.state.offset = 0;
  }

  get duration(): number {
    return this.buffer ? this.buffer.duration * this.state.speed : 0;
  }

  get playing(): boolean {
    return this.state.playing;
  }

  setVolume(v: number): void {
    this.gain.gain.value = Math.max(0, Math.min(1, v));
  }

  setLoop(loop: { start: number; end: number } | null): void {
    this.state.loop = loop;
  }

  /** Reference seconds at a given context time. */
  referenceTime(ctxTime = this.ctx.currentTime): number {
    const s = this.state;
    if (!s.playing) return s.offset;
    let t = s.offset + Math.max(0, ctxTime - s.startCtxTime) * s.speed;
    if (s.loop && t >= s.loop.end) {
      const len = s.loop.end - s.loop.start;
      t = s.loop.start + ((t - s.loop.start) % len);
    }
    return t;
  }

  /** Context time at which a given reference time is (or was) played, ignoring loops. */
  contextTimeOf(referenceSeconds: number): number {
    return this.state.startCtxTime + (referenceSeconds - this.state.offset) / this.state.speed;
  }

  /** Starts playback at reference time `from`, `delay` seconds in the future (count-in). */
  play(from = this.state.offset, delay = 0.05, ended?: () => void): number {
    if (!this.buffer) throw new Error('Transport has no buffer loaded');
    this.stopSource();
    const when = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.gain);
    const loop = this.state.loop;
    if (loop) {
      src.loop = true;
      src.loopStart = loop.start / this.state.speed;
      src.loopEnd = loop.end / this.state.speed;
    }
    src.start(when, Math.max(0, from / this.state.speed));
    this.onEnded = ended ?? null;
    src.onended = () => {
      if (this.source === src) {
        this.state.offset = this.referenceTime();
        this.state.playing = false;
        this.source = null;
        this.onEnded?.();
      }
    };
    this.source = src;
    this.state = { ...this.state, playing: true, offset: from, startCtxTime: when };
    return when;
  }

  pause(): void {
    if (!this.state.playing) return;
    const t = this.referenceTime();
    this.stopSource();
    this.state = { ...this.state, playing: false, offset: t };
  }

  seek(referenceSeconds: number): void {
    const wasPlaying = this.state.playing;
    this.stopSource();
    this.state = { ...this.state, playing: false, offset: Math.max(0, Math.min(referenceSeconds, this.duration)) };
    if (wasPlaying) this.play(this.state.offset, 0.02, this.onEnded ?? undefined);
  }

  stop(): void {
    this.stopSource();
    this.state = { ...this.state, playing: false, offset: 0 };
  }

  private stopSource(): void {
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {
        /* not started */
      }
      this.source.disconnect();
      this.source = null;
    }
  }

  dispose(): void {
    this.stop();
    this.gain.disconnect();
  }
}
