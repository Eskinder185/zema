import { useCallback, useEffect, useRef, useState } from 'react';
import frameProcessorUrl from '@zema/audio-engine/worklets/frame-processor?worker&url';
import { MicrophoneSession, resumeWithin, toAudioEngineError } from '@zema/audio-engine';
import type { AudioEngineError, AudioFrame, MicrophoneState, MicrophoneTrackInfo, PitchWorkerFrameMessage, TrackedFrame } from '@zema/audio-engine';
import type { MeterSample } from '@zema/ui';
import { acquireAudioContext, releaseAudioContext } from './sharedContext';

export type TrackedListener = (frame: TrackedFrame) => void;
export type BlockListener = (frame: AudioFrame) => void;

/**
 * Microphone + off-main-thread pitch tracking. The AudioWorklet streams
 * overlapping windows through a MessageChannel directly into the pitch Web
 * Worker; the UI thread only receives finished TrackedFrames.
 */
export function useLiveTracker(deviceId: string | null) {
  const sessionRef = useRef<MicrophoneSession | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const listeners = useRef(new Set<TrackedListener>());
  const blockListeners = useRef(new Set<BlockListener>());
  const latest = useRef<TrackedFrame | null>(null);
  const meter = useRef<MeterSample | null>(null);
  const procMs = useRef<number[]>([]);
  const [state, setState] = useState<MicrophoneState>('idle');
  const [error, setError] = useState<AudioEngineError | null>(null);
  const [trackInfo, setTrackInfo] = useState<MicrophoneTrackInfo | null>(null);
  const [context, setContext] = useState<AudioContext | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [display, setDisplay] = useState<TrackedFrame | null>(null);

  const teardown = useCallback(async () => {
    workerRef.current?.postMessage({ type: 'close' });
    workerRef.current?.terminate();
    workerRef.current = null;
    const s = sessionRef.current;
    sessionRef.current = null;
    if (s) await s.release();
    if (ctxRef.current) {
      ctxRef.current = null;
      await releaseAudioContext();
    }
    latest.current = null;
    meter.current = null;
    setContext(null);
    setStream(null);
    setDisplay(null);
  }, []);

  const stop = useCallback(async () => {
    await teardown();
    setState((prev) => (prev === 'error' ? prev : 'idle'));
  }, [teardown]);

  const start = useCallback(async () => {
    await teardown();
    setError(null);
    let ctx: AudioContext;
    try {
      ctx = acquireAudioContext();
    } catch (e) {
      // No Web Audio (very old browser): show the "unsupported" message instead of an unhandled rejection.
      setError(toAudioEngineError(e));
      setState('error');
      return;
    }
    ctxRef.current = ctx;
    const session = new MicrophoneSession({ workletUrl: frameProcessorUrl, deviceId: deviceId ?? undefined, context: ctx, frameSize: 2048, hopSize: 512 });
    sessionRef.current = session;
    session.on('state', (s) => sessionRef.current === session && setState(s));
    session.on('error', (e) => sessionRef.current === session && setError(e));
    session.on('frame', (f) => {
      for (const l of blockListeners.current) l(f);
    });
    session.on('level', (l) => {
      meter.current = { rmsDbfs: l.rmsDbfs, peakDbfs: l.peakDbfs, clipping: l.clippedSamples > 0, time: l.time };
    });
    try {
      if (ctx.state === 'suspended') await resumeWithin(ctx);
      await session.start();
      if (sessionRef.current !== session) return;
      const worker = new Worker(new URL('@zema/audio-engine/workers/pitch-worker', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      const channel = new MessageChannel();
      worker.postMessage({ type: 'init', algorithm: 'mpm', minFrequency: 60, maxFrequency: 1100, port: channel.port2 }, [channel.port2]);
      session.connectAnalysis(channel.port1);
      let lastDisplay = 0;
      worker.onmessage = (e: MessageEvent<PitchWorkerFrameMessage>) => {
        if (e.data?.type !== 'frame') return;
        const f = e.data.frame;
        latest.current = f;
        procMs.current.push(e.data.processingMs);
        if (procMs.current.length > 200) procMs.current.shift();
        for (const l of listeners.current) l(f);
        if (f.time - lastDisplay > 0.066) {
          lastDisplay = f.time;
          setDisplay(f);
        }
      };
      setContext(ctx);
      setStream(session.mediaStream);
      setTrackInfo(session.trackInfo);
    } catch (e) {
      setError(toAudioEngineError(e));
      setState('error');
      await teardown();
    }
  }, [deviceId, teardown]);

  useEffect(() => {
    const onHide = () => void teardown();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      void teardown();
    };
  }, [teardown]);

  const subscribe = useCallback((fn: TrackedListener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  /** Raw, contiguous 2048-sample blocks stamped with the sample clock (for offline instrument analysis). */
  const subscribeBlocks = useCallback((fn: BlockListener) => {
    blockListeners.current.add(fn);
    return () => {
      blockListeners.current.delete(fn);
    };
  }, []);

  const readMeter = useCallback(() => meter.current, []);
  const processingStats = useCallback(() => {
    const v = [...procMs.current].sort((a, b) => a - b);
    return v.length ? { median: v[Math.floor(v.length / 2)]!, p95: v[Math.floor(v.length * 0.95)]! } : null;
  }, []);

  const running = state === 'running' || state === 'suspended' || state === 'interrupted';
  return { state, running, error, trackInfo, context, stream, frame: display, latest, start, stop, subscribe, subscribeBlocks, readMeter, processingStats };
}

export type LiveTracker = ReturnType<typeof useLiveTracker>;
