import { Download, Play, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { buildPattern, patternPreview, validatePatternDef } from '@zema/music-engine';
import type { InstrumentId, RhythmPatternDef } from '@zema/music-engine';
import { Button, StatusBadge, cn } from '@zema/ui';
import { useProfile } from '../../app/store';
import { acquireAudioContext, releaseAudioContext } from '../audio/sharedContext';
import { renderPatternAudio } from './sounds';

const cycle = (instrument: InstrumentId): string[] => {
  if (instrument === 'kebero') return ['.', 'l', 'L', 'r', 'R'];
  if (instrument === 'tsenatsil') return ['.', 'x', 'X'];
  const n = instrument === 'krar' ? 6 : 10;
  const base = ['.', ...Array.from({ length: n }, (_, i) => [String(i + 1), `^${i + 1}`]).flat()];
  return instrument === 'krar' ? [...base, 's', 'S', 'm', 'M'] : base;
};

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Visual step editor. Authored patterns are local DRAFTS pending review; they can never be marked as reviewed traditional content here. */
export function PatternEditor({ instrument }: { instrument: InstrumentId }) {
  const { t } = useTranslation();
  const all = useProfile((s) => s.customPatterns);
  const custom = all.filter((p) => p.instrument === instrument);
  const set = useProfile((s) => s.set);
  const [name, setName] = useState('');
  const [bpm, setBpm] = useState(70);
  const [grid, setGrid] = useState(1);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [steps, setSteps] = useState<string[]>(Array.from({ length: 8 }, () => '.'));
  const [error, setError] = useState<string | null>(null);
  const tokens = useMemo(() => cycle(instrument), [instrument]);
  const slug = (name || 'draft').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'draft';
  const draft: RhythmPatternDef = { id: `${instrument}-${slug}`, instrument, level: 1, provenance: 'unverified-draft', bpm, beatsPerBar, grid, steps: steps.join(' '), focus: 'custom', review: 'pending' };

  const save = () => {
    try {
      const p = validatePatternDef(draft);
      set({ customPatterns: [...useProfile.getState().customPatterns.filter((c) => c.id !== p.id), p] });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const preview = async () => {
    try {
      const built = buildPattern(validatePatternDef(draft), 1, 1);
      const ctx = acquireAudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      const data = renderPatternAudio(built, ctx.sampleRate, null);
      const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => void releaseAudioContext();
      src.start();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const importFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as { patterns?: unknown[] };
      if (!Array.isArray(data.patterns) || data.patterns.length > 200) throw new RangeError('Invalid package');
      const valid = data.patterns.map(validatePatternDef).filter((p) => p.instrument === instrument);
      set({ customPatterns: [...useProfile.getState().customPatterns.filter((c) => !valid.some((v) => v.id === c.id)), ...valid] });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const resize = (n: number) => setSteps((s) => (n <= s.length ? s.slice(0, n) : [...s, ...Array.from({ length: n - s.length }, () => '.')]));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('inst.author.intro')}</p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>
          {t('inst.author.name')}
          <input className="field-select mt-1 w-44" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          BPM
          <input type="number" min={20} max={240} className="field-select mt-1 w-20" value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
        </label>
        <label>
          {t('inst.author.grid')}
          <select className="field-select mt-1 w-28" value={grid} onChange={(e) => setGrid(Number(e.target.value))}>
            {[1, 2, 3, 4].map((g) => (
              <option key={g} value={g}>
                {t(`inst.author.gridOption.${g}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('inst.author.beatsPerBar')}
          <input type="number" min={1} max={12} className="field-select mt-1 w-20" value={beatsPerBar} onChange={(e) => setBeatsPerBar(Number(e.target.value))} />
        </label>
        <label>
          {t('inst.author.steps')}
          <select className="field-select mt-1 w-24" value={steps.length} onChange={(e) => resize(Number(e.target.value))}>
            {[4, 8, 12, 16, 24, 32].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="group" aria-label={t('inst.author.gridLabel')} className="flex flex-wrap gap-1.5">
        {steps.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-label={t('inst.author.step', { n: i + 1, value: s === '.' ? t('inst.author.rest') : s })}
            onClick={() => setSteps((cur) => cur.map((x, k) => (k === i ? tokens[(tokens.indexOf(x) + 1) % tokens.length]! : x)))}
            className={cn('size-11 rounded-lg border text-sm font-semibold', s === '.' ? 'border-border text-muted' : 'border-primary bg-accent-soft', i % (grid * beatsPerBar) === 0 && 'ring-2 ring-border-strong')}
          >
            {s}
          </button>
        ))}
      </div>
      <p className="font-mono text-xs text-muted">{patternPreview(draft, 40)}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void preview()}>
          <Play aria-hidden="true" className="size-4" />
          {t('inst.author.preview')}
        </Button>
        <Button onClick={save}>{t('inst.author.saveDraft')}</Button>
        <Button variant="ghost" onClick={() => download(`zema-${instrument}-patterns.json`, { schema: 'zema.pattern-package/1', patterns: custom })} disabled={!custom.length}>
          <Download aria-hidden="true" className="size-4" />
          {t('inst.author.export')}
        </Button>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium">
          <Upload aria-hidden="true" className="size-4" />
          {t('inst.author.import')}
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            data-testid="pattern-import"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <ul className="space-y-2" aria-label={t('inst.author.drafts')}>
        {custom.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
            <span>
              <span className="font-mono">{patternPreview(p, 16)}</span> <span className="text-muted">· {p.id}</span>
            </span>
            <span className="flex items-center gap-2">
              <StatusBadge status="review">{t('inst.author.pendingReview')}</StatusBadge>
              <Button size="sm" variant="ghost" onClick={() => set({ customPatterns: useProfile.getState().customPatterns.filter((c) => c.id !== p.id) })}>
                {t('editor.remove')}
              </Button>
            </span>
          </li>
        ))}
        {!custom.length ? <li className="text-sm text-muted">{t('inst.author.noDrafts')}</li> : null}
      </ul>
      <p className="text-xs text-muted">{t('inst.author.reviewNote')}</p>
    </div>
  );
}
