import { RotateCcw, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { LibraryItemMeta } from '@zema/contracts';
import { midiToNote } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, buttonClasses } from '@zema/ui';
import { SongExtras } from '../features/library/SongExtras';
import { useLibraryItem } from '../features/library/useLibraryItem';
import type { LoadedItem } from '../features/library/useLibraryItem';
import { PageHeader } from '../layout/PageHeader';
import { api, apiUrl } from '../lib/api';
import { MetaFields, ProcessingBadge } from '../features/library/LibraryFields';

function metaFromItem(i: LoadedItem['item']): LibraryItemMeta {
  return {
    title_am: i.title_am, title_en: i.title_en, alt_titles: i.alt_titles, transliteration: i.transliteration, performer: i.performer,
    language: i.language, category: i.category, difficulty: i.difficulty, context: i.context as LibraryItemMeta['context'],
    source_attribution: i.source_attribution, external_url: i.external_url, rights_status: i.rights_status as LibraryItemMeta['rights_status'],
    lyrics: i.lyrics, teacher_notes: i.teacher_notes, adaptation_allowed: i.adaptation_allowed,
  };
}

export default function ImportDetailPage() {
  const { itemId } = useParams();
  const { t } = useTranslation();
  const { data, error, reload } = useLibraryItem(itemId);
  if (error) return <p role="alert" className="text-danger">{error}</p>;
  if (!data) return <p className="text-muted">{t('common.loading')}</p>;
  return <ImportDetail key={`${data.item.id}-${data.item.updated_at}`} data={data} reload={reload} />;
}

function ImportDetail({ data, reload }: { data: LoadedItem; reload: () => Promise<void> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<LibraryItemMeta>(() => metaFromItem(data.item));
  const [urls, setUrls] = useState<{ original?: string; playback?: string }>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const i = data.item;
    let cancelled = false;
    (async () => {
      const out: { original?: string; playback?: string } = {};
      if (i.media_asset_id) out.original = apiUrl((await api.mediaUrl(i.media_asset_id)).url);
      if (i.playback_asset_id) out.playback = apiUrl((await api.mediaUrl(i.playback_asset_id)).url);
      if (!cancelled) setUrls(out);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [data]);

  useEffect(() => {
    if (!['queued', 'processing'].includes(data.item.processing_status)) return;
    const id = setInterval(() => void reload(), 2000);
    return () => clearInterval(id);
  }, [data, reload]);

  const { item, analysis } = data;
  const report = analysis?.report as Record<string, never> | undefined;
  const range = analysis?.summary?.melody_range as { low_midi: number; high_midi: number } | null | undefined;

  const save = async () => {
    await api.updateLibraryItem(item.id, meta);
    setSaved(true);
    void reload();
  };

  return (
    <>
      <PageHeader title={item.title_am || item.title_en || ''} description={item.title_am ? item.title_en ?? undefined : undefined} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card aria-labelledby="listen">
            <CardHeader id="listen" title={t('imports.detail.listen')} action={item.media_asset_id ? <ProcessingBadge status={item.processing_status} /> : <StatusBadge status="planned">{t('imports.linkOnly')}</StatusBadge>} />
            {urls.playback ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption -- lyrics are shown in the studio
              <audio controls src={urls.playback} className="w-full" aria-label={t('imports.detail.playback')} data-testid="playback-audio" />
            ) : urls.original ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption -- original upload
              <audio controls src={urls.original} className="w-full" aria-label={t('imports.detail.original')} />
            ) : null}
            {item.external_url ? (
              <p className="mt-3 text-sm">
                {t('imports.detail.external')}: <a className="underline" href={item.external_url} target="_blank" rel="noopener noreferrer">{item.external_url}</a>
                <span className="block text-xs text-muted">{t('imports.detail.externalNote')}</span>
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {item.latest_analysis_id ? <Link className={buttonClasses('primary')} to={`/studio/song/${item.id}`}>{t('imports.practice')}</Link> : null}
              {item.latest_analysis_id ? <Link className={buttonClasses('secondary')} to={`/imports/${item.id}/editor`}>{t('imports.editMelody')}</Link> : null}
              {item.media_asset_id ? (
                <Button variant="ghost" onClick={() => void api.reanalyze(item.id).then(reload)}>
                  <RotateCcw aria-hidden="true" className="size-4" />
                  {t('imports.detail.reanalyze')}
                </Button>
              ) : null}
            </div>
          </Card>
          <Card aria-labelledby="meta">
            <CardHeader id="meta" title={t('imports.detail.metadata')} />
            <MetaFields meta={meta} onChange={(m) => { setMeta(m); setSaved(false); }} />
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={meta.adaptation_allowed ?? true} onChange={(e) => setMeta({ ...meta, adaptation_allowed: e.target.checked })} />
              {t('imports.meta.adaptation')}
            </label>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => void save()}>
                <Save aria-hidden="true" className="size-4" />
                {saved ? t('imports.detail.saved') : t('imports.detail.save')}
              </Button>
              <Button variant="danger" onClick={() => { if (window.confirm(t('imports.deleteConfirm'))) void api.deleteLibraryItem(item.id).then(() => navigate('/imports')); }}>
                <Trash2 aria-hidden="true" className="size-4" />
                {t('imports.delete')}
              </Button>
            </div>
          </Card>
          <SongExtras itemId={item.id} range={range} />
        </div>
        <Card aria-labelledby="report">
          <CardHeader id="report" title={t('imports.detail.report')} />
          {!analysis ? (
            <p className="text-sm text-muted">{item.processing_status === 'failed' ? t('imports.detail.failed') : item.media_asset_id ? t('imports.detail.pending') : t('imports.detail.notAnalysable')}</p>
          ) : (
            <dl className="space-y-2 text-sm" data-testid="analysis-report">
              <div className="flex justify-between gap-3"><dt className="text-muted">{t('imports.detail.reliability')}</dt><dd>{analysis.reliable ? t('imports.detail.reliable') : t('imports.detail.unreliable')}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">{t('imports.detail.texture')}</dt><dd>{t(`imports.texture.${String((report?.texture as unknown as { label: string })?.label ?? 'difficult')}`)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">{t('imports.detail.phrases')}</dt><dd className="tabular-nums">{String(report?.phrases ?? '—')}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">{t('imports.detail.range')}</dt><dd>{range ? `${midiToNote(range.low_midi).label} – ${midiToNote(range.high_midi).label}` : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">{t('imports.detail.verification')}</dt><dd>{data.activeVersion?.status === 'approved' ? t('imports.detail.approved', { v: data.activeVersion.version }) : t('imports.detail.unverified')}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">{t('imports.detail.quality')}</dt><dd className="tabular-nums">SNR {Number((report?.quality as unknown as { snr_db: number })?.snr_db ?? 0).toFixed(0)} dB</dd></div>
              {report?.recommendation ? <p className="rounded-lg bg-warning-soft p-3 text-warning">{String(report.recommendation)}</p> : null}
              {report?.rights_warning ? <p className="rounded-lg bg-warning-soft p-3 text-warning">{String(report.rights_warning)}</p> : null}
              <p className="text-xs text-muted">{t('imports.detail.separation')}</p>
            </dl>
          )}
        </Card>
      </div>
    </>
  );
}
