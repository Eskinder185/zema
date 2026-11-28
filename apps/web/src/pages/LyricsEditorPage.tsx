import { Download, Plus, Redo2, Trash2, Undo2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  activeLineIndex, applySuggestions, editLineText, insertLine, markReviewed, newLyrics, parseLrc, parseSrt, parseVtt, removeLine, resolveRepeats, setLineTime, setSection, setTranslation, shiftTimestamps,
  suggestEvenAlignment, toLrc, toSrt, toVtt, validateLyrics, withEnds,
} from '@zema/music-engine';
import type { LyricsDoc, SectionKind } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { useProfile } from '../app/store';
import { useLibraryItem } from '../features/library/useLibraryItem';
import type { LoadedItem } from '../features/library/useLibraryItem';
import { api, apiUrl } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

const SECTIONS: SectionKind[] = ['verse', 'chorus', 'refrain', 'intro', 'other'];
const TRANSLATIONS = [
  { tag: 'en', key: 'english' },
  { tag: 'am-Latn', key: 'translit' },
  { tag: 'gez', key: 'geez' },
] as const;

function download(name: string, mime: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function LyricsEditorPage() {
  const { itemId = '' } = useParams();
  const { t } = useTranslation();
  const { data, error } = useLibraryItem(itemId);
  if (error) return <p role="alert" className="text-danger">{error}</p>;
  if (!data) return <p className="text-muted">{t('common.loading')}</p>;
  return <LyricsEditor key={itemId} itemId={itemId} data={data} />;
}

function initialDoc(data: LoadedItem): LyricsDoc | null {
  const lyr = (data.item.lyrics ?? {}) as Record<string, string>;
  const main = Object.entries(lyr).find(([, v]) => typeof v === 'string' && v.trim());
  return main ? newLyrics(crypto.randomUUID(), main[0] || 'am', main[1].split(/\r?\n/).filter((l) => l.trim()), 'you', 'imported with the recording') : null;
}

function LyricsEditor({ itemId, data }: { itemId: string; data: LoadedItem }) {
  const { t } = useTranslation();
  const stored = useProfile((s) => s.lyrics[itemId]);
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const set = useProfile((s) => s.set);
  const [doc, setDoc] = useState<LyricsDoc | null>(() => stored ?? initialDoc(data));
  const [past, setPast] = useState<LyricsDoc[]>([]);
  const [future, setFuture] = useState<LyricsDoc[]>([]);
  const [lang, setLang] = useState<string>('en');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(0);
  const [paste, setPaste] = useState('');
  const [selected, setSelected] = useState(0);
  const [pendingSuggestion, setPendingSuggestion] = useState<Array<{ id: string; start: number }> | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const serverVersion = useRef<number | undefined>(undefined);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = data.item.playback_asset_id;
    if (!id) return;
    let cancelled = false;
    api
      .mediaUrl(id)
      .then((m) => !cancelled && setAudioUrl(apiUrl(m.url)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [data]);

  const commit = (next: LyricsDoc) => {
    if (doc) setPast((p) => [...p.slice(-49), doc]);
    setFuture([]);
    setDoc(next);
    setStatus(null);
  };
  const undo = () => {
    const prev = past.at(-1);
    if (!prev || !doc) return;
    setPast(past.slice(0, -1));
    setFuture([doc, ...future]);
    setDoc(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next || !doc) return;
    setFuture(future.slice(1));
    if (doc) setPast([...past, doc]);
    setDoc(next);
  };

  const display = useMemo(() => (doc ? resolveRepeats(withEnds(doc.lines, duration || 36_000)) : []), [doc, duration]);
  const active = doc ? activeLineIndex(display, now) : -1;
  const problems = doc ? validateLyrics(doc, duration || undefined) : [];

  const save = async () => {
    if (!doc) return;
    set({ lyrics: { ...useProfile.getState().lyrics, [itemId]: doc } });
    setStatus({ kind: 'ok', text: t('lyrics.savedLocal') });
    if (signedIn) {
      try {
        const saved = await api.saveLyrics(doc.id, { library_item_id: itemId, language: doc.language, doc: doc as unknown as Record<string, unknown>, expected_version: serverVersion.current });
        serverVersion.current = saved.version;
        setStatus({ kind: 'ok', text: t('lyrics.savedServer') });
      } catch {
        setStatus({ kind: 'ok', text: t('lyrics.savedLocalOnly') });
      }
    }
  };

  const importFile = async (file: File) => {
    if (!doc) return;
    try {
      const body = await file.text();
      if (body.length > 400_000) throw new Error('large');
      const ext = file.name.split('.').pop()?.toLowerCase();
      const parsed = ext === 'srt' ? parseSrt(doc.id, doc.language, body) : ext === 'vtt' ? parseVtt(doc.id, doc.language, body) : parseLrc(doc.id, doc.language, body);
      if (!parsed.lines.length) throw new Error('empty');
      if (parsed.lines.length === doc.lines.length) {
        // Same number of lines: keep our text (the source of truth) and take only the timings.
        let next = doc;
        parsed.lines.forEach((l, i) => (next = setLineTime(next, doc.lines[i]!.id, l.start, l.end, 'import')));
        commit(next);
        setStatus({ kind: 'ok', text: t('lyrics.importedTimes', { n: parsed.lines.length }) });
      } else {
        if (!window.confirm(t('lyrics.importReplaceConfirm', { n: parsed.lines.length }))) return;
        commit(parsed);
        setStatus({ kind: 'ok', text: t('lyrics.importedReplace', { n: parsed.lines.length }) });
      }
    } catch {
      setStatus({ kind: 'error', text: t('lyrics.importFailed') });
    }
  };

  const item = data.item;

  if (!doc)
    return (
      <>
        <PageHeader title={t('lyrics.title')} description={item.title_am || item.title_en || ''} />
        <Card aria-labelledby="paste-title">
          <CardHeader id="paste-title" title={t('lyrics.startTitle')} description={t('lyrics.startNote')} />
          <label className="block text-sm">
            {t('lyrics.pasteLabel')}
            <textarea className="field-select mt-1 min-h-40 w-full font-ethiopic-serif" value={paste} onChange={(e) => setPaste(e.target.value)} lang="am" />
          </label>
          <Button
            className="mt-3"
            disabled={!paste.trim()}
            onClick={() => {
              try {
                setDoc(newLyrics(crypto.randomUUID(), 'am', paste.split(/\r?\n/).filter((l) => l.trim()), 'you'));
              } catch {
                setStatus({ kind: 'error', text: t('lyrics.unsafeText') });
              }
            }}
          >
            {t('lyrics.create')}
          </Button>
          {status ? <p role="alert" className="mt-2 text-sm text-danger">{status.text}</p> : null}
        </Card>
      </>
    );

  return (
    <>
      <PageHeader
        title={t('lyrics.title')}
        description={item.title_am || item.title_en || ''}
        actions={
          <Link to={`/imports/${itemId}`} className="text-sm underline underline-offset-4">
            {t('lyrics.back')}
          </Link>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card aria-labelledby="play-title">
            <h2 id="play-title" className="sr-only">
              {t('lyrics.player')}
            </h2>
            {audioUrl ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption -- the lyrics are displayed alongside the player
              <audio ref={audio} controls src={audioUrl} className="w-full" aria-label={t('imports.detail.playback')} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} data-testid="lyrics-audio" />
            ) : (
              <p className="text-sm text-muted">{t('lyrics.noAudio')}</p>
            )}
            <p className="mt-2 text-sm" role="status" aria-live="polite" data-testid="lyrics-now">
              {active >= 0 ? display[active]!.text : t('lyrics.noActive')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <Button size="sm" variant="ghost" onClick={undo} disabled={!past.length}>
                <Undo2 aria-hidden="true" className="size-4" />
                {t('lyrics.undo')}
              </Button>
              <Button size="sm" variant="ghost" onClick={redo} disabled={!future.length}>
                <Redo2 aria-hidden="true" className="size-4" />
                {t('lyrics.redo')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => commit(shiftTimestamps(doc, -0.5, selected, 'you'))}>
                −0.5 s
              </Button>
              <Button size="sm" variant="secondary" onClick={() => commit(shiftTimestamps(doc, 0.5, selected, 'you'))}>
                +0.5 s
              </Button>
              <span className="text-xs text-muted">{t('lyrics.shiftNote', { n: selected + 1 })}</span>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label={t('lyrics.translationTabs')}>
            {TRANSLATIONS.map((tr) => (
              <button key={tr.tag} type="button" role="tab" aria-selected={lang === tr.tag} onClick={() => setLang(tr.tag)} className={cn('min-h-9 rounded-lg border px-3 text-sm', lang === tr.tag ? 'border-accent bg-accent-soft' : 'border-border bg-surface')}>
                {t(`lyrics.langs.${tr.key}`)}
              </button>
            ))}
          </div>

          <ol className="space-y-2" aria-label={t('lyrics.lines')} data-testid="lyrics-lines">
            {display.map((l, i) => {
              const raw = doc.lines[i]!;
              return (
                <li key={l.id} className={cn('rounded-xl border bg-surface p-3', i === active ? 'border-accent bg-accent-soft' : i === selected ? 'border-accent/50' : 'border-border')} aria-current={i === active ? 'true' : undefined} data-testid={`lyric-${i}`}>
                  <div className="grid gap-2 lg:grid-cols-2">
                    <label className="text-xs text-muted">
                      {t('lyrics.original')} {i + 1}
                      <input className="field-select mt-1 w-full font-ethiopic-serif text-base text-fg" value={raw.text} lang={doc.language} onFocus={() => setSelected(i)} onChange={(e) => { try { commit(editLineText(doc, raw.id, e.target.value, 'you')); } catch { setStatus({ kind: 'error', text: t('lyrics.unsafeText') }); } }} placeholder={raw.section?.repeatOf ? l.text : ''} />
                    </label>
                    <label className="text-xs text-muted">
                      {t(`lyrics.langs.${TRANSLATIONS.find((x) => x.tag === lang)?.key ?? 'english'}`)}
                      <input className="field-select mt-1 w-full text-base text-fg" value={raw.translations?.[lang] ?? ''} lang={lang === 'en' ? 'en' : lang === 'gez' ? 'gez' : 'am-Latn'} onFocus={() => setSelected(i)} onChange={(e) => { try { commit(setTranslation(doc, raw.id, lang, e.target.value, 'you')); } catch { setStatus({ kind: 'error', text: t('lyrics.unsafeText') }); } }} />
                    </label>
                  </div>
                  {raw.text !== raw.original ? <p className="mt-1 text-xs text-muted">{t('lyrics.edited', { original: raw.original })}</p> : null}
                  <div className="mt-2 flex flex-wrap items-end gap-2 text-xs">
                    <label>
                      {t('lyrics.start')}
                      <input type="number" step={0.1} min={0} className="field-select mt-1 w-24" value={raw.start ?? ''} aria-label={`${t('lyrics.start')} ${i + 1}`} onFocus={() => setSelected(i)} onChange={(e) => commit(setLineTime(doc, raw.id, e.target.value === '' ? null : Number(e.target.value), raw.end, 'you'))} />
                    </label>
                    <Button size="sm" variant="secondary" onClick={() => commit(setLineTime(doc, raw.id, Math.round((audio.current?.currentTime ?? now) * 100) / 100, null, 'you'))}>
                      {t('lyrics.setNow')}
                    </Button>
                    <label>
                      {t('lyrics.section')}
                      <select className="field-select mt-1" value={raw.section?.kind ?? 'other'} onChange={(e) => commit(setSection(doc, raw.id, { ...raw.section, kind: e.target.value as SectionKind }, 'you'))}>
                        {SECTIONS.map((s) => (
                          <option key={s} value={s}>
                            {t(`lyrics.sections.${s}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t('lyrics.repeatOf')}
                      <select className="field-select mt-1 max-w-40" value={raw.section?.repeatOf ?? ''} onChange={(e) => commit(setSection(doc, raw.id, { kind: raw.section?.kind ?? 'chorus', ...(raw.section?.index ? { index: raw.section.index } : {}), ...(e.target.value ? { repeatOf: e.target.value } : {}) }, 'you'))}>
                        <option value="">{t('lyrics.notRepeat')}</option>
                        {doc.lines.filter((x) => x.id !== raw.id).map((x, j) => (
                          <option key={x.id} value={x.id}>
                            {t('lyrics.lineN', { n: j + 1 })}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button size="sm" variant="ghost" aria-label={t('lyrics.addAfter', { n: i + 1 })} onClick={() => commit(insertLine(doc, i, '', 'you'))}>
                      <Plus aria-hidden="true" className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={t('lyrics.remove', { n: i + 1 })} onClick={() => window.confirm(t('lyrics.removeConfirm', { n: i + 1 })) && commit(removeLine(doc, raw.id, 'you'))}>
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="space-y-4">
          <Card aria-labelledby="tools-title">
            <CardHeader id="tools-title" title={t('lyrics.tools')} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => void save()}>
                {t('lyrics.save')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => download(`${itemId}.lrc`, 'text/plain', toLrc(doc))}>
                <Download aria-hidden="true" className="size-4" />
                LRC
              </Button>
              <Button size="sm" variant="secondary" onClick={() => download(`${itemId}.srt`, 'text/plain', toSrt(doc, duration))}>
                <Download aria-hidden="true" className="size-4" />
                SRT
              </Button>
              <Button size="sm" variant="secondary" onClick={() => download(`${itemId}.vtt`, 'text/vtt', toVtt(doc, duration))}>
                <Download aria-hidden="true" className="size-4" />
                WebVTT
              </Button>
              <Button size="sm" variant="secondary" onClick={() => importRef.current?.click()}>
                <Upload aria-hidden="true" className="size-4" />
                {t('lyrics.import')}
              </Button>
              <input ref={importRef} type="file" accept=".lrc,.srt,.vtt,text/plain,text/vtt" className="sr-only" aria-label={t('lyrics.import')} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
            </div>
            {status ? <p role={status.kind === 'error' ? 'alert' : 'status'} className={cn('mt-2 text-sm', status.kind === 'error' ? 'text-danger' : 'text-success')}>{status.text}</p> : null}
            {problems.length ? (
              <ul className="mt-2 list-disc pl-5 text-xs text-danger" role="alert">
                {problems.slice(0, 4).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
          </Card>

          <Card aria-labelledby="align-title">
            <CardHeader id="align-title" title={t('lyrics.alignTitle')} description={t('lyrics.alignNote')} />
            <Button size="sm" variant="secondary" disabled={!duration} onClick={() => setPendingSuggestion(suggestEvenAlignment(doc.lines, duration))}>
              {t('lyrics.suggest')}
            </Button>
            {pendingSuggestion ? (
              <div className="mt-3 rounded-lg bg-warning-soft p-3 text-sm" role="group" aria-label={t('lyrics.suggestionPreview')}>
                <StatusBadge status="review">{t('lyrics.suggestionLabel')}</StatusBadge>
                <p className="mt-1">{t('lyrics.suggestionBody', { n: pendingSuggestion.length })}</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" onClick={() => { commit(applySuggestions(doc, pendingSuggestion, 'you')); setPendingSuggestion(null); }}>
                    {t('lyrics.accept')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPendingSuggestion(null)}>
                    {t('lyrics.discard')}
                  </Button>
                </div>
              </div>
            ) : null}
            <p className="mt-3 text-xs text-muted">{t('lyrics.asrNote')}</p>
          </Card>

          <Card aria-labelledby="review-title">
            <CardHeader id="review-title" title={t('lyrics.reviewTitle')} action={<StatusBadge status={doc.review.status === 'reviewed' ? 'available' : 'review'}>{t(`lyrics.reviewStatus.${doc.review.status}`)}</StatusBadge>} />
            <p className="text-xs text-muted">{t('lyrics.reviewNote')}</p>
            <Button className="mt-2" size="sm" variant="secondary" onClick={() => commit(markReviewed(doc, 'you', t('lyrics.reviewedByLearner')))}>
              {t('lyrics.markReviewed')}
            </Button>
            <ol className="mt-3 max-h-64 space-y-1 overflow-auto text-xs text-muted" aria-label={t('lyrics.history')} data-testid="lyrics-history">
              {[...doc.review.history].reverse().slice(0, 30).map((h, i) => (
                <li key={`${h.at}-${i}`}>
                  {new Date(h.at).toLocaleString()} · {t(`lyrics.actions.${h.action}`)}
                  {h.lineId ? ` (${h.lineId})` : ''}
                  {h.before !== undefined && h.after !== undefined ? ` — “${h.before}” → “${h.after}”` : ''}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
