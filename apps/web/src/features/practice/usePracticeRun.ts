import { useCallback, useEffect, useRef, useState } from 'react';
import { SessionRecorder, Transport, detectLeakage } from '@zema/audio-engine';
import type { TrackedFrame } from '@zema/audio-engine';
import { coachingFromScore, hzAt, scoreVocalPerformance } from '@zema/music-engine';
import type { CoachingItem, ReferenceMelody, VocalFrame, VocalScoreOptions, VocalScoreResult } from '@zema/music-engine';
import { usePreferences } from '../../app/store';
import { currentLatency } from '../audio/latency';
import type { LatencyInfo } from '../audio/latency';
import type { LiveTracker } from '../audio/useLiveTracker';

export interface RunPlan {
  /** Audio for the whole timeline (count-in, guide, silence), at `sampleRate`. */
  channels: Float32Array[];
  sampleRate: number;
  /** Target melody on the same timeline (seconds), already transposed/time-scaled. */
  target: ReferenceMelody;
  /** Window in which singing is evaluated. */
  singWindow: { start: number; end: number };
  /** True when reference audio is audible while the learner sings (leakage risk). */
  audibleDuringSing: boolean;
  /** Contour actually audible (for leakage checks), on the timeline. */
  played?: ReferenceMelody;
  loop?: { start: number; end: number } | null;
  scoring: VocalScoreOptions;
  /** Start position on the timeline. */
  from?: number;
  record?: boolean;
}

export interface RunResult {
  frames: VocalFrame[];
  score: VocalScoreResult;
  coaching: CoachingItem[];
  latency: LatencyInfo;
  startedAt: string;
  endedAt: string;
  recordingUrl: string | null;
  leakageSuspected: boolean;
}

export type RunPhase = 'idle' | 'running' | 'paused' | 'done';

/** Drives one practice run on the shared clock and scores it deterministically. */
export function usePracticeRun(tracker: LiveTracker) {
  const transportRef = useRef<Transport | null>(null);
  const framesRef = useRef<VocalFrame[]>([]);
  const rmsRef = useRef<Array<{ t: number; db: number }>>([]);
  const planRef = useRef<RunPlan | null>(null);
  const latencyRef = useRef<LatencyInfo>({ seconds: 0.08, source: 'assumed' });
  const startedRef = useRef<string>('');
  const recorderRef = useRef<SessionRecorder | null>(null);
  const [phase, setPhase] = useState<RunPhase>('idle');
  const [result, setResult] = useState<RunResult | null>(null);
  const [plan, setPlan] = useState<RunPlan | null>(null);
  const urlRef = useRef<string | null>(null);

  const now = useCallback(() => transportRef.current?.referenceTime() ?? 0, []);

  // Collect frames mapped onto the timeline (latency-compensated).
  useEffect(
    () =>
      tracker.subscribe((f: TrackedFrame) => {
        const t = transportRef.current;
        if (!t || !t.playing) return;
        const refT = t.referenceTime(f.time - latencyRef.current.seconds);
        if (refT < 0) return;
        framesRef.current.push({ time: refT, hz: f.hz, confidence: f.voiced ? f.confidence : 0, centroidRatio: f.centroidRatio });
        rmsRef.current.push({ t: refT, db: f.rmsDbfs });
      }),
    [tracker],
  );

  const finish = useCallback(async () => {
    const plan = planRef.current;
    if (!plan) return;
    transportRef.current?.pause();
    let recordingUrl: string | null = null;
    if (recorderRef.current?.recording) {
      const take = await recorderRef.current.stop();
      recordingUrl = URL.createObjectURL(take.blob);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = recordingUrl;
    }
    recorderRef.current = null;
    const inWindow = framesRef.current.filter((f) => f.time >= plan.singWindow.start - 1 && f.time <= plan.singWindow.end + 0.5);
    let leakageSuspected = false;
    if (plan.audibleDuringSing && plan.played && !usePreferences.getState().headphones) {
      const captured = inWindow.map((f) => ({ time: f.time, hz: f.hz }));
      const played = inWindow.map((f) => ({ time: f.time, hz: hzAt(plan.played!, f.time) }));
      leakageSuspected = detectLeakage(captured, played).suspected;
    }
    const frames = leakageSuspected ? inWindow.map((f) => ({ ...f, contaminated: true })) : inWindow;
    const score = scoreVocalPerformance(plan.target, frames, plan.scoring);
    setResult({
      frames,
      score,
      coaching: coachingFromScore(score),
      latency: latencyRef.current,
      startedAt: startedRef.current,
      endedAt: new Date().toISOString(),
      recordingUrl,
      leakageSuspected,
    });
    setPhase('done');
  }, []);

  const start = useCallback(
    async (plan: RunPlan) => {
      const ctx = tracker.context;
      if (!ctx) throw new Error('Start the microphone first');
      if (ctx.state === 'suspended') await ctx.resume();
      transportRef.current?.dispose();
      const t = new Transport(ctx);
      const buffer = ctx.createBuffer(plan.channels.length, plan.channels[0]!.length, plan.sampleRate);
      plan.channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
      t.load(buffer, 1);
      t.setLoop(plan.loop ?? null);
      transportRef.current = t;
      planRef.current = plan;
      setPlan(plan);
      framesRef.current = [];
      rmsRef.current = [];
      latencyRef.current = currentLatency(ctx, tracker.trackInfo);
      startedRef.current = new Date().toISOString();
      setResult(null);
      if (plan.record && tracker.stream && typeof MediaRecorder !== 'undefined') {
        try {
          recorderRef.current = new SessionRecorder(tracker.stream);
          recorderRef.current.start();
        } catch {
          recorderRef.current = null;
        }
      }
      t.play(plan.from ?? 0, 0.1, () => void finish());
      setPhase('running');
    },
    [tracker, finish],
  );

  const pause = useCallback(() => {
    transportRef.current?.pause();
    setPhase('paused');
  }, []);

  const resume = useCallback(() => {
    const t = transportRef.current;
    if (!t) return;
    t.play(t.referenceTime(), 0.05, () => void finish());
    setPhase('running');
  }, [finish]);

  const stopAndScore = useCallback(() => void finish(), [finish]);

  const cancel = useCallback(() => {
    transportRef.current?.stop();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setPhase('idle');
  }, []);

  useEffect(
    () => () => {
      transportRef.current?.dispose();
      recorderRef.current?.cancel();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  return { phase, result, plan, start, pause, resume, stopAndScore, cancel, now, framesRef, transportRef, planRef };
}

export type PracticeRun = ReturnType<typeof usePracticeRun>;
