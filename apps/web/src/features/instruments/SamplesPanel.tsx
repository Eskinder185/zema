import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, StatusBadge } from '@zema/ui';
import { deleteSample, getSample, putSample, sampleKey } from './sounds';
import type { StoredSample } from './sounds';
import { createAudioContext } from '../audio/sharedContext';

const TYPES: Record<string, string[]> = { kebero: ['left', 'right'], tsenatsil: ['shake'], begena: ['string'], krar: ['string', 'strum', 'mute'] };

/** Import workflow for licensed or self-recorded one-shot samples (stored only in this browser). */
export function SamplesPanel({ instrument }: { instrument: string }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<Record<string, StoredSample | null>>({});
  const [license, setLicense] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reload = async () => {
    const out: Record<string, StoredSample | null> = {};
    for (const type of TYPES[instrument] ?? []) out[type] = (await getSample(sampleKey(instrument, type)).catch(() => undefined)) ?? null;
    setItems(out);
  };
  useEffect(() => {
    const id = setTimeout(() => void reload(), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on instrument change only
  }, [instrument]);
  const importSample = async (type: string, file: File) => {
    try {
      if (file.size > 5 * 1024 * 1024) throw new RangeError(t('inst.samples.tooLarge'));
      if (!license.trim()) throw new RangeError(t('inst.samples.licenseRequired'));
      const ctx = createAudioContext();
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      void ctx.close();
      if (buf.duration > 6) throw new RangeError(t('inst.samples.tooLong'));
      await putSample(sampleKey(instrument, type), {
        samples: buf.getChannelData(0).slice(),
        sampleRate: buf.sampleRate,
        filename: file.name.slice(0, 120),
        license: license.trim().slice(0, 300),
        importedAt: new Date().toISOString(),
      });
      setError(null);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('inst.samples.intro')}</p>
      <label className="block text-sm">
        {t('inst.samples.license')}
        <input className="field-select mt-1" value={license} onChange={(e) => setLicense(e.target.value)} placeholder={t('inst.samples.licensePlaceholder')} />
      </label>
      <ul className="space-y-2">
        {(TYPES[instrument] ?? []).map((type) => (
          <li key={type} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3 text-sm">
            <span className="min-w-28 font-medium">{t(`inst.type.${type}`)}</span>
            {items[type] ? (
              <StatusBadge status="available">
                {t('inst.samples.userSample')}: {items[type]!.filename}
              </StatusBadge>
            ) : (
              <StatusBadge status="planned">{t('inst.samples.synthetic')}</StatusBadge>
            )}
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3 font-medium">
              {t('inst.samples.import')}
              <input
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importSample(type, f);
                  e.target.value = '';
                }}
              />
            </label>
            {items[type] ? (
              <Button size="sm" variant="ghost" onClick={() => void deleteSample(sampleKey(instrument, type)).then(reload)}>
                {t('imports.delete')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-muted">{t('inst.samples.note')}</p>
    </div>
  );
}
