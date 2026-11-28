import { Download, Upload, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { estimateHarmonicPitch, renderPluck } from '@zema/audio-engine';
import { QENETS, blankProfile, centsFromTarget, nearestString, qenetTemplate, stringHz, tuningVerdict, validateTuningProfile } from '@zema/music-engine';
import type { TuningProfile } from '@zema/music-engine';
import { Button, StatusBadge, cn } from '@zema/ui';
import { usePreferences, useProfile } from '../../app/store';
import { useLiveTracker } from '../audio/useLiveTracker';
import { MicBar } from '../practice/MicBar';
import { saveTuneAttempt } from './history';
import { createAudioContext } from '../audio/sharedContext';

type Instr = 'begena' | 'krar';
const MAX = { begena: 10, krar: 6 } as const;

interface Reading {
  hz: number | null;
  confidence: number;
  octave: boolean;
  nearest: ReturnType<typeof nearestString>;
}

export function TuningStudio({ instrument }: { instrument: Instr }) {
  const { t, i18n } = useTranslation();
  const allProfiles = useProfile((s) => s.tuningProfiles);
  const profiles = allProfiles.filter((p) => p.instrument === instrument);
  const activeId = useProfile((s) => s.activeTuning[instrument]);
  const set = useProfile((s) => s.set);
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const tracker = useLiveTracker(deviceId);
  const active = profiles.find((p) => p.id === activeId) ?? null;
  const [target, setTarget] = useState(1);
  const [reading, setReading] = useState<Reading | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ring = useRef<Float32Array>(new Float32Array(0));
  const sr = useRef(48000);
  const targetRef = useRef(1);
  const stable = useRef<{ hz: number; ticks: number; lastSaved: number }>({ hz: 0, ticks: 0, lastSaved: 0 });

  const save = (p: TuningProfile) => {
    const state = useProfile.getState();
    set({ tuningProfiles: [...state.tuningProfiles.filter((x) => x.id !== p.id), p], activeTuning: { ...state.activeTuning, [instrument]: p.id } });
  };
  const patchActive = (fn: (p: TuningProfile) => TuningProfile) => {
    if (active) save({ ...fn(active), version: active.version + 1 });
  };

  // The tracker object is re-created on every render (it carries display frames), so the effect below
  // depends only on stable members and reads the active profile through a ref.
  const activeRef = useRef<TuningProfile | null>(active);
  useEffect(() => {
    activeRef.current = active;
    targetRef.current = target;
  }, [active, target]);
  const { running: trackerRunning, subscribeBlocks } = tracker;

  // Live tuning from raw sample-clock blocks (≈6000-sample window, estimate every ~250 ms).
  useEffect(() => {
    if (!trackerRunning) return;
    const off = subscribeBlocks((f) => {
      sr.current = f.sampleRate;
      const total = Math.min(8192, ring.current.length + f.samples.length);
      const merged = new Float32Array(total);
      const keep = total - f.samples.length;
      merged.set(ring.current.subarray(ring.current.length - keep), 0);
      merged.set(f.samples, keep);
      ring.current = merged;
    });
    const id = setInterval(() => {
      if (ring.current.length < 4096) return;
      const seg = ring.current.subarray(Math.max(0, ring.current.length - 6144));
      let peak = 0;
      for (let i = 0; i < seg.length; i++) peak = Math.max(peak, Math.abs(seg[i]!));
      if (peak < 0.02) return setReading(null);
      const p = estimateHarmonicPitch(seg, sr.current, 50, 1000);
      setReading({ hz: p.hz, confidence: p.confidence, octave: p.octaveAmbiguous, nearest: p.hz && activeRef.current ? nearestString(activeRef.current, p.hz) : null });
      // Record a tuning check once a confident reading has been steady for ~1.25 s (at most every 15 s).
      const prof = activeRef.current;
      if (prof && p.hz) {
        const dev = centsFromTarget(prof, targetRef.current, p.hz);
        const tolerance = prof.strings.find((x) => x.string === targetRef.current)?.toleranceCents ?? 15;
        const st = stable.current;
        if (dev !== null && tuningVerdict(dev, p.confidence, tolerance) !== 'unmeasurable' && (st.hz === 0 || Math.abs(1200 * Math.log2(p.hz / st.hz)) < 25)) {
          st.hz = p.hz;
          st.ticks += 1;
          if (st.ticks >= 5 && Date.now() - st.lastSaved > 15_000) {
            st.lastSaved = Date.now();
            st.ticks = 0;
            saveTuneAttempt(instrument, targetRef.current, Math.abs(dev), tolerance);
          }
        } else {
          st.hz = 0;
          st.ticks = 0;
        }
      } else stable.current = { ...stable.current, hz: 0, ticks: 0 };
    }, 250);
    return () => {
      off();
      clearInterval(id);
      ring.current = new Float32Array(0);
    };
  }, [trackerRunning, subscribeBlocks, instrument]);

  const dev = active && reading?.hz ? centsFromTarget(active, target, reading.hz) : null;
  const tol = active?.strings.find((s) => s.string === target)?.toleranceCents ?? 15;
  const verdict = tuningVerdict(dev, reading?.confidence ?? 0, tol);

  const playTone = (string: number) => {
    const hz = active ? stringHz(active, string) : null;
    if (!hz) return;
    const ctx = createAudioContext();
    const data = renderPluck(hz, ctx.sampleRate, 2.2, 0.35, 0.8);
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => void ctx.close();
    src.start();
  };

  const exportJson = () => {
    if (!active) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(active, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const importJson = async (file: File) => {
    try {
      save(validateTuningProfile(JSON.parse(await file.text())));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const lang = i18n.language === 'am' ? 'am' : 'en';
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">{t('inst.tuning.noAuthority')}</div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          {t('inst.tuning.profile')}
          <select
            className="field-select mt-1 min-w-56"
            value={activeId ?? ''}
            onChange={(e) => {
              const next = { ...useProfile.getState().activeTuning };
              if (e.target.value) next[instrument] = e.target.value;
              else delete next[instrument];
              set({ activeTuning: next });
            }}
          >
            <option value="">{t('inst.tuning.none')}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || p.id}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const p = blankProfile(instrument, instrument === 'krar' ? 5 : 10);
            p.name = t('inst.tuning.newName');
            save(p);
          }}
        >
          {t('inst.tuning.new')}
        </Button>
        <label className="text-sm">
          {t('inst.tuning.template')}
          <select
            className="field-select mt-1"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              const p = qenetTemplate(e.target.value, instrument, instrument === 'krar' ? 5 : 10);
              save({ ...p, id: `${p.id}-${Date.now().toString(36)}` });
            }}
          >
            <option value="">{t('inst.tuning.templatePick')}</option>
            {QENETS.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name[lang]}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium">
          <Upload aria-hidden="true" className="size-4" />
          {t('inst.tuning.import')}
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJson(f);
              e.target.value = '';
            }}
          />
        </label>
        {active ? (
          <Button variant="ghost" size="sm" onClick={exportJson}>
            <Download aria-hidden="true" className="size-4" />
            {t('inst.tuning.export')}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {active ? (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={active.reviewStatus === 'expert-reviewed' ? 'available' : 'review'}>{t(`inst.tuning.status.${active.reviewStatus}`)}</StatusBadge>
            <label className="flex items-center gap-2">
              {t('inst.tuning.name')}
              <input className="field-select w-52" value={active.name} onChange={(e) => patchActive((p) => ({ ...p, name: e.target.value }))} />
            </label>
            <label className="flex items-center gap-2">
              {t('inst.tuning.tonic')}
              <input type="number" min={40} max={1000} step={0.1} className="field-select w-24" value={active.tonicHz} onChange={(e) => patchActive((p) => ({ ...p, tonicHz: Math.max(40, Number(e.target.value) || 220) }))} /> Hz
            </label>
            <label className="flex items-center gap-2">
              {t('inst.tuning.strings')}
              <select
                className="field-select w-20"
                value={active.strings.length}
                onChange={(e) =>
                  patchActive((p) => {
                    const n = Number(e.target.value);
                    const next = p.strings.slice(0, n);
                    while (next.length < n) next.push({ string: next.length + 1, cents: (next[next.length - 1]?.cents ?? 0) + 200, toleranceCents: 15 });
                    return { ...p, strings: next };
                  })
                }
              >
                {Array.from({ length: MAX[instrument] }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {active.source ? (
            <p className="text-xs text-muted">
              {t('inst.tuning.source')}: {active.source}
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <caption className="sr-only">{t('inst.tuning.tableCaption')}</caption>
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1">{t('inst.pad.stringShort')}</th>
                  <th>{t('inst.tuning.cents')}</th>
                  <th>{t('inst.tuning.tolerance')}</th>
                  <th>Hz</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {active.strings.map((s) => (
                  <tr key={s.string} className={cn(s.string === target && 'bg-accent-soft')}>
                    <th scope="row" className="py-1 text-left">
                      <button type="button" className="min-h-11 min-w-11 underline-offset-4 hover:underline" onClick={() => setTarget(s.string)} aria-pressed={s.string === target}>
                        {s.string}
                      </button>
                    </th>
                    <td>
                      <input type="number" aria-label={`${t('inst.tuning.cents')} ${s.string}`} className="field-select w-24" value={s.cents} onChange={(e) => patchActive((p) => ({ ...p, strings: p.strings.map((x) => (x.string === s.string ? { ...x, cents: Number(e.target.value) || 0 } : x)) }))} />
                    </td>
                    <td>
                      <input type="number" aria-label={`${t('inst.tuning.tolerance')} ${s.string}`} className="field-select w-20" min={3} max={100} value={s.toleranceCents} onChange={(e) => patchActive((p) => ({ ...p, strings: p.strings.map((x) => (x.string === s.string ? { ...x, toleranceCents: Number(e.target.value) || 15 } : x)) }))} />
                    </td>
                    <td className="tabular-nums">{stringHz(active, s.string)?.toFixed(2)}</td>
                    <td>
                      <Button size="sm" variant="ghost" onClick={() => playTone(s.string)} aria-label={t('inst.tuning.playString', { n: s.string })}>
                        <Volume2 aria-hidden="true" className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section aria-labelledby="live-tune" className="space-y-3 rounded-xl border border-border p-4">
            <h3 id="live-tune" className="font-display text-lg font-semibold">
              {t('inst.tuning.live', { n: target })}
            </h3>
            <p className="text-xs text-muted">{t('inst.tuning.byEar')}</p>
            <MicBar tracker={tracker} />
            <div role="status" aria-live="polite" className="min-h-16 text-center" data-testid="tuner-verdict">
              {verdict === 'unmeasurable' || !reading?.hz ? (
                <p className="text-muted">{tracker.running ? t('inst.tuning.pluckSteady') : t('audio.quality.requiresMic')}</p>
              ) : (
                <>
                  <p className="font-display text-3xl font-semibold">{reading.hz.toFixed(1)} Hz</p>
                  <p className={cn('text-lg font-medium', verdict === 'in-tune' ? 'text-success' : 'text-warning')}>
                    {verdict === 'in-tune' ? t('tuner.inTune') : verdict === 'flat' ? t('tuner.flat', { c: Math.abs(Math.round(dev!)) }) : t('tuner.sharp', { c: Math.round(dev!) })}
                  </p>
                </>
              )}
              {reading?.nearest?.ambiguous && reading.hz ? <p className="mt-1 text-xs text-muted">{t('inst.tuning.ambiguous')}</p> : null}
              {reading?.octave ? <p className="mt-1 text-xs text-muted">{t('inst.tuning.octaveAmbiguous')}</p> : null}
            </div>
          </section>
        </>
      ) : (
        <p className="text-sm text-muted">{t('inst.tuning.pickOrCreate')}</p>
      )}
    </div>
  );
}
