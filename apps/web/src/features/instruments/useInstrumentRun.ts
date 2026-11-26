import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Transport,
  analyzeStrikes,
  classifyStrike,
  detectPlucks,
  groupShakeBursts,
  renderClicks,
} from '@zema/audio-engine';
import type { AudioFrame } from '@zema/audio-engine';
import { coachInstrument, scoreEvents, stringHz } from '@zema/music-engine';
import type { BuiltPattern, DetectedEvent, EventScore, ExpectedEvent, InstrumentCoachItem, RhythmProfileName, TuningProfile } from '@zema/music-engine';
import { useProfile } from '../../app/store';
import { acquireAudioContext, releaseAudioContext } from '../audio/sharedContext';
import { currentLatency } from '../audio/latency';
import type { LiveTracker } from '../audio/useLiveTracker';
import { renderEventsAudio } from '@zema/audio-engine';
import { renderPatternAudio, voiceEvents } from './sounds';
import type { PadHit } from './Pads';

export type RunMode = 'listen' | 'virtual' | 'microphone';
export type RunPhase = 'idle' | 'running' | 'done';

export interface RunConfig {
  built: BuiltPattern;
  mode: RunMode;
  profile: TuningProfile | null;
  scoring: RhythmProfileName;
  countInBeats: number;
  samples: Record<string, Float32Array>;
  /** Context string folded into the scoring configuration hash. */
  context: Record<string, string | number | boolean>;
}

export interface InstrumentRunResult {
  score: EventScore;
  coaching: InstrumentCoachItem[];
  expected: ExpectedEvent[];
  detected: DetectedEvent[];
  mode: RunMode;
  startedAt: string;
  endedAt: string;
  latencySeconds: number;
  latencySource: string;
  /** Microphone mode only: which capabilities were actually available. */
  classification: 'classes' | 'timing-only' | 'not-applicable';
  audio: { sampleRate: number };
}

const typeOf = (e: { type: string; string?: number }) => (e.type === 'string' && e.string ? `string:${e.string}` : e.type);

/** Drives one practice run on the shared AudioContext clock. */
export function useInstrumentRun(tracker: LiveTracker | null) {
  const transportRef = useRef<Transport | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const ownsCtx = useRef(false);
  const startCtx = useRef(0);
  const cfgRef = useRef<RunConfig | null>(null);
  const offsetRef = useRef(0);
  const expectedRef = useRef<ExpectedEvent[]>([]);
  const tapsRef = useRef<DetectedEvent[]>([]);
  const blocksRef = useRef<AudioFrame[]>([]);
  const startedRef = useRef('');
  const unsubRef = useRef<(() => void) | null>(null);
  const voiceCache = useRef(new Map<string, AudioBuffer>());
  const [phase, setPhase] = useState<RunPhase>('idle');
  const [result, setResult] = useState<InstrumentRunResult | null>(null);

  const now = useCallback(() => transportRef.current?.referenceTime() ?? 0, []);

  const cleanup = useCallback(async () => {
    unsubRef.current?.();
    unsubRef.current = null;
    transportRef.current?.dispose();
    transportRef.current = null;
    if (ownsCtx.current) {
      ownsCtx.current = false;
      await releaseAudioContext();
    }
    ctxRef.current = null;
  }, []);

  const finish = useCallback(async () => {
    const cfg = cfgRef.current;
    const ctx = ctxRef.current;
    if (!cfg || !ctx) return;
    transportRef.current?.pause();
    unsubRef.current?.();
    unsubRef.current = null;
    const sr = ctx.sampleRate;
    const expected = expectedRef.current;
    let detected: DetectedEvent[] = [];
    let classification: InstrumentRunResult['classification'] = 'not-applicable';
    let latencySeconds: number;
    let latencySource: string;
    const instrument = cfg.built.def.instrument;
    const targetHz: Record<string, number> = {};
    if (cfg.mode === 'virtual') {
      detected = tapsRef.current;
      const out = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
      latencySeconds = out;
      latencySource = 'browser-reported output latency';
    } else {
      const lat = currentLatency(ctx, tracker?.trackInfo ?? null);
      latencySeconds = lat.seconds;
      latencySource = lat.source;
      const blocks = blocksRef.current;
      if (blocks.length) {
        const first = blocks[0]!.frameIndex;
        const last = blocks[blocks.length - 1]!;
        const signal = new Float32Array(last.frameIndex + last.samples.length - first);
        for (const b of blocks) signal.set(b.samples, b.frameIndex - first);
        const capStart = first / sr;
        const toTimeline = (t: number) => capStart + t - lat.seconds - startCtx.current;
        const calib = instrument === 'kebero' || instrument === 'tsenatsil' ? readCalibration(instrument) : null;
        const opts = { thresholdMultiplier: calib?.thresholdMultiplier ?? 1.5 };
        if (instrument === 'kebero') {
          const strikes = analyzeStrikes(signal, sr, opts);
          const clf = calib?.classifier ?? null;
          classification = clf?.usable ? 'classes' : 'timing-only';
          detected = strikes.map((s) => {
            const c = clf ? classifyStrike(clf, s.features) : null;
            return { time: toTimeline(s.time), strength: s.strength, type: c?.label, typeConfidence: c?.confidence, source: 'microphone' as const };
          });
        } else if (instrument === 'tsenatsil') {
          const bursts = groupShakeBursts(analyzeStrikes(signal, sr, { ...opts, minInterOnsetSeconds: 0.015 }));
          classification = 'timing-only';
          detected = bursts.map((b) => ({ time: toTimeline(b.time), strength: b.strength, source: 'microphone' as const }));
        } else {
          const plucks = detectPlucks(signal, sr, { minHz: 50, maxHz: 1200 });
          classification = 'timing-only';
          detected = plucks.map((p) => ({ time: toTimeline(p.time), strength: p.strength, pitchHz: p.pitch.hz, pitchConfidence: p.pitch.confidence, source: 'microphone' as const }));
        }
      }
    }
    if (cfg.profile) for (const e of expected) if (e.string) { const hz = stringHz(cfg.profile, e.string); if (hz) targetHz[e.id] = hz; }
    // Microphone strings: only compare pitch when a tuning profile provides targets; strings are never "identified" from pitch.
    const expectedForScore = cfg.mode === 'virtual' ? expected.map((e) => ({ ...e, type: typeOf(e) })) : expected;
    const score = scoreEvents(expectedForScore, detected, {
      profile: cfg.scoring,
      checkTypes: cfg.mode === 'virtual' || classification === 'classes',
      minTypeConfidence: 0.7,
      targetHz: cfg.mode === 'microphone' && Object.keys(targetHz).length ? targetHz : undefined,
      pitchToleranceCents: cfg.profile ? 25 : 30,
      context: cfg.context,
    });
    setResult({
      score,
      coaching: coachInstrument(score),
      expected,
      detected,
      mode: cfg.mode,
      startedAt: startedRef.current,
      endedAt: new Date().toISOString(),
      latencySeconds,
      latencySource,
      classification,
      audio: { sampleRate: sr },
    });
    setPhase('done');
  }, [tracker]);

  const start = useCallback(
    async (cfg: RunConfig) => {
      await cleanup();
      const ctx = cfg.mode === 'microphone' && tracker?.context ? tracker.context : acquireAudioContext();
      ownsCtx.current = !(cfg.mode === 'microphone' && tracker?.context);
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      cfgRef.current = cfg;
      const sr = ctx.sampleRate;
      const { built } = cfg;
      const countIn = built.beatSeconds * cfg.countInBeats;
      offsetRef.current = countIn;
      expectedRef.current = built.events.map((e) => ({ ...e, time: e.time + countIn }));
      tapsRef.current = [];
      blocksRef.current = [];
      voiceCache.current.clear();
      const total = countIn + built.duration + 0.8;
      const clickTimes = [
        ...Array.from({ length: cfg.countInBeats }, (_, i) => i * built.beatSeconds),
        ...built.beats.map((b) => b + countIn),
      ];
      const clicks = renderClicks(clickTimes, sr, built.def.beatsPerBar, total);
      const guide = cfg.mode === 'listen' ? renderPatternAudio(built, sr, cfg.profile, cfg.samples, countIn, 0.6) : new Float32Array(0);
      const mixed = new Float32Array(Math.ceil(total * sr));
      for (let i = 0; i < mixed.length; i++) mixed[i] = (clicks[i] ?? 0) * (cfg.mode === 'listen' ? 0.35 : 0.9) + (guide[i] ?? 0);
      const buf = ctx.createBuffer(1, mixed.length, sr);
      buf.copyToChannel(mixed, 0);
      const t = new Transport(ctx);
      t.load(buf);
      transportRef.current = t;
      startedRef.current = new Date().toISOString();
      if (cfg.mode === 'microphone' && tracker) {
        unsubRef.current = tracker.subscribeBlocks((f) => {
          blocksRef.current.push({ ...f, samples: f.samples });
        });
      }
      startCtx.current = t.play(0, 0.15, () => {
        if (cfg.mode === 'listen') {
          setPhase('done');
          void cleanup();
        } else void finish();
      });
      setResult(null);
      setPhase('running');
    },
    [cleanup, finish, tracker],
  );

  /** Virtual input: timestamps come from the audio clock (never from event.timeStamp) and are compensated for output latency. */
  const tap = useCallback((hit: PadHit) => {
    const cfg = cfgRef.current;
    const ctx = ctxRef.current;
    const t = transportRef.current;
    if (!cfg || !ctx) return;
    // Local audible feedback with the synthetic (or imported) voice.
    const key = `${hit.type}|${hit.string ?? ''}`;
    let buf = voiceCache.current.get(key);
    if (!buf) {
      const hz = hit.string && cfg.profile ? (stringHz(cfg.profile, hit.string) ?? 220) : hit.string ? 220 : undefined;
      const data = renderEventsAudio([{ time: 0, type: hit.type, accent: true, hz }], ctx.sampleRate, 1.6, cfg.samples);
      buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      voiceCache.current.set(key, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
    if (!t || !t.playing || cfg.mode !== 'virtual') return;
    const out = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
    tapsRef.current.push({
      time: t.referenceTime(ctx.currentTime - out),
      strength: hit.velocity ?? 1,
      type: typeOf({ type: hit.type, string: hit.string }),
      typeConfidence: 1,
      source: 'virtual',
    });
  }, []);

  const stop = useCallback(() => {
    if (cfgRef.current?.mode === 'listen') {
      setPhase('idle');
      void cleanup();
    } else void finish();
  }, [cleanup, finish]);

  const cancel = useCallback(() => {
    setPhase('idle');
    void cleanup();
  }, [cleanup]);

  useEffect(() => () => void cleanup(), [cleanup]);
  return { phase, result, start, tap, stop, cancel, now, expectedRef, tapsRef, offsetRef };
}

/** Reads the stored microphone calibration for an instrument (outside React render). */
function readCalibration(instrument: 'kebero' | 'tsenatsil') {
  return useProfile.getState().strikeCalibrations[instrument] ?? null;
}

export { voiceEvents };
