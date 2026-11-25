import { Pause, Play, Repeat, SkipForward, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { renderClicks, renderContour } from '@zema/audio-engine';
import { TOLERANCE_PROFILES, phrasesOf, shiftMelody, suggestTransposition, transformMelody } from '@zema/music-engine';
import type { CoachingItem, ReferenceMelody } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, Toggle, cn } from '@zema/ui';
import { useProfile, usePreferences } from '../app/store';
import { useLiveTracker } from '../features/audio/useLiveTracker';
import { loadAudioBuffer, useLibraryItem } from '../features/library/useLibraryItem';
import { MicBar } from '../features/practice/MicBar';
import { PitchFeedbackText, PitchLane } from '../features/practice/PitchLane';
import { ResultPanel } from '../features/practice/ResultPanel';
import type { Comparison } from '../features/practice/ResultPanel';
import { saveAttempt } from '../features/practice/history';
import { usePracticeRun } from '../features/practice/usePracticeRun';
import { PageHeader } from '../layout/PageHeader';

type Mode = 'guided' | 'listen-then-sing' | 'full-assessment';
type Guide = 'reference' | 'tone' | 'both';

let renderSeq = 0;
function renderInWorker(channels: Float32Array[], sampleRate: number, semitones: number, speed: number): Promise<Float32Array[]> {
  if (semitones === 0 && speed === 1) return Promise.resolve(channels);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('@zema/audio-engine/workers/render-worker', import.meta.url), { type: 'module' });
    const id = ++renderSeq;
    worker.onmessage = (e: MessageEvent<{ id: number; channels?: Float32Array[]; error?: string }>) => {
      worker.terminate();
      if (e.data.error || !e.data.channels) reject(new Error(e.data.error));
      else resolve(e.data.channels);
    };
    const copies = channels.map((c) => c.slice());
    worker.postMessage({ id, channels: copies, sampleRate, semitones, speed }, copies.map((c) => c.buffer));
  });
}

function mixInto(len: number, parts: Array<{ data: Float32Array; at: number; gain?: number }>, sr: number): Float32Array {
  const out = new Float32Array(len);
  for (const p of parts) {
    const o = Math.round(p.at * sr);
    for (let i = 0; i < p.data.length && o + i < len; i++) out[o + i]! += p.data[i]! * (p.gain ?? 1);
  }
  return out;
}

export default function SongStudioPage() {
  const { itemId } = useParams();
  const { t } = useTranslation();
  const { data } = useLibraryItem(itemId);
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const profileName = usePreferences((s) => s.toleranceProfile);
  const headphones = usePreferences((s) => s.headphones);
  const setPrefs = usePreferences((s) => s.set);
  const range = useProfile((s) => s.vocalRange);
  const tracker = useLiveTracker(deviceId);
  const run = usePracticeRun(tracker);
  const [semitones, setSemitones] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState<Mode>('guided');
  const [guide, setGuide] = useState<Guide>('reference');
  const [phraseIndex, setPhraseIndex] = useState<number | null>(null);
  const [loop, setLoop] = useState(false);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [rendering, setRendering] = useState(false);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const cache = useRef(new Map<string, Float32Array[]>());
  const timelineOffset = useRef(0);
  const [resultOffset, setResultOffset] = useState(0);
  const tol = TOLERANCE_PROFILES[profileName].pitchCents;

  const melody = data?.melody ?? null;
  const allowed = data?.item.adaptation_allowed ?? true;
  const effSemis = allowed ? semitones : 0;
  const effSpeed = allowed ? speed : 1;
  const target = useMemo(() => (melody ? transformMelody(melody, { semitones: effSemis, speed: effSpeed }) : null), [melody, effSemis, effSpeed]);
  const phrases = useMemo(() => (target ? phrasesOf(target) : []), [target]);
  const comfortable = range?.comfortableLowMidi != null && range.comfortableHighMidi != null ? { lowMidi: range.comfortableLowMidi, highMidi: range.comfortableHighMidi } : null;
  const suggestion = melody ? suggestTransposition(melody, comfortable) : null;

  useEffect(() => {
    if (!tracker.context || !data?.item.playback_asset_id || buffer) return;
    loadAudioBuffer(tracker.context, data.item.playback_asset_id).then(setBuffer).catch((e) => setLoadError(String(e)));
  }, [tracker.context, data, buffer]);

  const practiceAudio = async (): Promise<Float32Array[] | null> => {
    if (!buffer) return null;
    const key = `${effSemis}|${effSpeed}`;
    const hit = cache.current.get(key);
    if (hit) return hit;
    setRendering(true);
    try {
      const chans = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
      const out = await renderInWorker(chans, buffer.sampleRate, effSemis, effSpeed);
      cache.current.set(key, out);
      return out;
    } finally {
      setRendering(false);
    }
  };

  const start = async (selectedPhrase: number | null = phraseIndex) => {
    const ctx = tracker.context;
    if (!ctx || !target || !buffer) return;
    setComparison(null);
    const audio = await practiceAudio();
    if (!audio) return;
    const sr = buffer.sampleRate;
    const countIn = 1.4;
    const clicks = renderClicks([0.2, 0.8], sr);
    const ph = selectedPhrase !== null ? phrases[selectedPhrase] : null;
    const segStart = ph ? Math.max(0, ph.start - 0.3) : 0;
    const segEnd = ph ? ph.end + 0.3 : audio[0]!.length / sr;
    const segment = audio.map((c) => c.subarray(Math.floor(segStart * sr), Math.floor(segEnd * sr)));
    const tone = guide !== 'reference' ? renderContour(target.hz.slice(Math.floor(segStart / target.hop), Math.ceil(segEnd / target.hop)), target.hop, sr) : null;
    let channels: Float32Array[];
    let singTarget: ReferenceMelody;
    let singWindow: { start: number; end: number };
    let audible = false;
    const segLen = segEnd - segStart;
    if (mode === 'listen-then-sing') {
      // Listen to the passage, then sing it back in silence (no reference leakage).
      const singAt = countIn + segLen + 0.8;
      const len = Math.ceil((singAt + segLen + 0.6) * sr);
      channels = segment.map((c) => mixInto(len, [{ data: clicks, at: 0 }, { data: c, at: countIn }, { data: renderClicks([0, 0.4], sr), at: singAt - 0.8 }], sr));
      singTarget = shiftMelody(transformSegment(target, segStart, segEnd), singAt);
      singWindow = { start: singAt, end: singAt + segLen };
      timelineOffset.current = singAt - segStart;
    } else {
      const len = Math.ceil((countIn + segLen + 0.5) * sr);
      const refGain = guide === 'tone' ? 0 : 1;
      channels = segment.map((c) => mixInto(len, [{ data: clicks, at: 0 }, { data: c, at: countIn, gain: refGain }, ...(tone ? [{ data: tone, at: countIn }] : [])], sr));
      singTarget = shiftMelody(transformSegment(target, segStart, segEnd), countIn);
      singWindow = { start: countIn, end: countIn + segLen };
      audible = true;
      timelineOffset.current = countIn - segStart;
    }
    await run.start({
      channels,
      sampleRate: sr,
      target: singTarget,
      singWindow,
      audibleDuringSing: audible,
      played: singTarget,
      loop: loop && mode === 'guided' ? { start: countIn, end: countIn + segLen } : null,
      scoring: {
        profile: profileName,
        mode: 'lyrics',
        context: { item: data!.item.id, analysis: data!.analysis?.id ?? '', version: data!.activeVersion?.version ?? 0, semitones: effSemis, speed: effSpeed, phrase: selectedPhrase ?? -1, mode },
      },
      record: true,
    });
  };

  useEffect(() => {
    if (run.phase !== 'done' || !run.result || !data) return;
    const assessed = mode !== 'guided';
    void saveAttempt({
      key: `song:${data.item.id}`,
      score: assessed ? run.result.score : null,
      session: {
        library_item_id: data.item.id,
        reference_contour_id: data.analysis?.id ?? null,
        melody_version_id: data.activeVersion?.id ?? null,
        mode: assessed ? 'assessment' : 'guided',
        transposition_semitones: effSemis,
        speed: effSpeed,
        started_at: run.result.startedAt,
        ended_at: run.result.endedAt,
        latency_ms: run.result.latency.seconds * 1000,
        latency_source: run.result.latency.source,
        input_device_label: tracker.trackInfo?.label ?? null,
        client_sample_rate: tracker.context?.sampleRate ?? null,
      },
    }).then((c) => {
      setComparison(c);
      setResultOffset(timelineOffset.current);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per completed run
  }, [run.phase]);

  const currentLyric = () => {
    if (!target) return null;
    const tt = run.now() - timelineOffset.current;
    return target.lyrics.find((l) => tt >= l.start && tt < l.end) ?? null;
  };
  const [lyric, setLyric] = useState<ReturnType<typeof currentLyric>>(null);
  useEffect(() => {
    if (run.phase !== 'running') return;
    const id = setInterval(() => setLyric(currentLyric()), 150);
    return () => clearInterval(id);
  });

  const practiceFinding = (c: CoachingItem) => {
    if (c.phraseIndex === null) return;
    setPhraseIndex(c.phraseIndex);
    setMode('guided');
    setLoop(true);
    if (allowed) setSpeed(0.75);
  };

  if (!data) return <p className="text-muted">{t('common.loading')}</p>;
  if (!melody) return <p className="text-muted">{t('imports.detail.pending')}</p>;

  return (
    <>
      <PageHeader title={data.item.title_am || data.item.title_en || ''} description={t('studio.songIntro')} />
      {!data.analysis?.reliable ? <p className="mb-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">{t('studio.unreliableWarning')}</p> : null}
      {data.activeVersion?.status !== 'approved' ? <p className="mb-4 text-xs text-muted">{t('studio.unverifiedNote')}</p> : null}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <MicBar tracker={tracker} />
          <PitchLane target={run.plan?.target ?? null} framesRef={run.framesRef} now={run.now} active={run.phase === 'running'} toleranceCents={tol} label={t('practice.laneLabel')} height={280} />
          <PitchFeedbackText target={run.plan?.target ?? null} framesRef={run.framesRef} now={run.now} active={run.phase === 'running'} toleranceCents={tol} />
          <div className="min-h-20 rounded-xl border border-border bg-surface p-4 text-center" aria-live="polite">
            {lyric ? (
              <>
                {lyric.text.am ? <p lang="am" className="font-ethiopic text-2xl">{lyric.text.am}</p> : null}
                {lyric.text.gez ? <p lang="gez" className="font-ethiopic-serif text-xl">{lyric.text.gez}</p> : null}
                {lyric.text['am-Latn'] ? <p className="text-sm text-muted">{lyric.text['am-Latn']}</p> : null}
                {lyric.text.en ? <p className="text-sm text-muted">{lyric.text.en}</p> : null}
              </>
            ) : (
              <p className="text-sm text-muted">{target?.lyrics.length ? t('studio.lyricsWaiting') : t('studio.noLyrics')}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {run.phase === 'running' ? (
              <>
                <Button variant="secondary" onClick={run.pause}><Pause aria-hidden="true" className="size-4" />{t('studio.pause')}</Button>
                <Button variant="secondary" onClick={run.stopAndScore}><Square aria-hidden="true" className="size-4" />{t('studio.finish')}</Button>
              </>
            ) : run.phase === 'paused' ? (
              <Button onClick={run.resume}><Play aria-hidden="true" className="size-4" />{t('studio.resume')}</Button>
            ) : (
              <Button onClick={() => void start()} disabled={!tracker.running || !buffer || rendering || (mode === 'full-assessment' && !headphones)}>
                <Play aria-hidden="true" className="size-4" />
                {rendering ? t('studio.rendering') : run.phase === 'done' ? t('studio.retry') : t('studio.start')}
              </Button>
            )}
            {phraseIndex !== null && phraseIndex + 1 < phrases.length && run.phase !== 'running' ? (
              <Button variant="ghost" onClick={() => { setPhraseIndex(phraseIndex + 1); void start(phraseIndex + 1); }}>
                <SkipForward aria-hidden="true" className="size-4" />
                {t('studio.nextPhrase')}
              </Button>
            ) : null}
          </div>
          {!tracker.running ? <p className="text-sm text-muted">{t('audio.quality.requiresMic')}</p> : null}
          {loadError ? <p role="alert" className="text-sm text-danger">{loadError}</p> : null}
          {run.phase === 'done' && run.result ? (
            <ResultPanel
              score={run.result.score}
              coaching={run.result.coaching}
              comparison={comparison}
              recordingUrl={run.result.recordingUrl}
              showNumber={mode !== 'guided'}
              onPractice={practiceFinding}
              timeOffset={resultOffset}
            />
          ) : null}
        </div>

        <div className="space-y-4">
          <Card aria-labelledby="mode">
            <CardHeader id="mode" title={t('studio.modeTitle')} />
            <fieldset className="space-y-2">
              <legend className="sr-only">{t('studio.modeTitle')}</legend>
              {(['guided', 'listen-then-sing', 'full-assessment'] as Mode[]).map((m) => (
                <label key={m} className="choice flex-wrap">
                  <input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                  <span className="block font-medium">{t(`studio.mode.${m}`)}</span>
                  <span className="block text-xs text-muted">{t(`studio.modeHelp.${m}`)}</span>
                </label>
              ))}
            </fieldset>
            <Toggle label={t('studio.headphones')} hint={t('studio.headphonesHint')} checked={headphones} onCheckedChange={(v) => setPrefs({ headphones: v })} />
            {mode === 'guided' ? (
              <label className="mt-2 block text-sm">
                {t('studio.guide')}
                <select className="field-select mt-1" value={guide} onChange={(e) => setGuide(e.target.value as Guide)}>
                  {(['reference', 'tone', 'both'] as Guide[]).map((g) => <option key={g} value={g}>{t(`studio.guideOption.${g}`)}</option>)}
                </select>
              </label>
            ) : null}
          </Card>
          <Card aria-labelledby="adapt">
            <CardHeader id="adapt" title={t('studio.adaptTitle')} />
            {!allowed ? <p className="mb-2 text-sm text-warning">{t('studio.adaptationLocked')}</p> : null}
            <div className="space-y-3 text-sm">
              <label className="block">
                {t('studio.transpose')}: <strong className="tabular-nums">{effSemis > 0 ? `+${effSemis}` : effSemis}</strong>
                <input type="range" min={-7} max={7} value={semitones} disabled={!allowed} onChange={(e) => setSemitones(Number(e.target.value))} className="mt-1 w-full" aria-label={t('studio.transpose')} />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" disabled={!allowed} onClick={() => setSemitones(0)}>{t('studio.originalKey')}</Button>
                <Button size="sm" variant="secondary" disabled={!allowed || !suggestion} onClick={() => suggestion && setSemitones(suggestion.semitones)}>
                  {suggestion ? t('studio.suggested', { s: suggestion.semitones > 0 ? `+${suggestion.semitones}` : suggestion.semitones }) : t('studio.noSuggestion')}
                </Button>
                <Button size="sm" variant="ghost" disabled={!allowed} onClick={() => setSemitones((s) => s - 12 >= -12 ? s - 12 : s)}>{t('studio.octaveDown')}</Button>
              </div>
              <label className="block">
                {t('practice.speed')}
                <select className="field-select mt-1" value={speed} disabled={!allowed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  {[0.5, 0.75, 0.9, 1, 1.1].map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
                </select>
              </label>
              <p className="text-xs text-muted">{t('studio.consistentNote')}</p>
            </div>
          </Card>
          <Card aria-labelledby="phrases">
            <CardHeader id="phrases" title={t('studio.phrases')} action={<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /><Repeat aria-hidden="true" className="size-4" />{t('studio.loop')}</label>} />
            <ul className="space-y-1">
              <li><button type="button" onClick={() => setPhraseIndex(null)} className={cn('w-full rounded-lg px-3 py-2 text-left text-sm', phraseIndex === null ? 'bg-accent-soft font-medium' : 'hover:bg-surface-2')}>{t('studio.wholeSong')}</button></li>
              {phrases.map((p, i) => (
                <li key={i}>
                  <button type="button" onClick={() => setPhraseIndex(i)} className={cn('flex w-full justify-between rounded-lg px-3 py-2 text-left text-sm', phraseIndex === i ? 'bg-accent-soft font-medium' : 'hover:bg-surface-2')}>
                    <span>{t('studio.phrase', { n: i + 1 })}</span>
                    <span className="tabular-nums text-muted">{p.start.toFixed(1)}–{p.end.toFixed(1)} s</span>
                  </button>
                </li>
              ))}
            </ul>
            <StatusBadge status="partial" className="mt-3">{t(`practice.profile.${profileName}`)}</StatusBadge>
          </Card>
        </div>
      </div>
    </>
  );
}

/** Cuts [start, end) out of a melody and re-bases it at 0 (regions/lyrics clipped). */
function transformSegment(m: ReferenceMelody, start: number, end: number): ReferenceMelody {
  const i0 = Math.max(0, Math.floor(start / m.hop));
  const i1 = Math.min(m.hz.length, Math.ceil(end / m.hop));
  const clip = <T extends { start: number; end: number }>(xs: T[]) =>
    xs.filter((r) => r.end > start && r.start < end).map((r) => ({ ...r, start: Math.max(0, r.start - start), end: Math.min(end, r.end) - start }));
  return { ...m, hz: m.hz.slice(i0, i1), confidence: m.confidence.slice(i0, i1), regions: clip(m.regions), lyrics: clip(m.lyrics) };
}
