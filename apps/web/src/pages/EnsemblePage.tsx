import { Download, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { renderClicks } from '@zema/audio-engine';
import type { LibraryItemRead } from '@zema/contracts';
import { ALL_INSTRUMENT_EXERCISES, buildPattern, patternBeats } from '@zema/music-engine';
import type { InstrumentId, RhythmPatternDef, TuningProfile } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { acquireAudioContext, releaseAudioContext } from '../features/audio/sharedContext';
import { loadAudioBuffer } from '../features/library/useLibraryItem';
import { loadUserSamples, renderPatternAudio } from '../features/instruments/sounds';
import { PageHeader } from '../layout/PageHeader';
import { api } from '../lib/api';

type TrackKind = 'voice' | 'kebero' | 'tsenatsil' | 'strings';
interface TrackState {
  enabled: boolean;
  volume: number;
  muted: boolean;
  solo: boolean;
  patternId: string;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number) => (a * b) / gcd(a, b);

function patternsFor(kind: Exclude<TrackKind, 'voice'>, custom: RhythmPatternDef[], stringInstrument: 'begena' | 'krar'): RhythmPatternDef[] {
  const inst: InstrumentId = kind === 'strings' ? stringInstrument : kind;
  return [...ALL_INSTRUMENT_EXERCISES[inst], ...custom.filter((p) => p.instrument === inst)];
}

export default function EnsemblePage() {
  const { t } = useTranslation();
  const route = routeById('ensemble');
  const custom = useProfile((s) => s.customPatterns);
  const tunings = useProfile((s) => s.tuningProfiles);
  const activeTuning = useProfile((s) => s.activeTuning);
  const signedIn = useProfile((s) => !!s.devIdentity);
  const [stringInstrument, setStringInstrument] = useState<'begena' | 'krar'>('krar');
  const [tracks, setTracks] = useState<Record<TrackKind, TrackState>>({
    voice: { enabled: false, volume: 0.9, muted: false, solo: false, patternId: '' },
    kebero: { enabled: true, volume: 0.8, muted: false, solo: false, patternId: 'kebero-alternate-slow' },
    tsenatsil: { enabled: true, volume: 0.6, muted: false, solo: false, patternId: 'tsenatsil-steady-60' },
    strings: { enabled: false, volume: 0.5, muted: false, solo: false, patternId: 'krar-up-the-strings' },
  });
  const [bpm, setBpm] = useState(66);
  const [countIn, setCountIn] = useState(4);
  const [loop, setLoop] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [items, setItems] = useState<LibraryItemRead[]>([]);
  const [voiceItem, setVoiceItem] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const [gainNodes, setGainNodes] = useState<Partial<Record<TrackKind, GainNode>>>({});

  useEffect(() => {
    if (!signedIn) return;
    api.libraryItems().then((l) => setItems(l.filter((i) => i.playback_asset_id))).catch(() => setItems([]));
  }, [signedIn]);

  const voice = items.find((i) => i.id === voiceItem);
  const liturgical = voice?.context === 'liturgical-zema';
  const unspecified = !!voice && (voice.context === 'unspecified' || voice.context === 'other');
  const instrumentsAllowed = !liturgical;

  // Live gain updates (mute/solo/volume) without restarting playback.
  useEffect(() => {
    const anySolo = (Object.values(tracks) as TrackState[]).some((tr) => tr.enabled && tr.solo);
    for (const [k, g] of Object.entries(gainNodes) as Array<[TrackKind, GainNode]>) {
      const tr = tracks[k];
      g.gain.value = tr.muted || (anySolo && !tr.solo) ? 0 : tr.volume;
    }
  }, [tracks, gainNodes]);

  const stringProfile: TuningProfile | null = tunings.find((p) => p.id === activeTuning[stringInstrument]) ?? null;
  const list = useMemo(
    () => ({ kebero: patternsFor('kebero', custom, stringInstrument), tsenatsil: patternsFor('tsenatsil', custom, stringInstrument), strings: patternsFor('strings', custom, stringInstrument) }),
    [custom, stringInstrument],
  );
  const def = (k: Exclude<TrackKind, 'voice'>) => list[k].find((p) => p.id === tracks[k].patternId) ?? list[k][0]!;

  const stop = () => {
    for (const s of sourcesRef.current) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* not started */
      }
      s.disconnect();
    }
    sourcesRef.current = [];
    setGainNodes({});
    if (ctxRef.current) {
      ctxRef.current = null;
      void releaseAudioContext();
    }
    setPlaying(false);
  };
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => () => stopRef.current(), []);

  const play = async () => {
    try {
      setError(null);
      const ctx = acquireAudioContext();
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume();
      const sr = ctx.sampleRate;
      const active = (['kebero', 'tsenatsil', 'strings'] as const).filter((k) => tracks[k].enabled && instrumentsAllowed);
      const beatLens = active.map((k) => patternBeats(def(k)));
      const loopBeats = Math.min(96, beatLens.length ? beatLens.reduce((a, b) => lcm(a, Math.round(b))) : 8);
      const beatSec = 60 / bpm;
      const loopSec = Math.round(loopBeats * beatSec * sr) / sr;
      const when = ctx.currentTime + 0.2;
      const countSec = countIn * beatSec;
      const gains: Partial<Record<TrackKind, GainNode>> = {};
      const sources: AudioBufferSourceNode[] = [];
      const samples: Record<string, Float32Array> = {};
      for (const k of active) Object.assign(samples, await loadUserSamples(k === 'strings' ? stringInstrument : k, ['left', 'right', 'shake', 'string', 'strum', 'mute'], sr));
      const mk = (data: Float32Array, kind: TrackKind, looped: boolean, startAt: number) => {
        const buf = ctx.createBuffer(1, Math.max(1, data.length), sr);
        buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        if (looped) {
          src.loop = true;
          src.loopStart = 0;
          src.loopEnd = loopSec;
        }
        const g = gains[kind] ?? ctx.createGain();
        gains[kind] = g;
        src.connect(g);
        g.connect(ctx.destination);
        src.start(startAt);
        sources.push(src);
      };
      // Count-in clicks
      const clicks = renderClicks(Array.from({ length: countIn }, (_, i) => i * beatSec), sr, 4, countSec + 0.05);
      const cb = ctx.createBuffer(1, clicks.length, sr);
      cb.copyToChannel(clicks as Float32Array<ArrayBuffer>, 0);
      const cs = ctx.createBufferSource();
      cs.buffer = cb;
      cs.connect(ctx.destination);
      cs.start(when);
      sources.push(cs);
      for (const k of active) {
        const d = def(k);
        const built = buildPattern(d, 1, Math.max(1, Math.round(loopBeats / patternBeats(d))), bpm);
        const audio = renderPatternAudio(built, sr, k === 'strings' ? stringProfile : null, samples, 0, 0);
        const fixed = new Float32Array(Math.round(loopSec * sr));
        fixed.set(audio.subarray(0, fixed.length));
        mk(fixed, k, loop, when + countSec);
      }
      if (tracks.voice.enabled && voice?.playback_asset_id) {
        const vb = await loadAudioBuffer(ctx, voice.playback_asset_id);
        const src = ctx.createBufferSource();
        src.buffer = vb;
        const g = ctx.createGain();
        gains.voice = g;
        src.connect(g);
        g.connect(ctx.destination);
        src.start(when + countSec);
        sources.push(src);
      }
      sourcesRef.current = sources;
      setGainNodes(gains);
      if (!loop) sources[sources.length - 1]!.onended = () => stop();
      setPlaying(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      stop();
    }
  };

  const exportConfig = () => {
    const config = {
      schema: 'zema.ensemble-config/1',
      tempoBpm: bpm,
      countInBeats: countIn,
      loop,
      tracks: (Object.entries(tracks) as Array<[TrackKind, TrackState]>).filter(([, v]) => v.enabled).map(([kind, v]) => ({ kind, patternId: kind === 'voice' ? null : v.patternId, volume: v.volume, muted: v.muted, solo: v.solo, libraryItemId: kind === 'voice' ? voiceItem || null : null })),
      note: 'Patterns are generic technique exercises, not traditional accompaniments.',
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zema-ensemble.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const patch = (k: TrackKind, p: Partial<TrackState>) => setTracks((s) => ({ ...s, [k]: { ...s[k], ...p } }));
  const row = (k: TrackKind) => {
    const tr = tracks[k];
    const disabled = k !== 'voice' && !instrumentsAllowed;
    return (
      <li key={k} className={cn('rounded-xl border border-border p-4', disabled && 'opacity-60')}>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input type="checkbox" checked={tr.enabled && !disabled} disabled={disabled} onChange={(e) => patch(k, { enabled: e.target.checked })} />
            {t(`ensemble.track.${k}`)}
          </label>
          {k !== 'voice' ? (
            <select className="field-select w-auto" aria-label={t('ensemble.pattern', { track: t(`ensemble.track.${k}`) })} value={tr.patternId} disabled={disabled} onChange={(e) => patch(k, { patternId: e.target.value })}>
              {list[k].map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id.replace(/^[a-z]+-/, '')}
                </option>
              ))}
            </select>
          ) : (
            <select className="field-select w-auto" aria-label={t('ensemble.voiceItem')} value={voiceItem} onChange={(e) => setVoiceItem(e.target.value)} disabled={!signedIn}>
              <option value="">{signedIn ? t('ensemble.noVoice') : t('imports.signInRequired').slice(0, 40)}</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title_am || i.title_en}
                </option>
              ))}
            </select>
          )}
          {k === 'strings' ? (
            <select className="field-select w-auto" aria-label={t('ensemble.stringInstrument')} value={stringInstrument} onChange={(e) => { const v = e.target.value as 'begena' | 'krar'; setStringInstrument(v); patch('strings', { patternId: ALL_INSTRUMENT_EXERCISES[v][3]!.id }); }}>
              <option value="krar">{t('nav.krar')}</option>
              <option value="begena">{t('nav.begena')}</option>
            </select>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            {t('ensemble.volume')}
            <input type="range" min={0} max={1} step={0.05} value={tr.volume} aria-label={`${t('ensemble.volume')} ${t(`ensemble.track.${k}`)}`} onChange={(e) => patch(k, { volume: Number(e.target.value) })} />
          </label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={tr.muted} onChange={(e) => patch(k, { muted: e.target.checked })} />{t('ensemble.mute')}</label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={tr.solo} onChange={(e) => patch(k, { solo: e.target.checked })} />{t('ensemble.solo')}</label>
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHeader title={t('nav.ensemble')} description={t('ensemble.intro')} status={route.status} phase={route.phase} />
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">
        <StatusBadge status="partial">{t('inst.genericBadge')}</StatusBadge>
        <span>{t('ensemble.contextWarning')}</span>
      </div>
      {liturgical ? <p role="alert" className="mb-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">{t('ensemble.liturgicalBlock')}</p> : null}
      {unspecified ? <p role="status" className="mb-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">{t('ensemble.unspecifiedWarn')}</p> : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card aria-labelledby="tracks">
          <CardHeader id="tracks" title={t('ensemble.tracks')} />
          <ul className="space-y-3">{(['voice', 'kebero', 'tsenatsil', 'strings'] as TrackKind[]).map(row)}</ul>
          <p className="mt-3 text-xs text-muted">{t('ensemble.assessmentNote')}</p>
        </Card>
        <Card aria-labelledby="transport">
          <CardHeader id="transport" title={t('ensemble.transport')} />
          <div className="space-y-3 text-sm">
            <label className="block">
              {t('ensemble.tempo')}: <strong className="tabular-nums">{bpm} BPM</strong>
              <input type="range" min={40} max={120} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="mt-1 w-full" aria-label={t('ensemble.tempo')} />
            </label>
            <label className="block">
              {t('ensemble.countIn')}
              <select className="field-select mt-1" value={countIn} onChange={(e) => setCountIn(Number(e.target.value))}>
                {[0, 2, 4, 8].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />{t('studio.loop')}</label>
            <div className="flex flex-wrap gap-2">
              {playing ? (
                <Button variant="secondary" size="lg" onClick={stop}><Square aria-hidden="true" className="size-5" />{t('common.stop')}</Button>
              ) : (
                <Button size="lg" onClick={() => void play()}><Play aria-hidden="true" className="size-5" />{t('ensemble.play')}</Button>
              )}
              <Button variant="ghost" onClick={exportConfig}><Download aria-hidden="true" className="size-4" />{t('ensemble.export')}</Button>
            </div>
            <p role="status" aria-live="polite" className="min-h-5 text-xs text-muted">{playing ? t('ensemble.playing') : ''}</p>
            {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
            <p className="text-xs text-muted">{t('inst.syntheticSound')}</p>
          </div>
        </Card>
      </div>
    </>
  );
}
