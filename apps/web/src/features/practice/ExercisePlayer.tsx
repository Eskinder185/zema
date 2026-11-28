import { Minus, Play, Plus, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { renderClicks, renderNotes } from '@zema/audio-engine';
import {
  TOLERANCE_PROFILES,
  buildExercise,
  chooseTonic,
  melodyFromNotes,
  midiToHz,
  midiToNote,
  scoreOnsetTiming,
  shiftMelody,
} from '@zema/music-engine';
import type { ExerciseDef, ExerciseMode, ReferenceMelody } from '@zema/music-engine';
import { Button, StatusBadge, cn } from '@zema/ui';
import { useProfile, usePreferences } from '../../app/store';
import { useLiveTracker } from '../audio/useLiveTracker';
import { MicBar } from './MicBar';
import { PitchFeedbackText, PitchLane } from './PitchLane';
import { ResultPanel } from './ResultPanel';
import type { Comparison } from './ResultPanel';
import { saveAttempt } from './history';
import { usePracticeRun } from './usePracticeRun';
import type { RunPlan } from './usePracticeRun';
import { createAudioContext } from '../audio/sharedContext';

function mix(len: number, ...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(len);
  for (const p of parts) for (let i = 0; i < Math.min(len, p.length); i++) out[i]! += p[i]!;
  return out;
}

/** Ear training: which tone is higher? Scored by the learner's answer, not by audio analysis. */
function EarTraining({ def, tonic }: { def: ExerciseDef; tonic: number }) {
  const { t } = useTranslation();
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const interval = useMemo(() => [3, -2, 5, -4, 7, -1, 2, -5][round % 8]!, [round]);
  const play = async () => {
    const ctx = createAudioContext();
    const notes = [
      { start: 0.1, duration: 0.7, hz: midiToHz(tonic) },
      { start: 1.0, duration: 0.7, hz: midiToHz(tonic + interval) },
    ];
    const data = renderNotes(notes, { sampleRate: ctx.sampleRate });
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => void ctx.close();
    src.start();
  };
  const choose = (c: 'higher' | 'lower') => {
    const correct = (interval > 0 ? 'higher' : 'lower') === c;
    setAnswer(correct ? 'correct' : 'wrong');
    setScore((s) => ({ right: s.right + (correct ? 1 : 0), total: s.total + 1 }));
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t(`exercise.instructions.${def.kind}`)}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void play()}>
          <Play aria-hidden="true" className="size-4" />
          {t('exercise.ear.play')}
        </Button>
        <Button variant="secondary" onClick={() => choose('higher')} disabled={answer !== null}>
          {t('exercise.ear.higher')}
        </Button>
        <Button variant="secondary" onClick={() => choose('lower')} disabled={answer !== null}>
          {t('exercise.ear.lower')}
        </Button>
      </div>
      {answer ? (
        <div className="flex items-center gap-3" role="status">
          <p className={answer === 'correct' ? 'text-success' : 'text-danger'}>{t(`exercise.ear.${answer}`)}</p>
          <Button size="sm" variant="ghost" onClick={() => { setAnswer(null); setRound((r) => r + 1); }}>
            {t('common.next')}
          </Button>
        </div>
      ) : null}
      <p className="text-sm tabular-nums">{t('exercise.ear.tally', score)}</p>
    </div>
  );
}

/** Guided breathing: a visual counting guide. Not assessed (pitch data cannot evaluate breathing). */
function BreathGuide() {
  const { t } = useTranslation();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (count === null) return;
    const id = setTimeout(() => setCount(count >= 11 ? null : count + 1), 1000);
    return () => clearTimeout(id);
  }, [count]);
  const phase = count === null ? null : count < 4 ? 'inhale' : 'exhale';
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('exercise.instructions.breath')}</p>
      <Button onClick={() => setCount(0)} disabled={count !== null}>
        {t('common.start')}
      </Button>
      {phase ? (
        <p role="status" aria-live="polite" className="text-2xl font-semibold">
          {t(`exercise.breath.${phase}`)} · {phase === 'inhale' ? count! + 1 : count! - 3}
        </p>
      ) : null}
      <p className="text-xs text-muted">{t('exercise.notAssessed')}</p>
    </div>
  );
}

export function ExercisePlayer({ def, onFinished }: { def: ExerciseDef; onFinished?: (overall: number | null) => void }) {
  const { t } = useTranslation();
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const profileName = usePreferences((s) => s.toleranceProfile);
  const range = useProfile((s) => s.vocalRange);
  const tracker = useLiveTracker(deviceId);
  const run = usePracticeRun(tracker);
  const [mode, setMode] = useState<ExerciseMode>(def.modes.includes('imitate') ? 'imitate' : def.modes[0]!);
  const [speed, setSpeed] = useState(1);
  const comfortable = range?.comfortableLowMidi != null && range.comfortableHighMidi != null ? { lowMidi: range.comfortableLowMidi, highMidi: range.comfortableHighMidi } : null;
  const [tonic, setTonic] = useState(() => chooseTonic(def, comfortable));
  const [target, setTarget] = useState<ReferenceMelody | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const tol = TOLERANCE_PROFILES[profileName].pitchCents;
  const [rhythmExpected, setRhythmExpected] = useState<number[]>([]);
  // Onsets = learner voicing starts (after ≥ 60 ms unvoiced) inside the sing window (derived, not stored).
  const rhythm = useMemo(() => {
    if (def.evaluation !== 'rhythm' || run.phase !== 'done' || !run.result || !run.plan) return null;
    const onsets: number[] = [];
    let lastVoiced = -1;
    for (const f of run.result.frames) {
      if (!f.hz) continue;
      if (f.time - lastVoiced > 0.06 && f.time >= run.plan.singWindow.start - 0.2) onsets.push(f.time);
      lastVoiced = f.time;
    }
    return scoreOnsetTiming(rhythmExpected, onsets, profileName === 'advanced' ? 0.06 : 0.1);
  }, [def.evaluation, run.phase, run.result, run.plan, rhythmExpected, profileName]);

  useEffect(() => {
    if (run.phase !== 'done' || !run.result || mode === 'listen' || mode === 'learn') return;
    const score = def.evaluation === 'pitch' ? run.result.score : null;
    void saveAttempt({
      key: `exercise:${def.id}`,
      score: mode === 'assess' ? score : null,
      session: {
        exercise_key: def.id,
        mode: mode === 'assess' ? 'assessment' : 'exercise',
        transposition_semitones: 0,
        speed,
        started_at: run.result.startedAt,
        ended_at: run.result.endedAt,
        latency_ms: run.result.latency.seconds * 1000,
        latency_source: run.result.latency.source,
        input_device_label: tracker.trackInfo?.label ?? null,
        client_sample_rate: tracker.context?.sampleRate ?? null,
      },
    }).then(setComparison);
    onFinished?.(score?.overall ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per completed run
  }, [run.phase]);

  const begin = async (chosen: ExerciseMode) => {
    const ctx = tracker.context;
    if (!ctx) return;
    setComparison(null);
    const sr = ctx.sampleRate;
    const built = buildExercise(def, tonic, speed);
    const beat = built.beatSeconds;
    const countIn = 2 * beat + 0.2;
    const clicks = [0.2, 0.2 + beat];
    let guide = built.guideNotes.map((n) => ({ ...n, start: n.start + countIn }));
    let singTarget: ReferenceMelody;
    let singStart: number;
    let audibleDuringSing = false;
    if (chosen === 'listen' || chosen === 'learn') {
      singTarget = shiftMelody(built.target, countIn);
      singStart = countIn;
    } else if (def.call) {
      singTarget = shiftMelody(built.target, countIn);
      singStart = countIn + built.singStart;
    } else {
      const guideEnd = Math.max(...guide.map((n) => n.start + n.duration));
      const offset = guideEnd + beat;
      singTarget = shiftMelody(built.target, offset);
      singStart = offset;
    }
    if (def.evaluation === 'rhythm') {
      // Metronome continues through the answer so the learner keeps the pulse.
      const total = singStart + (built.target.hz.length * built.target.hop) + beat;
      for (let tt = singStart; tt < total; tt += beat) clicks.push(tt);
      setRhythmExpected(built.expectedOnsets.map((x) => x + (singStart - built.singStart)));
      audibleDuringSing = false;
    }
    if (chosen === 'listen' || chosen === 'learn') guide = built.guideNotes.map((n) => ({ ...n, start: n.start + countIn }));
    const end = Math.max(singStart + singTarget.hz.length * singTarget.hop - singStart, 0) + singStart + 0.6;
    const total = Math.ceil(Math.max(end, ...guide.map((n) => n.start + n.duration + 0.5)) * sr);
    const audio = mix(total, renderNotes(guide, { sampleRate: sr, glide: def.glide ? 0.25 : 0 }), renderClicks(clicks, sr, 0, total / sr));
    setTarget(singTarget);
    const phraseEnd = singStart + singTarget.hz.length * singTarget.hop;
    const plan: RunPlan = {
      channels: [audio],
      sampleRate: sr,
      target: singTarget,
      singWindow: { start: singStart, end: phraseEnd },
      audibleDuringSing,
      played: melodyFromNotes(guide),
      scoring: { profile: profileName, mode: 'melody', context: { exercise: def.id, tonic, speed } },
      record: chosen === 'assess',
    };
    await run.start(plan);
  };

  if (def.kind === 'ear-training') return <EarTraining def={def} tonic={tonic} />;
  if (def.kind === 'breath') return <BreathGuide />;

  const singing = mode === 'imitate' || mode === 'assess';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status="partial">{t('exercise.originalTechnique')}</StatusBadge>
        <span className="text-xs text-muted">{t(`exercise.evaluation.${def.evaluation}`)}</span>
      </div>
      <p className="text-sm">{t(`exercise.instructions.${def.kind}`)}</p>
      <div role="tablist" aria-label={t('exercise.modeLabel')} className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
        {def.modes.map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn('min-h-9 rounded-md px-3 text-sm font-medium', mode === m ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg')}
          >
            {t(`exercise.mode.${m}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">{t(`exercise.modeHelp.${mode}`)}</p>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <span className="flex items-center gap-2">
          {t('exercise.startNote')}:
          <Button size="sm" variant="ghost" aria-label={t('exercise.lower')} onClick={() => setTonic((x) => x - 1)}>
            <Minus aria-hidden="true" className="size-4" />
          </Button>
          <strong className="tabular-nums">{midiToNote(tonic).label}</strong>
          <Button size="sm" variant="ghost" aria-label={t('exercise.higher')} onClick={() => setTonic((x) => x + 1)}>
            <Plus aria-hidden="true" className="size-4" />
          </Button>
        </span>
        <label className="flex items-center gap-2">
          {t('practice.speed')}
          <select className="field-select w-auto" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.5, 0.75, 1].map((s) => (
              <option key={s} value={s}>
                {Math.round(s * 100)}%
              </option>
            ))}
          </select>
        </label>
        {comfortable ? <span className="text-xs text-muted">{t('exercise.personalised')}</span> : <span className="text-xs text-muted">{t('exercise.notPersonalised')}</span>}
      </div>

      <MicBar tracker={tracker} />

      <PitchLane target={target} framesRef={run.framesRef} now={run.now} active={run.phase === 'running'} toleranceCents={tol} label={t('practice.laneLabel')} />
      {singing ? <PitchFeedbackText target={target} framesRef={run.framesRef} now={run.now} active={run.phase === 'running'} toleranceCents={tol} /> : null}

      <div className="flex flex-wrap gap-2">
        {run.phase === 'running' ? (
          <Button variant="secondary" onClick={run.stopAndScore}>
            <Square aria-hidden="true" className="size-4" />
            {t('common.stop')}
          </Button>
        ) : (
          <Button onClick={() => void begin(mode)} disabled={!tracker.running && singing}>
            <Play aria-hidden="true" className="size-4" />
            {run.phase === 'done' ? t('practice.tryAgain') : t(`exercise.go.${mode}`)}
          </Button>
        )}
        {singing && !tracker.running ? <span className="self-center text-sm text-muted">{t('audio.quality.requiresMic')}</span> : null}
        {!singing && !tracker.running ? (
          <Button variant="ghost" onClick={() => void tracker.start()}>
            {t('practice.enableAudio')}
          </Button>
        ) : null}
      </div>

      {run.phase === 'done' && run.result && singing && def.evaluation === 'pitch' ? (
        <ResultPanel
          score={run.result.score}
          coaching={run.result.coaching}
          comparison={comparison}
          recordingUrl={run.result.recordingUrl}
          showNumber={mode === 'assess'}
          timeOffset={run.plan?.singWindow.start ?? 0}
        />
      ) : null}
      {run.phase === 'done' && rhythm ? (
        <section className="rounded-xl border border-border bg-surface p-4 text-sm" aria-live="polite">
          <h3 className="font-semibold">{t('exercise.rhythm.title')}</h3>
          <p className="tabular-nums">{t('exercise.rhythm.summary', { hits: rhythm.dimensions.hits, missed: rhythm.dimensions.missed, extra: rhythm.dimensions.extra, ms: rhythm.dimensions.meanAbsErrorMs })}</p>
        </section>
      ) : null}
    </div>
  );
}
