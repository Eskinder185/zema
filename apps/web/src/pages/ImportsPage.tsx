import { Circle, FileAudio, Link2, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { SessionRecorder } from '@zema/audio-engine';
import type { JobRead, LibraryItemMeta, LibraryItemRead } from '@zema/contracts';
import { Button, Card, CardHeader, StatusBadge, buttonClasses, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { MetaFields, ProcessingBadge } from '../features/library/LibraryFields';
import { useProfile } from '../app/store';
import { uploadFile, validateFile } from '../features/library/upload';
import type { UploadOutcome } from '../features/library/upload';
import { PageHeader } from '../layout/PageHeader';
import { api } from '../lib/api';

type QueueState = 'ready' | 'uploading' | 'done' | 'duplicate' | 'error' | 'cancelled';

interface QueueEntry {
  id: string;
  file: Blob;
  name: string;
  meta: LibraryItemMeta;
  state: QueueState;
  progress: number;
  error?: string;
  itemId?: string;
  abort?: () => void;
}

const MAX_PARALLEL = 2;

function defaultMeta(name: string): LibraryItemMeta {
  const base = name.replace(/\.[^.]+$/, '');
  const ethiopic = /[ሀ-፿]/.test(base);
  return {
    title_am: ethiopic ? base : null,
    title_en: ethiopic ? null : base,
    alt_titles: [],
    rights_status: 'unknown',
    context: 'unspecified',
    lyrics: {},
    adaptation_allowed: true,
  };
}

export default function ImportsPage() {
  const { t } = useTranslation();
  const route = routeById('imports');
  const signedIn = useProfile((s) => !!s.devIdentity);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [items, setItems] = useState<LibraryItemRead[]>([]);
  const [jobs, setJobs] = useState<Record<string, JobRead>>({});
  const [dragging, setDragging] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const [linkMeta, setLinkMeta] = useState<LibraryItemMeta>(defaultMeta(''));
  const [linkError, setLinkError] = useState<string | null>(null);
  const [recording, setRecording] = useState<SessionRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    if (!signedIn) return;
    try {
      const list = await api.libraryItems();
      setItems(list);
      setLoadFailed(false);
      const active = list.filter((i) => i.latest_job_id && (i.processing_status === 'queued' || i.processing_status === 'processing'));
      const js = await Promise.all(active.map((i) => api.getJob(i.latest_job_id!).catch(() => null)));
      setJobs(Object.fromEntries(js.filter((j): j is JobRead => !!j).map((j) => [j.id, j])));
    } catch {
      // The service is unreachable or erroring: say so (with a retry) instead of showing an empty library.
      setLoadFailed(true);
    }
  }, [signedIn]);

  useEffect(() => {
    const id = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(id);
  }, [refresh]);
  const anyActive = items.some((i) => i.processing_status === 'queued' || i.processing_status === 'processing');
  useEffect(() => {
    if (!anyActive) return;
    const id = setInterval(() => void refresh(), 1500);
    return () => clearInterval(id);
  }, [anyActive, refresh]);

  const addFiles = (files: FileList | File[]) => {
    const bad: string[] = [];
    const add: QueueEntry[] = [];
    for (const f of Array.from(files)) {
      const err = validateFile(f);
      if (err) bad.push(`${f.name}: ${t(`imports.invalid.${err}`)}`);
      else add.push({ id: crypto.randomUUID(), file: f, name: f.name, meta: defaultMeta(f.name), state: 'ready', progress: 0 });
    }
    setRejected(bad);
    setQueue((q) => [...q, ...add]);
  };

  const patch = (id: string, p: Partial<QueueEntry>) => setQueue((q) => q.map((e) => (e.id === id ? { ...e, ...p } : e)));

  const uploadOne = async (entry: QueueEntry) => {
    const { promise, abort } = uploadFile(entry.file, entry.name, entry.meta, (p) => patch(entry.id, { progress: p }));
    patch(entry.id, { state: 'uploading', progress: 0, abort, error: undefined });
    const out: UploadOutcome = await promise;
    if (out.kind === 'created') patch(entry.id, { state: 'done', itemId: out.item.id, progress: 1 });
    else if (out.kind === 'duplicate') patch(entry.id, { state: 'duplicate', itemId: out.existingItemId });
    else if (out.kind === 'aborted') patch(entry.id, { state: 'cancelled' });
    else patch(entry.id, { state: 'error', error: out.detail || t('imports.uploadFailed', { status: out.status }) });
    void refresh();
  };

  const uploadAll = async () => {
    const pending = queue.filter((e) => e.state === 'ready' || e.state === 'error' || e.state === 'cancelled');
    for (let i = 0; i < pending.length; i += MAX_PARALLEL) {
      await Promise.all(pending.slice(i, i + MAX_PARALLEL).map(uploadOne)); // bounded concurrency
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      const take = await recording.stop();
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setRecording(null);
      const ext = take.mimeType.includes('mp4') ? 'm4a' : take.mimeType.includes('ogg') ? 'ogg' : 'webm';
      const name = `${t('imports.recordingName')}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
      setQueue((q) => [...q, { id: crypto.randomUUID(), file: take.blob, name, meta: { ...defaultMeta(name), rights_status: 'own-recording' }, state: 'ready', progress: 0 }]);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      streamRef.current = stream;
      const rec = new SessionRecorder(stream);
      rec.start();
      setRecording(rec);
    } catch {
      setRejected([t('audio.errors.permission-denied')]);
    }
  };
  useEffect(() => () => streamRef.current?.getTracks().forEach((tr) => tr.stop()), []);

  const addLink = async () => {
    setLinkError(null);
    if (!(linkMeta.title_am || linkMeta.title_en) || !linkMeta.external_url?.startsWith('https://')) {
      setLinkError(t('imports.linkInvalid'));
      return;
    }
    try {
      await api.createLinkItem(linkMeta);
      setLinkMeta(defaultMeta(''));
      void refresh();
    } catch {
      setLinkError(t('imports.linkInvalid'));
    }
  };

  const remove = async (item: LibraryItemRead) => {
    if (!window.confirm(t('imports.deleteConfirm'))) return;
    await api.deleteLibraryItem(item.id).catch(() => undefined);
    void refresh();
  };

  if (!signedIn) {
    return (
      <>
        <PageHeader title={t('nav.imports')} description={t('imports.intro')} status={route.status} />
        <Card>
          <p className="text-sm">{t('imports.signInRequired')}</p>
          <Link to="/account" className={buttonClasses('primary', 'md', 'mt-4')}>{t('nav.account')}</Link>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('nav.imports')} description={t('imports.intro')} status={route.status} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card aria-labelledby="add-audio">
            <CardHeader id="add-audio" title={t('imports.addAudio')} description={t('imports.addAudioHint')} />
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
              className={cn('flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-8 text-center', dragging ? 'border-primary bg-accent-soft' : 'border-border-strong')}
            >
              <Upload aria-hidden="true" className="size-8 text-muted" />
              <p className="text-sm">{t('imports.dropHere')}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => inputRef.current?.click()}>
                  <FileAudio aria-hidden="true" className="size-4" />
                  {t('imports.chooseFiles')}
                </Button>
                <Button variant="secondary" onClick={() => void toggleRecording()}>
                  <Circle aria-hidden="true" className={cn('size-4', recording && 'fill-danger text-danger')} />
                  {recording ? t('imports.stopRecording') : t('imports.recordReference')}
                </Button>
              </div>
              <input ref={inputRef} type="file" multiple accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.webm" className="sr-only" aria-label={t('imports.chooseFiles')} onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; /* allow re-selecting the same file */ }} data-testid="file-input" />
              <p className="text-xs text-muted">{t('imports.limits')}</p>
            </div>
            {loadFailed ? (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-danger" data-testid="imports-load-failed">
                <span>{t('imports.loadFailed')}</span>
                <Button size="sm" variant="secondary" onClick={() => void refresh()}>
                  {t('imports.retry')}
                </Button>
              </div>
            ) : null}
            {rejected.length ? (
              <ul role="alert" className="mt-3 space-y-1 text-sm text-danger">
                {rejected.map((r) => <li key={r}>{r}</li>)}
              </ul>
            ) : null}
          </Card>

          {queue.length ? (
            <Card aria-labelledby="queue">
              <CardHeader id="queue" title={t('imports.queue')} action={<Button onClick={() => void uploadAll()} disabled={!queue.some((e) => ['ready', 'error', 'cancelled'].includes(e.state))}>{t('imports.uploadAll')}</Button>} />
              <ul className="space-y-4">
                {queue.map((e) => (
                  <li key={e.id} className="rounded-xl border border-border p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{e.name}</span>
                      <span className="text-sm text-muted">{t(`imports.queueState.${e.state}`)}</span>
                    </div>
                    {e.state === 'ready' || e.state === 'error' || e.state === 'cancelled' ? (
                      <MetaFields meta={e.meta} onChange={(m) => patch(e.id, { meta: m })} compact />
                    ) : null}
                    {e.state === 'uploading' ? (
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(e.progress * 100)} aria-label={e.name}>
                        <div className="h-full bg-primary" style={{ width: `${e.progress * 100}%` }} />
                      </div>
                    ) : null}
                    {e.error ? <p role="alert" className="mt-2 text-sm text-danger">{e.error}</p> : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {e.state === 'uploading' ? <Button size="sm" variant="ghost" onClick={() => e.abort?.()}><X aria-hidden="true" className="size-4" />{t('common.cancel')}</Button> : null}
                      {e.state === 'error' || e.state === 'cancelled' ? <Button size="sm" variant="secondary" onClick={() => void uploadOne(e)}><RotateCcw aria-hidden="true" className="size-4" />{t('common.retry')}</Button> : null}
                      {e.state === 'ready' ? <Button size="sm" onClick={() => void uploadOne(e)}>{t('imports.upload')}</Button> : null}
                      {e.itemId ? <Link className={buttonClasses('ghost', 'sm')} to={`/imports/${e.itemId}`}>{e.state === 'duplicate' ? t('imports.openExisting') : t('common.open')}</Link> : null}
                      {e.state !== 'uploading' ? <Button size="sm" variant="ghost" onClick={() => setQueue((q) => q.filter((x) => x.id !== e.id))}>{t('imports.removeFromQueue')}</Button> : null}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card aria-labelledby="link-only">
            <CardHeader id="link-only" title={t('imports.linkTitle')} description={t('imports.linkHint')} />
            <MetaFields meta={linkMeta} onChange={setLinkMeta} />
            {linkError ? <p role="alert" className="mt-2 text-sm text-danger">{linkError}</p> : null}
            <Button className="mt-3" variant="secondary" onClick={() => void addLink()}>
              <Link2 aria-hidden="true" className="size-4" />
              {t('imports.addLink')}
            </Button>
          </Card>
        </div>

        <Card aria-labelledby="library">
          <CardHeader id="library" title={t('imports.myLibrary')} description={t('imports.privateNote')} />
          {!items.length ? <p className="text-sm text-muted">{t('imports.empty')}</p> : null}
          <ul className="space-y-3">
            {items.map((i) => {
              const job = i.latest_job_id ? jobs[i.latest_job_id] : undefined;
              return (
                <li key={i.id} className="rounded-xl border border-border p-4" data-testid="library-item">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link to={`/imports/${i.id}`} className="font-medium underline-offset-4 hover:underline">
                      <span lang="am">{i.title_am || i.title_en}</span>
                      {i.title_am && i.title_en ? <span className="block text-sm font-normal text-muted">{i.title_en}</span> : null}
                    </Link>
                    {i.media_asset_id ? <ProcessingBadge status={i.processing_status} /> : <StatusBadge status="planned">{t('imports.linkOnly')}</StatusBadge>}
                  </div>
                  {job && (job.status === 'queued' || job.status === 'running') ? (
                    <div className="mt-2">
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress} aria-label={t('imports.processing')}>
                        <div className="h-full bg-accent" style={{ width: `${job.progress}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-muted">{job.stage ?? t('imports.status.queued')}</p>
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {i.latest_analysis_id ? <Link className={buttonClasses('primary', 'sm')} to={`/studio/song/${i.id}`}>{t('imports.practice')}</Link> : null}
                    {i.latest_analysis_id ? <Link className={buttonClasses('secondary', 'sm')} to={`/imports/${i.id}/editor`}>{t('imports.editMelody')}</Link> : null}
                    <Button size="sm" variant="ghost" onClick={() => void remove(i)} aria-label={`${t('imports.delete')} ${i.title_en ?? i.title_am ?? ''}`}>
                      <Trash2 aria-hidden="true" className="size-4" />
                      {t('imports.delete')}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}

