import { Headphones, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RHYTHM_PROFILES, buildPattern, maxStringUsed, patternPreview } from '@zema/music-engine';
import type { RhythmPatternDef, TuningProfile } from '@zema/music-engine';
import { Button, StatusBadge, cn } from '@zema/ui';
import { useProfile, usePreferences } from '../../app/store';
import { useLiveTracker } from '../audio/useLiveTracker';
import { MicBar } from '../practice/MicBar';
import { Highway } from './Highway';
import { KeberoPad, MotionToggle, StringBoard, TsenatsilPad } from './Pads';
import { instKey, saveInstrumentAttempt } from './history';
import { loadUserSamples } from './sounds';
import { useInstrumentRun } from './useInstrumentRun';
import type { RunMode } from './useInstrumentRun';

const fmtMs = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${Math.round(v)} ms`);

export function InstrumentPractice({ def }: { def: RhythmPatternDef }) {
  const { t } = useTranslation();
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const scoring = usePreferences((s) => s.toleranceProfile);
  const advanced = usePreferences((s) => s.detailMode === 'advanced');
  const tunings = useProfile((s) => s.tuningProfiles);
  const activeTuning = useProfile((s) => s.activeTuning);
  const calib = useProfile((s) => (def.instrument === 'kebero' || def.instrument === 'tsenatsil' ? s.strikeCalibrations[def.instrument] : undefined));
  const tracker = useLiveTracker(deviceId);
  const run = useInstrumentRun(tracker);
  const [mode, setMode] = useState<RunMode>('virtual');
  const [speed, setSpeed] = useState(1);
  const [repeats, setRepeats] = useState(2);
  const [comparison, setComparison] = useState<{ previous: number; current: number; delta: number } | null>(null);
  const isString = def.instrument === 'begena' || def.instrument === 'krar';
  const profile: TuningProfile | null = isString ? (tunings.find((p) => p.id === activeTuning[def.instrument as 'begena' | 'krar']) ?? null) : null;
  const need = maxStringUsed(def);
  const layoutStrings = profile ? profile.strings.length : def.instrument === 'krar' ? Math.max(5, need) : Math.max(10, need);
  const tooFewStrings = isString && profile !== null && need > profile.strings.length;
  const built = useMemo(() => buildPattern(def, speed, repeats), [def, speed, repeats]);
  const preview = useMemo(() => patternPreview(def, 16), [def]);
  const running = run.phase === 'running';

  useEffect(() => {
    if (run.phase !== 'done' || !run.result || run.result.mode === 'listen') return;
    const r = run.result;
    void saveInstrumentAttempt({
      patternId: def.id,
      academy: def.instrument,
      mode: r.mode,
      score: r.score,
      startedAt: r.startedAt,
      endedAt: r.endedAt,
      speed,
      latencySeconds: r.latencySeconds,
      deviceLabel: r.mode === 'microphone' ? tracker.trackInfo?.label : null,
      sampleRate: r.audio.sampleRate,
    }).then(setComparison);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per completed run
  }, [run.phase]);

  const begin = async () => {
    setComparison(null);
    const samples = await loadUserSamples(def.instrument, ['left', 'right', 'shake', 'string', 'strum', 'mute'], 48000);
    await run.start({ built, mode, profile, scoring, countInBeats: def.beatsPerBar, samples, context: { pattern: def.id, speed, repeats, mode, tuning: profile?.id ?? 'none' } });
  };

  const modes: RunMode[] = ['listen', 'virtual', 'microphone'];
  const micBlocked = mode === 'microphone' && !tracker.running;
  const timingOnlyMic = mode === 'microphone' && (def.instrument === 'tsenatsil' || isString || !calib?.classifier?.usable);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status="partial">{t('inst.genericBadge')}</StatusBadge>
        <span className="font-mono text-sm" aria-label={t('inst.patternLabel')}>
          {preview}
        </span>
        <span className="text-xs text-muted">
          {t(`inst.focus.${def.focus}`)} · {t('exercise.level', { level: def.level })} · {def.bpm} BPM
        </span>
      </div>
      <p className="text-xs text-muted">{t('inst.genericNote')}</p>

      <div role="tablist" aria-label={t('exercise.modeLabel')} className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
        {modes.map((m) => (
          <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)} className={cn('min-h-11 rounded-md px-3 text-sm font-medium', mode === m ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg')}>
            {t(`inst.mode.${m}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">{t(`inst.modeHelp.${mode}`)}</p>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          {t('practice.speed')}
          <select className="field-select w-auto" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} disabled={running}>
            {[0.5, 0.75, 1, 1.25].map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t('inst.repeats')}
          <select className="field-select w-auto" value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} disabled={running}>
            {[1, 2, 4].map((n) => <option key={n} value={n}>{n}×</option>)}
          </select>
        </label>
        <span className="text-xs text-muted tabular-nums">{t('inst.tolerance', { ms: RHYTHM_PROFILES[scoring].toleranceMs })}</span>
      </div>

      {tooFewStrings ? <p role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{t('inst.tooFewStrings', { need, have: profile!.strings.length })}</p> : null}
      {isString && !profile ? <p className="text-xs text-muted">{t('inst.noTuning')}</p> : null}
      {mode === 'microphone' ? (
        <>
          <MicBar tracker={tracker} />
          <p className="text-xs text-muted" data-testid="mic-capability">
            {timingOnlyMic ? t('inst.timingOnly') : t('inst.classesActive')}
            {isString && profile ? ` ${t('inst.pitchActive')}` : ''}
          </p>
        </>
      ) : null}

      <Highway expected={run.expectedRef.current.length ? run.expectedRef.current : built.events} taps={run.tapsRef.current} now={run.now} active={running} score={run.phase === 'done' ? (run.result?.score ?? null) : null} label={t('inst.highwayLabel')} />

      <div className="flex flex-wrap gap-2">
        {running ? (
          <Button variant="secondary" size="lg" onClick={run.stop}>
            <Square aria-hidden="true" className="size-5" />
            {t('common.stop')}
          </Button>
        ) : (
          <Button size="lg" onClick={() => void begin()} disabled={micBlocked || tooFewStrings}>
            {mode === 'listen' ? <Headphones aria-hidden="true" className="size-5" /> : <Play aria-hidden="true" className="size-5" />}
            {run.phase === 'done' ? t('practice.tryAgain') : t(`inst.go.${mode}`)}
          </Button>
        )}
        {micBlocked ? <span className="self-center text-sm text-muted">{t('audio.quality.requiresMic')}</span> : null}
      </div>

      {mode === 'virtual' || run.phase === 'idle' || running ? (
        <div className="rounded-2xl border border-border p-3">
          {def.instrument === 'kebero' ? <KeberoPad onHit={run.tap} /> : null}
          {def.instrument === 'tsenatsil' ? (
            <>
              <TsenatsilPad onHit={run.tap} />
              <MotionToggle onHit={run.tap} />
            </>
          ) : null}
          {isString ? <StringBoard instrument={def.instrument as 'begena' | 'krar'} strings={layoutStrings} profile={profile} onHit={run.tap} /> : null}
          <p className="mt-2 text-center text-xs text-muted">{t('inst.syntheticSound')}</p>
        </div>
      ) : null}

      {run.phase === 'done' && run.result && run.result.mode !== 'listen' ? (
        <section aria-labelledby="inst-result" className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="inst-result" className="font-display text-lg font-semibold">
              {run.result.score.status === 'scored' ? t('practice.result.title') : t('practice.result.insufficientTitle')}
            </h3>
            <StatusBadge status={run.result.score.status === 'scored' ? 'available' : 'review'}>
              {run.result.score.algorithm.id}@{run.result.score.algorithm.version}
            </StatusBadge>
          </div>
          {run.result.score.overall !== null ? (
            <p className="text-4xl font-semibold tabular-nums" aria-label={t('practice.result.scoreAria', { score: run.result.score.overall })}>
              {run.result.score.overall}
              <span className="text-lg text-muted">/100</span>
            </p>
          ) : (
            <p className="text-sm text-muted">{t('inst.insufficientBody', { recall: Math.round(run.result.score.recall * 100) })}</p>
          )}
          <dl className="grid gap-2 text-sm sm:grid-cols-3" data-testid="inst-metrics">
            <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.hits')}</dt><dd className="font-medium tabular-nums">{run.result.score.hits}</dd></div>
            <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.missed')}</dt><dd className="font-medium tabular-nums">{run.result.score.missed}</dd></div>
            <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.extra')}</dt><dd className="font-medium tabular-nums">{run.result.score.extra}</dd></div>
            <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.completion')}</dt><dd className="font-medium tabular-nums">{Math.round(run.result.score.patternCompletion * 100)}%</dd></div>
            <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.timing')}</dt><dd className="font-medium tabular-nums">{fmtMs(run.result.score.meanSignedErrorMs)}</dd></div>
            <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.tempo')}</dt><dd className="font-medium tabular-nums">{run.result.score.tempoRatio === null ? '—' : `${Math.round(run.result.score.tempoRatio * 100)}%`}</dd></div>
            {run.result.score.accentConsistency !== null ? <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.accents')}</dt><dd className="font-medium tabular-nums">{Math.round(run.result.score.accentConsistency * 100)}%</dd></div> : null}
            {run.result.score.noteAccuracy !== null ? <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.notes')}</dt><dd className="font-medium tabular-nums">{Math.round(run.result.score.noteAccuracy * 100)}%</dd></div> : null}
            {run.result.score.typeAccuracy !== null ? <div className="rounded-lg bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">{t('inst.metric.types')}</dt><dd className="font-medium tabular-nums">{Math.round(run.result.score.typeAccuracy * 100)}%</dd></div> : null}
          </dl>
          {advanced ? <p className="text-xs text-muted tabular-nums">{t('inst.advancedLine', { spread: run.result.score.timingSpreadMs?.toFixed(0) ?? '—', lat: Math.round(run.result.latencySeconds * 1000), source: run.result.latencySource })}</p> : null}
          {comparison ? <p className="text-sm" data-testid="comparison">{t('practice.result.comparison', { previous: comparison.previous, current: comparison.current, delta: comparison.delta > 0 ? `+${comparison.delta}` : comparison.delta })}</p> : null}
          {run.result.coaching.length ? (
            <ul className="space-y-2">
              {run.result.coaching.map((c) => (
                <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                  {t(`icoach.${c.messageKey}`, c.params)}
                  <span className="mt-1 block text-xs text-muted">{t(`icoach.suggest.${c.suggestion.type}`)}</span>
                </li>
              ))}
            </ul>
          ) : run.result.score.status === 'scored' ? (
            <p className="text-sm text-muted">{t('practice.result.noIssues')}</p>
          ) : null}
          <details>
            <summary className="cursor-pointer text-sm font-medium">{t('inst.perEvent')}</summary>
            <ol className="mt-2 space-y-1 text-sm">
              {run.result.score.results.map((e, i) => (
                <li key={e.expectedId}>
                  {t('inst.eventLine', { n: i + 1, status: t(`inst.eventStatus.${e.status}`), offset: e.errorMs === null ? '' : fmtMs(e.errorMs) })}
                </li>
              ))}
            </ol>
          </details>
          <p className="text-xs text-muted">{run.result.mode === 'microphone' ? t('inst.syntheticOnlyValidation') : t('inst.virtualNote')}</p>
          <Button variant="ghost" size="sm" onClick={() => useProfile.getState().set({ manualDone: [...new Set([...useProfile.getState().manualDone, def.id])] })}>
            {t('inst.markDone')}
          </Button>
        </section>
      ) : null}
      <span className="sr-only" data-testid="exercise-key">{instKey(def.id)}</span>
    </div>
  );
}
