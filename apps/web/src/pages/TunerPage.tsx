import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { renderNotes } from '@zema/audio-engine';
import type { TrackedFrame } from '@zema/audio-engine';
import { QENETS, midiToHz, midiToNote, nearestNote } from '@zema/music-engine';
import type { Qenet } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { usePreferences } from '../app/store';
import { useLiveTracker } from '../features/audio/useLiveTracker';
import { MicBar } from '../features/practice/MicBar';
import { PageHeader } from '../layout/PageHeader';
import { createAudioContext } from '../features/audio/sharedContext';

interface Reading {
  hz: number;
  label: string;
  cents: number;
  stable: boolean;
}

/** Chromatic / qenet-aware tuner. Shows a precise value only when the signal is confident and steady. */
export default function TunerPage() {
  const { t, i18n } = useTranslation();
  const route = routeById('tuner');
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const advanced = usePreferences((s) => s.detailMode === 'advanced');
  const tracker = useLiveTracker(deviceId);
  const [a4, setA4] = useState(440);
  const [qenet, setQenet] = useState<Qenet['id'] | 'chromatic'>('chromatic');
  const [tonic, setTonic] = useState(57);
  const [reading, setReading] = useState<Reading | null>(null);
  const recent = useRef<number[]>([]);

  useEffect(
    () =>
      tracker.subscribe((f: TrackedFrame) => {
        if (!f.voiced || !f.hz || f.confidence < 0.9) {
          recent.current = [];
          setReading(null);
          return;
        }
        recent.current.push(f.hz);
        if (recent.current.length > 8) recent.current.shift();
        const cs = recent.current.map((h) => 1200 * Math.log2(h / recent.current[0]!));
        const mean = cs.reduce((a, b) => a + b, 0) / cs.length;
        const sd = Math.sqrt(cs.reduce((a, b) => a + (b - mean) ** 2, 0) / cs.length);
        const hz = recent.current[Math.floor(recent.current.length / 2)]!;
        let label: string;
        let cents: number;
        if (qenet === 'chromatic') {
          const n = nearestNote(hz, a4);
          label = n.label;
          cents = n.cents;
        } else {
          const q = QENETS.find((x) => x.id === qenet)!;
          const midi = 69 + 12 * Math.log2(hz / a4);
          let best = { m: tonic, d: Infinity };
          for (let o = -3; o <= 3; o++) for (const s of q.semitones) {
            const m = tonic + o * 12 + s;
            if (Math.abs(midi - m) < Math.abs(best.d)) best = { m, d: midi - m };
          }
          label = midiToNote(best.m).label;
          cents = best.d * 100;
        }
        setReading({ hz, label, cents, stable: recent.current.length >= 5 && sd < 10 });
      }),
    [tracker, qenet, tonic, a4],
  );

  const playReference = () => {
    const ctx = createAudioContext();
    const data = renderNotes([{ start: 0.05, duration: 1.5, hz: midiToHz(tonic, a4) }], { sampleRate: ctx.sampleRate });
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => void ctx.close();
    src.start();
  };

  const inTune = reading && Math.abs(reading.cents) <= 5;
  return (
    <>
      <PageHeader title={t('nav.tuner')} description={t('tuner.intro')} status={route.status} phase={route.phase} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <MicBar tracker={tracker} />
          <Card aria-labelledby="tuner-reading" className="text-center">
            <h2 id="tuner-reading" className="sr-only">{t('tuner.reading')}</h2>
            {reading && reading.stable ? (
              <div role="status" aria-live="polite">
                <p className="font-display text-6xl font-semibold">{reading.label}</p>
                <p className={cn('mt-2 text-lg font-medium', inTune ? 'text-success' : 'text-warning')}>
                  {inTune ? t('tuner.inTune') : reading.cents < 0 ? t('tuner.flat', { c: Math.abs(Math.round(reading.cents)) }) : t('tuner.sharp', { c: Math.round(reading.cents) })}
                </p>
                <div className="relative mx-auto mt-4 h-3 max-w-md rounded-full bg-surface-3" aria-hidden="true">
                  <span className="absolute top-[-4px] h-5 w-0.5 bg-fg" style={{ left: '50%' }} />
                  <span className={cn('absolute top-[-6px] size-6 -translate-x-1/2 rounded-full border-2 border-surface', inTune ? 'bg-success' : 'bg-warning')} style={{ left: `${50 + Math.max(-50, Math.min(50, reading.cents))}%` }} />
                </div>
                {advanced ? <p className="mt-3 text-sm text-muted tabular-nums">{reading.hz.toFixed(2)} Hz · {reading.cents.toFixed(1)} ¢</p> : null}
              </div>
            ) : (
              <p role="status" className="py-8 text-muted">{tracker.running ? t('tuner.holdSteady') : t('audio.quality.requiresMic')}</p>
            )}
          </Card>
        </div>
        <Card aria-labelledby="tuner-settings">
          <CardHeader id="tuner-settings" title={t('tuner.settings')} />
          <div className="space-y-4 text-sm">
            <label className="block">
              {t('tuner.mode')}
              <select className="field-select mt-1" value={qenet} onChange={(e) => setQenet(e.target.value as Qenet['id'] | 'chromatic')}>
                <option value="chromatic">{t('tuner.chromatic')}</option>
                {QENETS.map((q) => <option key={q.id} value={q.id}>{q.name[i18n.language === 'am' ? 'am' : 'en']}</option>)}
              </select>
            </label>
            {qenet !== 'chromatic' ? <StatusBadge status="review">{t('academy.tuningApproximation')}</StatusBadge> : null}
            <label className="block">
              {t('tuner.reference')}
              <select className="field-select mt-1" value={tonic} onChange={(e) => setTonic(Number(e.target.value))}>
                {Array.from({ length: 25 }, (_, i) => 45 + i).map((m) => <option key={m} value={m}>{midiToNote(m).label}</option>)}
              </select>
            </label>
            <Button variant="secondary" onClick={playReference}>
              <Volume2 aria-hidden="true" className="size-4" />
              {t('tuner.playReference')}
            </Button>
            <label className="block">
              A4 = {a4} Hz
              <input type="range" min={430} max={450} value={a4} onChange={(e) => setA4(Number(e.target.value))} className="mt-1 w-full" aria-label={t('tuner.a4')} />
            </label>
            <p className="text-xs text-muted">{t('tuner.confidenceNote')}</p>
          </div>
        </Card>
      </div>
    </>
  );
}
