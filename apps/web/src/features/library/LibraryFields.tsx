import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryItemMeta } from '@zema/contracts';
import { StatusBadge, cn } from '@zema/ui';

const RIGHTS = ['own-recording', 'permission-granted', 'public-domain', 'personal-use-only', 'unknown'] as const;
const CONTEXTS = ['devotional-mezmur', 'liturgical-zema', 'other', 'unspecified'] as const;

export function ProcessingBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const map: Record<string, 'available' | 'partial' | 'planned' | 'review'> = {
    ready: 'available',
    unreliable: 'review',
    failed: 'review',
    queued: 'partial',
    processing: 'partial',
    none: 'planned',
  };
  return <StatusBadge status={map[status] ?? 'planned'}>{t(`imports.status.${status}`)}</StatusBadge>;
}

export function MetaFields({ meta, onChange, compact = false }: { meta: LibraryItemMeta; onChange: (m: LibraryItemMeta) => void; compact?: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const field = (key: keyof LibraryItemMeta, label: string, props: Record<string, unknown> = {}) => (
    <label className="block text-sm" htmlFor={`${id}-${String(key)}`}>
      {label}
      <input
        id={`${id}-${String(key)}`}
        className="field-select mt-1"
        value={(meta[key] as string | null | undefined) ?? ''}
        onChange={(e) => onChange({ ...meta, [key]: e.target.value || null })}
        {...props}
      />
    </label>
  );
  return (
    <div className={cn('grid gap-3', compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2')}>
      {field('title_am', t('imports.meta.titleAm'), { lang: 'am' })}
      {field('title_en', t('imports.meta.titleEn'))}
      {field('transliteration', t('imports.meta.transliteration'))}
      {field('performer', t('imports.meta.performer'))}
      <label className="block text-sm">
        {t('imports.meta.rights')}
        <select className="field-select mt-1" value={meta.rights_status ?? 'unknown'} onChange={(e) => onChange({ ...meta, rights_status: e.target.value as LibraryItemMeta['rights_status'] })}>
          {RIGHTS.map((r) => <option key={r} value={r}>{t(`imports.rights.${r}`)}</option>)}
        </select>
      </label>
      <label className="block text-sm">
        {t('imports.meta.context')}
        <select className="field-select mt-1" value={meta.context ?? 'unspecified'} onChange={(e) => onChange({ ...meta, context: e.target.value as LibraryItemMeta['context'], adaptation_allowed: e.target.value === 'liturgical-zema' ? false : meta.adaptation_allowed })}>
          {CONTEXTS.map((c) => <option key={c} value={c}>{t(`imports.context.${c}`)}</option>)}
        </select>
      </label>
      {!compact ? (
        <>
          {field('category', t('imports.meta.category'))}
          {field('source_attribution', t('imports.meta.source'))}
          {field('external_url', t('imports.meta.url'), { type: 'url', placeholder: 'https://' })}
          <label className="block text-sm">
            {t('imports.meta.difficulty')}
            <select className="field-select mt-1" value={meta.difficulty ?? ''} onChange={(e) => onChange({ ...meta, difficulty: e.target.value ? Number(e.target.value) : null })}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="block text-sm sm:col-span-2">
            {t('imports.meta.lyrics')}
            <textarea className="field-select mt-1 min-h-24 py-2" lang="am" value={meta.lyrics?.am ?? ''} onChange={(e) => onChange({ ...meta, lyrics: { ...meta.lyrics, am: e.target.value } })} />
          </label>
        </>
      ) : null}
    </div>
  );
}

