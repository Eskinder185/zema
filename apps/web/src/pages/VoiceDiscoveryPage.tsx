import { AlertTriangle, CheckCircle2, Info, Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Transport, renderNotes } from '@zema/audio-engine';
import type { TrackedFrame } from '@zema/audio-engine';
import { analyseVoiceAssessment, midiToHz, midiToNote } from '@zema/music-engine';
import type { AssessmentTask, TaskCapture, VoiceAssessment } from '@zema/music-engine';
import type { VocalProfileRead } from '@zema/contracts';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile, usePreferences } from '../app/store';
import { currentLatency } from '../features/audio/latency';
import { useLiveTracker } from '../features/audio/useLiveTracker';
import { MicBar } from '../features/practice/MicBar';
import { PageHeader } from '../layout/PageHeader';
import { api } from '../lib/api';

interface TaskDef {
  task: AssessmentTask;
  seconds: number;
}
const TASKS: TaskDef[] = [
  { task: 'speaking', seconds: 5 },
  { task: 'hum', seconds: 5 },
  { task: 'sustain', seconds: 5 },
  { task: 'descend', seconds: 8 },
  { task: 'ascend', seconds: 8 },
  { task: 'match', seconds: 0 },
  { task: 'melody', seconds: 0 },
];
const note = (m: number | null | undefined) => (m == null ? '—' : midiToNote(m).label);

export default function VoiceDiscoveryPage() {
  const { t } = useTranslation();
  const route = routeById('voiceDiscovery');
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const setProfile = useProfile((s) => s.set);
  const signedIn = useProfile((s) => !!s.devIdentity);
  const stored = useProfile((s) => s.vocalRange);
  const tracker = useLiveTracker(deviceId);
  const [captures, setCaptures] = useState<Partial<Record<AssessmentTask, TaskCapture>>>({});
  const [activeTask, setActiveTask] = useState<AssessmentTask | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [result, setResult] = useState<VoiceAssessment | null>(null);
  const [history, setHistory] = useState<VocalProfileRead[]>([]);
  const [saved, setSaved] = useState(false);
  const framesRef = useRef<TaskCapture['frames']>([]);
  const timelineRef = useRef<{ t0: number; transport: Transport | null; latency: number } | null>(null);

  useEffect(() => {
    if (signedIn) api.vocalProfiles().then(setHistory).catch(() => setHistory([]));
  }, [signedIn, saved]);

  useEffect(
    () =>
      tracker.subscribe((f: TrackedFrame) => {
        const tl = timelineRef.current;
        if (!tl) return;
        const time = tl.transport ? tl.transport.referenceTime(f.time - tl.latency) : f.time - tl.t0;
        framesRef.current.push({ time, frequencyHz: f.hz, confidence: f.confidence, voiced: f.voiced });
      }),
    [tracker],
  );

  const speakingMidi = (() => {
    const v = [...(captures.speaking?.frames ?? []), ...(captures.hum?.frames ?? [])].filter((f) => f.voiced && f.frequencyHz).map((f) => 69 + 12 * Math.log2(f.frequencyHz! / 440));
    return v.length > 20 ? Math.round(v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!) : 57;
  })();

  const runTask = async (def: TaskDef) => {
    const ctx = tracker.context;
    if (!ctx) return;
    setResult(null);
    framesRef.current = [];
    let targets: TaskCapture['targets'];
    let duration = def.seconds;
    let transport: Transport | null = null;
    if (def.task === 'match' || def.task === 'melody') {
      const sr = ctx.sampleRate;
      const notes: Array<{ start: number; duration: number; hz: number }> = [];
      targets = [];
      const pattern = def.task === 'match' ? [0, 2, 4] : [0, 2, 4, 2];
      if (def.task === 'match') {
        pattern.forEach((s, k) => {
          const t0 = 0.3 + k * 3.6;
          const hz = midiToHz(speakingMidi + s);
          notes.push({ start: t0, duration: 1.2, hz });
          targets!.push({ start: t0 + 1.4, end: t0 + 3.2, hz });
        });
        duration = 0.3 + pattern.length * 3.6;
      } else {
        pattern.forEach((s, k) => notes.push({ start: 0.3 + k * 0.6, duration: 0.55, hz: midiToHz(speakingMidi + s) }));
        const singStart = 0.3 + pattern.length * 0.6 + 0.8;
        pattern.forEach((s, k) => targets!.push({ start: singStart + k * 0.6, end: singStart + k * 0.6 + 0.55, hz: midiToHz(speakingMidi + s) }));
        duration = singStart + pattern.length * 0.6 + 1;
      }
      const data = renderNotes(notes, { sampleRate: sr });
      const buf = ctx.createBuffer(1, Math.ceil(duration * sr), sr);
      buf.copyToChannel(data.subarray(0, buf.length) as Float32Array<ArrayBuffer>, 0);
      transport = new Transport(ctx);
      transport.load(buf);
      transport.play(0, 0.1);
    }
    timelineRef.current = { t0: ctx.currentTime, transport, latency: currentLatency(ctx, tracker.trackInfo).seconds };
    setActiveTask(def.task);
    for (let s = Math.ceil(duration); s > 0; s--) {
      setRemaining(s);
      await new Promise((r) => setTimeout(r, 1000));
    }
    timelineRef.current = null;
    transport?.dispose();
    setActiveTask(null);
    setCaptures((c) => ({ ...c, [def.task]: { task: def.task, frames: framesRef.current.slice(), targets } }));
  };

  const finish = () => {
    const r = analyseVoiceAssessment(Object.values(captures).filter((c): c is TaskCapture => !!c));
    setResult(r);
    setSaved(false);
  };

  const save = async () => {
    if (!result) return;
    setProfile({
      vocalRange: {
        observedLowMidi: result.observedLowMidi,
        observedHighMidi: result.observedHighMidi,
        comfortableLowMidi: result.comfortableLowMidi,
        comfortableHighMidi: result.comfortableHighMidi,
        speakingMidi: result.speakingMidi,
        confidence: result.confidence,
        candidates: result.provisionalVoiceTypes,
        measuredAt: new Date().toISOString(),
      },
    });
    if (signedIn) {
      try {
        await api.createVocalProfile({
          observed_low_midi: result.observedLowMidi,
          observed_high_midi: result.observedHighMidi,
          comfortable_low_midi: result.comfortableLowMidi,
          comfortable_high_midi: result.comfortableHighMidi,
          speaking_midi: result.speakingMidi,
          stability_cents: result.stabilityCents,
          matching_error_cents: result.matchingErrorCents,
          confidence: result.confidence,
          candidates: result.provisionalVoiceTypes,
          voiced_sample_count: Object.values(captures).reduce((n, c) => n + (c?.frames.filter((f) => f.voiced).length ?? 0), 0),
          details: { completedTasks: result.completedTasks, notes: result.notes, startingErrorCents: result.startingErrorCents, directionAgreement: result.directionAgreement },
        });
      } catch {
        /* local copy kept */
      }
    }
    setSaved(true);
  };

  return (
    <>
      <PageHeader title={t('voice.title')} description={t('voice.intro')} status={route.status} />
      <div className="mb-6 flex gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>{t('voice.safety')}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <MicBar tracker={tracker} />
          <ol className="space-y-3">
            {TASKS.map((def, i) => {
              const done = !!captures[def.task];
              const active = activeTask === def.task;
              return (
                <li key={def.task} className={cn('rounded-xl border p-4', active ? 'border-primary bg-accent-soft' : 'border-border bg-surface')}>
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-sm font-semibold">
                      {done ? <CheckCircle2 aria-hidden="true" className="size-5 text-success" /> : i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t(`voiceTest.task.${def.task}.title`)}</p>
                      <p className="text-sm text-muted">{t(`voiceTest.task.${def.task}.how`, { note: note(speakingMidi) })}</p>
                      {active ? (
                        <p role="status" aria-live="polite" className="mt-2 font-semibold tabular-nums">
                          {t('voiceTest.listening', { s: remaining })} {tracker.frame?.hz ? `· ${note(69 + 12 * Math.log2(tracker.frame.hz / 440))}` : ''}
                        </p>
                      ) : null}
                    </div>
                    <Button size="sm" variant={done ? 'ghost' : 'primary'} disabled={!tracker.running || activeTask !== null} onClick={() => void runTask(def)}>
                      <Mic aria-hidden="true" className="size-4" />
                      {done ? t('voiceTest.redo') : t('common.start')}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-3">
            <Button onClick={finish} disabled={!Object.keys(captures).length || activeTask !== null}>
              {t('voiceTest.analyse')}
            </Button>
            <Button variant="ghost" onClick={() => { setCaptures({}); setResult(null); }}>
              {t('voiceTest.reset')}
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          {result ? (
            <Card aria-labelledby="vd-result">
              <CardHeader id="vd-result" title={t('voiceTest.resultTitle')} action={<StatusBadge status={result.confidence === 'insufficient' ? 'review' : 'partial'}>{t(`voiceTest.confidence.${result.confidence}`)}</StatusBadge>} />
              {result.confidence === 'insufficient' ? (
                <p className="text-sm text-muted">{t('voiceTest.insufficient')}</p>
              ) : (
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-muted">{t('voiceTest.observed')}</dt><dd className="font-medium">{note(result.observedLowMidi)} – {note(result.observedHighMidi)}</dd></div>
                  <div><dt className="text-muted">{t('voiceTest.comfortable')}</dt><dd className="font-medium">{note(result.comfortableLowMidi)} – {note(result.comfortableHighMidi)}</dd></div>
                  <div><dt className="text-muted">{t('voiceTest.speaking')}</dt><dd className="font-medium">{note(result.speakingMidi)}</dd></div>
                  <div><dt className="text-muted">{t('voiceTest.stability')}</dt><dd className="font-medium tabular-nums">{result.stabilityCents == null ? '—' : `±${result.stabilityCents.toFixed(0)} ¢`}</dd></div>
                  <div><dt className="text-muted">{t('voiceTest.matching')}</dt><dd className="font-medium tabular-nums">{result.matchingErrorCents == null ? '—' : `${result.matchingErrorCents.toFixed(0)} ¢`}</dd></div>
                  <div><dt className="text-muted">{t('voiceTest.direction')}</dt><dd className="font-medium tabular-nums">{result.directionAgreement == null ? '—' : `${Math.round(result.directionAgreement * 100)}%`}</dd></div>
                </dl>
              )}
              {result.provisionalVoiceTypes.length ? (
                <p className="mt-4 text-sm">
                  {t('voiceTest.provisional')}: {result.provisionalVoiceTypes.map((c) => t(`voiceTest.type.${c.type}`)).join(', ')}
                </p>
              ) : null}
              <p className="mt-3 flex gap-2 text-xs text-muted">
                <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {t('voice.disclaimer')}
              </p>
              {result.confidence !== 'insufficient' ? (
                <Button className="mt-4" onClick={() => void save()} disabled={saved}>
                  {saved ? t('voiceTest.saved') : t('voiceTest.save')}
                </Button>
              ) : null}
            </Card>
          ) : null}
          <Card aria-labelledby="vd-current">
            <CardHeader id="vd-current" title={t('voiceTest.current')} />
            {stored ? (
              <p className="text-sm">
                {t('voiceTest.comfortable')}: <strong>{note(stored.comfortableLowMidi)} – {note(stored.comfortableHighMidi)}</strong>
                <span className="block text-xs text-muted">{new Date(stored.measuredAt).toLocaleDateString()}</span>
              </p>
            ) : (
              <p className="text-sm text-muted">{t('voiceTest.none')}</p>
            )}
            {history.length > 1 ? (
              <ul className="mt-3 space-y-1 text-xs text-muted">
                {history.map((h) => (
                  <li key={h.id}>{new Date(h.measured_at).toLocaleDateString()} · {note(h.comfortable_low_midi)}–{note(h.comfortable_high_midi)} ({t(`voiceTest.confidence.${h.confidence}`)})</li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
