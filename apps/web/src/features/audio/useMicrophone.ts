import { useCallback, useEffect, useRef, useState } from 'react';
import frameProcessorUrl from '@zema/audio-engine/worklets/frame-processor?worker&url';
import {
  MicrophoneSession,
  YinPitchEstimator,
  listAudioInputDevices,
  toAudioEngineError,
  watchDeviceChanges,
} from '@zema/audio-engine';
import type { AudioEngineError, AudioFrame, AudioInputDevice, LevelReading, MicrophoneState, MicrophoneTrackInfo } from '@zema/audio-engine';
import { nearestNote } from '@zema/music-engine';
import type { MeterSample } from '@zema/ui';

export interface LivePitch {
  frequencyHz: number;
  label: string;
  cents: number;
  confidence: number;
}

export type FrameListener = (frame: AudioFrame, level: LevelReading) => void;

/**
 * React binding for one MicrophoneSession. The session is released when the
 * component unmounts, when the page is hidden/unloaded, or on stop().
 */
export function useMicrophone(deviceId: string | null) {
  const sessionRef = useRef<MicrophoneSession | null>(null);
  const latestLevel = useRef<MeterSample | null>(null);
  const pendingFrame = useRef<AudioFrame | null>(null);
  const listeners = useRef(new Set<FrameListener>());
  const yinRef = useRef<YinPitchEstimator | null>(null);
  const lastPitchUpdate = useRef(0);

  const [state, setState] = useState<MicrophoneState>('idle');
  const [error, setError] = useState<AudioEngineError | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [trackInfo, setTrackInfo] = useState<MicrophoneTrackInfo | null>(null);
  const [context, setContext] = useState<AudioContext | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [pitch, setPitch] = useState<LivePitch | null>(null);

  const stop = useCallback(async () => {
    const s = sessionRef.current;
    sessionRef.current = null;
    latestLevel.current = null;
    setAnalyser(null);
    setContext(null);
    setStream(null);
    setPitch(null);
    if (s) await s.release();
    setState((prev) => (prev === 'error' ? prev : 'idle'));
  }, []);

  const start = useCallback(async () => {
    await stop();
    setError(null);
    const session = new MicrophoneSession({ workletUrl: frameProcessorUrl, deviceId: deviceId ?? undefined, blockSize: 2048 });
    sessionRef.current = session;
    session.on('state', (s) => {
      if (sessionRef.current === session) setState(s);
    });
    session.on('error', (e) => {
      if (sessionRef.current === session) setError(e);
    });
    session.on('frame', (frame) => {
      pendingFrame.current = frame;
    });
    session.on('level', (level) => {
      latestLevel.current = {
        rmsDbfs: level.rmsDbfs,
        peakDbfs: level.peakDbfs,
        clipping: level.clippedSamples > 0,
        time: level.time,
      };
      const frame = pendingFrame.current;
      if (!frame) return;
      for (const l of listeners.current) l(frame, level);
      // Live pitch readout, updated at most ~8×/s of audio time.
      if (level.time - lastPitchUpdate.current >= 0.12) {
        lastPitchUpdate.current = level.time;
        if (!yinRef.current || yinRef.current.sampleRate !== frame.sampleRate) {
          yinRef.current = new YinPitchEstimator({ sampleRate: frame.sampleRate, minFrequency: 60, maxFrequency: 1200 });
        }
        const est = yinRef.current.estimate(frame.samples);
        if (est.voiced && est.frequencyHz) {
          const note = nearestNote(est.frequencyHz);
          setPitch({ frequencyHz: est.frequencyHz, label: note.label, cents: note.cents, confidence: est.confidence });
        } else setPitch(null);
      }
    });
    try {
      await session.start();
      if (sessionRef.current !== session) return;
      setAnalyser(session.analyser);
      setContext(session.context);
      setStream(session.mediaStream);
      setTrackInfo(session.trackInfo);
    } catch (e) {
      if (sessionRef.current === session) {
        const failure = toAudioEngineError(e);
        // Diagnostics for support: error name and browser message only (never audio, labels or device ids).
        console.warn('[zema] microphone start failed', failure.code, (e as { name?: string })?.name, failure.message);
        setError(failure);
        setState('error');
        sessionRef.current = null;
      }
    }
  }, [deviceId, stop]);

  const resume = useCallback(async () => {
    await sessionRef.current?.resume();
  }, []);

  // Release on unmount and when the page is hidden for good.
  useEffect(() => {
    const onPageHide = () => void stop();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      void sessionRef.current?.release();
      sessionRef.current = null;
    };
  }, [stop]);

  const subscribe = useCallback((listener: FrameListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const readLevel = useCallback(() => latestLevel.current, []);

  return { state, error, analyser, context, stream, trackInfo, pitch, start, stop, resume, subscribe, readLevel };
}

/** Enumerates audio inputs and refreshes on hot-plug and after permission grants. */
export function useAudioInputs(refreshKey: unknown) {
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const md = globalThis.navigator?.mediaDevices;
    if (!md?.enumerateDevices) return;
    try {
      setDevices(await listAudioInputDevices(md));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh, refreshKey]);
  useEffect(() => {
    const md = globalThis.navigator?.mediaDevices;
    if (!md?.addEventListener) return;
    return watchDeviceChanges(md, () => void refresh());
  }, [refresh]);
  return { devices, error, refresh };
}
