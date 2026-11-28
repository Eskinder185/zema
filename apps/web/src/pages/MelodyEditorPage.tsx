import { Play, Redo2, Save, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { applyMelodyOps, melodyDuration, midiToNote } from '@zema/music-engine';
import type { LyricLine, MelodyOp, MelodyRegion, ReferenceMelody } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, useCanvasLoop } from '@zema/ui';
import type { DrawContext } from '@zema/ui';
import { loadAudioBuffer, useLibraryItem } from '../features/library/useLibraryItem';
import type { LoadedItem } from '../features/library/useLibraryItem';
import { PageHeader } from '../layout/PageHeader';
import { api } from '../lib/api';
import { createAudioContext } from '../features/audio/sharedContext';

const toMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const REGION_COLORS: Record<string, string> = { phrase: '#1f4fd155', ornament: '#b4862b55', 'flexible-timing': '#19734e44', silence: '#59607a33' };

export default function MelodyEditorPage() {
  const { itemId } = useParams();
  const { t } = useTranslation();
  const { data, reload } = useLibraryItem(itemId);
  if (!data) return <p className="text-muted">{t('common.loading')}</p>;
  if (!data.analysis || !data.base) return <p className="text-muted">{t('imports.detail.pending')}</p>;
  return <MelodyEditor key={data.analysis.id} data={data} reload={reload} />;
}

interface History {
  done: MelodyOp[];
  undone: MelodyOp[];
}

function MelodyEditor({ data, reload }: { data: LoadedItem; reload: () => Promise<void> }) {
  const { t } = useTranslation();
  const [hist, setHist] = useState<History>(() => ({ done: (data.activeVersion?.operations ?? []) as unknown as MelodyOp[], undone: [] }));
  const ops = hist.done;
  const [baseVersion, setBaseVersion] = useState<number | null>(data.activeVersion?.version ?? null);
  const [sel, setSel] = useState<{ start: number; end: number }>({ start: 0, end: 1 });
  const [view, setView] = useState({ start: 0, length: 15 });
  const [waveform, setWaveform] = useState<{ min: number[]; max: number[]; duration_s: number } | null>(null);
  const [label, setLabel] = useState('');
  const [variant, setVariant] = useState('');
  const [ornamentTol, setOrnamentTol] = useState(120);
  const [status, setStatus] = useState<string | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; buffer: AudioBuffer } | null>(null);
  const drag = useRef<number | null>(null);

  useEffect(() => {
    if (!data.analysis) return;
    let cancelled = false;
    api.waveform(data.analysis.id).then((w) => !cancelled && setWaveform(w)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [data]);

  useEffect(() => () => void audioRef.current?.ctx.close(), []);

  const melody: ReferenceMelody | null = useMemo(() => (data.base ? applyMelodyOps(data.base, ops) : null), [data, ops]);
  const duration = melody ? melodyDuration(melody) : 0;

  // Undo/redo over the operation list (same semantics as EditHistory in @zema/music-engine).
  const push = (op: MelodyOp) => {
    setHist((h) => ({ done: [...h.done, op], undone: [] }));
    setStatus(null);
  };
  const undo = () => setHist((h) => (h.done.length ? { done: h.done.slice(0, -1), undone: [...h.undone, h.done[h.done.length - 1]!] } : h));
  const redo = () => setHist((h) => (h.undone.length ? { done: [...h.done, h.undone[h.undone.length - 1]!], undone: h.undone.slice(0, -1) } : h));
  const loadOps = (next: MelodyOp[], version: number | null) => {
    setHist({ done: next, undone: [] });
    setBaseVersion(version);
  };

  const range = useMemo(() => {
    const v = melody?.hz.filter((x): x is number => x != null).map(toMidi) ?? [];
    return v.length ? { lo: Math.floor(Math.min(...v)) - 3, hi: Math.ceil(Math.max(...v)) + 3 } : { lo: 45, hi: 72 };
  }, [melody]);

  const draw = useCallback(
    ({ ctx, width, height, colors }: DrawContext) => {
      if (!melody) return;
      const x = (s: number) => ((s - view.start) / view.length) * width;
      const y = (m: number) => height - ((m - range.lo) / (range.hi - range.lo)) * height;
      if (waveform) {
        ctx.fillStyle = colors.grid;
        const n = waveform.min.length;
        for (let i = 0; i < n; i++) {
          const s = (i / n) * waveform.duration_s;
          if (s < view.start || s > view.start + view.length) continue;
          const mid = height / 2;
          ctx.fillRect(x(s), mid + waveform.min[i]! * mid * 0.9, Math.max(1, width / ((n * view.length) / waveform.duration_s)), (waveform.max[i]! - waveform.min[i]!) * mid * 0.9);
        }
      }
      for (const r of melody.regions) {
        ctx.fillStyle = REGION_COLORS[r.kind] ?? colors.surface;
        ctx.fillRect(x(r.start), 0, x(r.end) - x(r.start), r.kind === 'phrase' ? 6 : height);
      }
      ctx.fillStyle = 'rgba(31,79,209,0.15)';
      ctx.fillRect(x(sel.start), 0, x(sel.end) - x(sel.start), height);
      ctx.font = '10px system-ui, sans-serif';
      for (let m = Math.ceil(range.lo); m <= range.hi; m++) {
        if (m % 12 !== 0 && m % 12 !== 7) continue;
        ctx.fillStyle = colors.muted;
        ctx.fillText(midiToNote(m).label, 2, y(m) - 2);
        ctx.fillStyle = colors.grid;
        ctx.fillRect(0, y(m), width, 0.5);
      }
      const i0 = Math.max(0, Math.floor(view.start / melody.hop));
      const i1 = Math.min(melody.hz.length, Math.ceil((view.start + view.length) / melody.hop));
      for (let i = i0; i < i1; i++) {
        const hz = melody.hz[i];
        if (hz == null) continue;
        const c = melody.confidence[i] ?? 0;
        ctx.fillStyle = c >= 0.6 ? colors.line : colors.mid;
        ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, c);
        ctx.fillRect(x(i * melody.hop), y(toMidi(hz)) - 1.5, Math.max(1.5, width / (view.length / melody.hop)), 3);
      }
      ctx.globalAlpha = 1;
    },
    [melody, view, range, sel, waveform],
  );
  const canvasRef = useCanvasLoop(draw, true);

  const timeAt = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(duration, view.start + ((e.clientX - rect.left) / rect.width) * view.length));
  };

  const playSelection = async () => {
    if (!data.item.playback_asset_id) return;
    if (!audioRef.current) {
      const ctx = createAudioContext();
      audioRef.current = { ctx, buffer: await loadAudioBuffer(ctx, data.item.playback_asset_id) };
    }
    const { ctx, buffer } = audioRef.current;
    if (ctx.state === 'suspended') await ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0, sel.start, Math.max(0.05, sel.end - sel.start));
  };

  const addRegion = (kind: MelodyRegion['kind']) =>
    push({ op: 'add-region', region: { id: `${kind}-${Date.now()}`, kind, start: sel.start, end: sel.end, ...(kind === 'ornament' ? { toleranceCents: ornamentTol } : {}) } });

  const save = async () => {
    if (!data.analysis) return;
    const v = await api.createMelodyVersion(data.analysis.id, { operations: ops as unknown as Array<Record<string, unknown>>, label: label || null, variant_label: variant || null, parent_version: baseVersion });
    setStatus(t('editor.savedVersion', { v: v.version }));
    setBaseVersion(v.version);
    void reload();
  };

  if (!data.analysis || !melody) return null;
  const lyrics = melody.lyrics;

  return (
    <>
      <PageHeader title={t('editor.title')} description={t('editor.intro')} />
      <div className="space-y-6">
        <Card aria-labelledby="canvas-title">
          <CardHeader id="canvas-title" title={data.item.title_am || data.item.title_en || ''} action={<StatusBadge status={data.analysis.reliable ? 'partial' : 'review'}>{data.analysis.reliable ? t('imports.detail.reliable') : t('imports.detail.unreliable')}</StatusBadge>} />
          <canvas
            ref={canvasRef}
            className="block h-72 w-full touch-none rounded-xl bg-surface-2"
            role="img"
            aria-label={t('editor.canvasLabel')}
            onPointerDown={(e) => { drag.current = timeAt(e); setSel({ start: drag.current, end: drag.current + 0.01 }); e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { if (drag.current !== null) { const now = timeAt(e); setSel({ start: Math.min(drag.current, now), end: Math.max(drag.current, now) }); } }}
            onPointerUp={() => { drag.current = null; }}
          />
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
            <label>{t('editor.selStart')}<input type="number" step="0.01" min={0} className="field-select mt-1" value={sel.start.toFixed(2)} onChange={(e) => setSel({ ...sel, start: Number(e.target.value) })} /></label>
            <label>{t('editor.selEnd')}<input type="number" step="0.01" min={0} className="field-select mt-1" value={sel.end.toFixed(2)} onChange={(e) => setSel({ ...sel, end: Number(e.target.value) })} /></label>
            <label>{t('editor.zoom')}<input type="range" min={3} max={Math.max(5, Math.ceil(duration))} value={view.length} onChange={(e) => setView({ ...view, length: Number(e.target.value) })} className="mt-3 w-full" /></label>
            <label>{t('editor.scroll')}<input type="range" min={0} max={Math.max(0, duration - view.length)} step={0.1} value={view.start} onChange={(e) => setView({ ...view, start: Number(e.target.value) })} className="mt-3 w-full" /></label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2" role="toolbar" aria-label={t('editor.tools')}>
            <Button size="sm" onClick={() => void playSelection()} disabled={!data.item.playback_asset_id}><Play aria-hidden="true" className="size-4" />{t('editor.play')}</Button>
            <Button size="sm" variant="secondary" onClick={() => push({ op: 'octave', start: sel.start, end: sel.end, octaves: 1 })}>{t('editor.octaveUp')}</Button>
            <Button size="sm" variant="secondary" onClick={() => push({ op: 'octave', start: sel.start, end: sel.end, octaves: -1 })}>{t('editor.octaveDown')}</Button>
            {[-50, -10, 10, 50].map((c) => <Button key={c} size="sm" variant="secondary" onClick={() => push({ op: 'shift-cents', start: sel.start, end: sel.end, cents: c })}>{c > 0 ? '+' : ''}{c} ¢</Button>)}
            <Button size="sm" variant="secondary" onClick={() => push({ op: 'silence', start: sel.start, end: sel.end })}>{t('editor.silence')}</Button>
            <Button size="sm" variant="secondary" onClick={() => push({ op: 'restore', start: sel.start, end: sel.end })}>{t('editor.restore')}</Button>
            <Button size="sm" variant="ghost" onClick={undo} disabled={!hist.done.length}><Undo2 aria-hidden="true" className="size-4" />{t('editor.undo')}</Button>
            <Button size="sm" variant="ghost" onClick={redo} disabled={!hist.undone.length}><Redo2 aria-hidden="true" className="size-4" />{t('editor.redo')}</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => addRegion('phrase')}>{t('editor.addPhrase')}</Button>
            <Button size="sm" variant="secondary" onClick={() => addRegion('ornament')}>{t('editor.addOrnament')}</Button>
            <label className="flex items-center gap-1 text-sm">±<input type="number" className="field-select w-20" value={ornamentTol} onChange={(e) => setOrnamentTol(Number(e.target.value))} aria-label={t('editor.ornamentTolerance')} />¢</label>
            <Button size="sm" variant="secondary" onClick={() => addRegion('flexible-timing')}>{t('editor.addFlexible')}</Button>
          </div>
          <p className="mt-2 text-xs text-muted">{t('editor.continuousNote')}</p>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card aria-labelledby="regions">
            <CardHeader id="regions" title={t('editor.regions')} />
            <ul className="space-y-1 text-sm">
              {melody.regions.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-1.5">
                  <button type="button" className="text-left underline-offset-4 hover:underline" onClick={() => setSel({ start: r.start, end: r.end })}>
                    {t(`editor.kind.${r.kind}`)} · {r.start.toFixed(2)}–{r.end.toFixed(2)} s{r.toleranceCents ? ` · ±${r.toleranceCents} ¢` : ''}
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => push({ op: 'remove-region', id: r.id })}>{t('editor.remove')}</Button>
                </li>
              ))}
            </ul>
          </Card>
          <Card aria-labelledby="lyrics">
            <CardHeader id="lyrics" title={t('editor.lyrics')} action={<Button size="sm" variant="secondary" onClick={() => push({ op: 'set-lyric', line: { id: `l${Date.now()}`, start: sel.start, end: sel.end, text: { am: '' } } })}>{t('editor.addLyric')}</Button>} />
            <ul className="space-y-3">
              {lyrics.map((l: LyricLine) => (
                <li key={l.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="tabular-nums text-muted">{l.start.toFixed(2)}–{l.end.toFixed(2)} s</span>
                    <span className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => push({ op: 'set-lyric', line: { ...l, start: sel.start, end: sel.end } })}>{t('editor.useSelection')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => push({ op: 'remove-lyric', id: l.id })}>{t('editor.remove')}</Button>
                    </span>
                  </div>
                  {(['am', 'gez', 'am-Latn', 'en'] as const).map((lang) => (
                    <label key={lang} className="mb-1 block">
                      <span className="text-xs text-muted">{t(`editor.lang.${lang}`)}</span>
                      <input className="field-select mt-0.5" lang={lang === 'am-Latn' ? 'am-Latn' : lang} defaultValue={l.text[lang] ?? ''} onBlur={(e) => e.target.value !== (l.text[lang] ?? '') && push({ op: 'set-lyric', line: { ...l, text: { ...l.text, [lang]: e.target.value } } })} />
                    </label>
                  ))}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">{t('editor.lyricsNote')}</p>
          </Card>
        </div>

        <Card aria-labelledby="versions">
          <CardHeader id="versions" title={t('editor.versions')} />
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">{t('editor.versionLabel')}<input className="field-select mt-1" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
            <label className="text-sm">{t('editor.variantLabel')}<input className="field-select mt-1" value={variant} onChange={(e) => setVariant(e.target.value)} /></label>
            <div className="flex items-end"><Button onClick={() => void save()}><Save aria-hidden="true" className="size-4" />{t('editor.save')}</Button></div>
          </div>
          {status ? <p role="status" className="mt-2 text-sm text-success">{status}</p> : null}
          <ul className="mt-4 space-y-1 text-sm">
            <li><button type="button" className="underline-offset-4 hover:underline" onClick={() => loadOps([], null)}>{t('editor.baseVersion')}</button></li>
            {data.versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-2">
                <button type="button" className="underline-offset-4 hover:underline" onClick={() => loadOps(v.operations as unknown as MelodyOp[], v.version)}>
                  v{v.version}{v.label ? ` · ${v.label}` : ''}{v.variant_label ? ` · ${t('editor.variant')}: ${v.variant_label}` : ''}
                </button>
                <StatusBadge status={v.status === 'approved' ? 'available' : 'planned'}>{t(`editor.status.${v.status}`)}</StatusBadge>
                {v.status !== 'approved' ? <Button size="sm" variant="ghost" onClick={() => void api.approveMelodyVersion(data.analysis!.id, v.version).then(reload)}>{t('editor.approve')}</Button> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">{t('editor.approvalNote')}</p>
        </Card>
      </div>
    </>
  );
}
