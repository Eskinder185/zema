import { Check, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { getAcademy, getInstrument, sourceRegistry, sourceRegistryNote } from '@zema/content';
import { ALL_INSTRUMENT_EXERCISES, TRADITIONAL_COLLECTION, getInstrumentExercise, patternPreview } from '@zema/music-engine';
import type { InstrumentId, RhythmPatternDef, TuningProfile } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile, usePreferences } from '../app/store';
import { CalibrationPanel } from '../features/instruments/CalibrationPanel';
import { InstrumentPractice } from '../features/instruments/InstrumentPractice';
import { KeberoPad, StringBoard, TsenatsilPad } from '../features/instruments/Pads';
import { PatternEditor } from '../features/instruments/PatternEditor';
import { SamplesPanel } from '../features/instruments/SamplesPanel';
import { TuningStudio } from '../features/instruments/TuningStudio';
import { isInstrumentAcademy } from '../features/instruments/academies';
import { exerciseDone } from '../features/instruments/history';
import { PageHeader } from '../layout/PageHeader';
import NotFoundPage from './NotFoundPage';
import { createAudioContext } from '../features/audio/sharedContext';

type Tab = 'learn' | 'play' | 'tune' | 'calibrate' | 'sounds' | 'author' | 'sources';

function FreePlay({ instrument }: { instrument: InstrumentId }) {
  const { t } = useTranslation();
  const tunings = useProfile((s) => s.tuningProfiles);
  const activeTuning = useProfile((s) => s.activeTuning);
  const [last, setLast] = useState('');
  const isString = instrument === 'begena' || instrument === 'krar';
  const profile: TuningProfile | null = isString ? (tunings.find((p) => p.id === activeTuning[instrument]) ?? null) : null;
  const onHit = async (h: { type: string; string?: number }) => {
    setLast(h.string ? t('inst.pad.played', { what: t('inst.pad.string', { n: h.string }) }) : t('inst.pad.played', { what: t(`inst.type.${h.type}`) }));
    const { renderEventsAudio } = await import('@zema/audio-engine');
    const { stringHz } = await import('@zema/music-engine');
    if (!audio.ctx) audio.ctx = createAudioContext();
    const ctx = audio.ctx;
    if (ctx.state === 'suspended') await ctx.resume();
    const hz = h.string ? (profile ? (stringHz(profile, h.string) ?? 220) : 110 * 2 ** ((h.string - 1) * 2 / 12)) : undefined;
    const data = renderEventsAudio([{ time: 0, type: h.type, accent: true, hz }], ctx.sampleRate, 1.6);
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('inst.play.intro')}</p>
      {instrument === 'kebero' ? <KeberoPad onHit={onHit} /> : null}
      {instrument === 'tsenatsil' ? <TsenatsilPad onHit={onHit} /> : null}
      {isString ? <StringBoard instrument={instrument} strings={profile ? profile.strings.length : instrument === 'krar' ? 5 : 10} profile={profile} onHit={onHit} /> : null}
      <p role="status" aria-live="polite" className="min-h-5 text-center text-sm">
        {last}
      </p>
      <p className="text-center text-xs text-muted">{t('inst.syntheticSound')}</p>
    </div>
  );
}
const audio: { ctx: AudioContext | null } = { ctx: null };

export default function InstrumentAcademyPage({ instrument }: { instrument: InstrumentId }) {
  const { t } = useTranslation();
  const lang = usePreferences((s) => s.language);
  const academy = getAcademy(instrument)!;
  const inst = getInstrument(instrument);
  const route = routeById(instrument);
  const attempts = useProfile((s) => s.attempts);
  const manualDone = useProfile((s) => s.manualDone);
  const custom = useProfile((s) => s.customPatterns).filter((p) => p.instrument === instrument);
  const [params] = useSearchParams();
  const requested = params.get('tab');
  const [tab, setTab] = useState<Tab>(() => (requested && ['learn', 'play', 'tune', 'calibrate', 'sounds', 'author', 'sources'].includes(requested) ? (requested as Tab) : 'learn'));
  const isString = instrument === 'begena' || instrument === 'krar';
  const tabs: Tab[] = ['learn', 'play', ...(isString ? (['tune'] as Tab[]) : (['calibrate'] as Tab[])), 'sounds', 'author', 'sources'];
  const list = ALL_INSTRUMENT_EXERCISES[instrument];
  const done = list.filter((e) => exerciseDone(e.id, attempts, manualDone)).length;
  const card = (e: RhythmPatternDef) => {
    const state = exerciseDone(e.id, attempts, manualDone);
    return (
      <li key={e.id}>
        <Link to={`/academies/${instrument}/exercise/${e.id}`} className="flex h-full min-h-20 flex-col justify-between rounded-xl border border-border bg-surface p-3 hover:border-accent">
          <span className="font-mono text-sm">{patternPreview(e, 10)}</span>
          <span className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
            <span>
              {t(`inst.focus.${e.focus}`)} · {e.bpm} BPM
            </span>
            {state ? (
              <span className="inline-flex items-center gap-1 text-success">
                <Check aria-hidden="true" className="size-3.5" />
                {t(`inst.done.${state}`)}
              </span>
            ) : null}
          </span>
        </Link>
      </li>
    );
  };
  return (
    <>
      <PageHeader title={academy.name[lang]} native={lang === 'en' ? academy.name.native : undefined} description={academy.tagline[lang]} status="partial" phase={route.phase} />
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">
        <StatusBadge status="partial">{t('inst.genericBadge')}</StatusBadge>
        <span>{t('inst.bannerNoTraditional')}</span>
      </div>
      {inst?.description ? <p className="mb-4 max-w-3xl text-sm text-muted">{inst.description[lang]}</p> : null}
      <div role="tablist" aria-label={t('inst.tabsLabel')} className="mb-6 flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
        {tabs.map((tb) => (
          <button key={tb} id={`tab-${tb}`} role="tab" type="button" aria-selected={tab === tb} aria-controls={`panel-${tb}`} onClick={() => setTab(tb)} className={cn('min-h-11 rounded-md px-4 text-sm font-medium', tab === tb ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg')}>
            {t(`inst.tab.${tb}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'learn' ? (
          <div className="space-y-8">
            <p className="text-sm" data-testid="academy-progress">
              {t('inst.progress', { done, total: list.length })}
              <span className="ml-2 text-xs text-muted">{t('inst.progressNote')}</span>
            </p>
            {([1, 2, 3] as const).map((lvl) => (
              <section key={lvl} aria-labelledby={`lvl-${lvl}`}>
                <h2 id={`lvl-${lvl}`} className="mb-3 font-display text-xl font-semibold">
                  {t(`inst.level.${lvl}`)}
                  <span className="ml-2 text-sm font-normal text-muted">{t(`inst.levelGoal.${lvl}`)}</span>
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{list.filter((e) => e.level === lvl).map(card)}</ul>
              </section>
            ))}
            {custom.length ? (
              <section aria-labelledby="mine">
                <h2 id="mine" className="mb-3 font-display text-xl font-semibold">
                  {t('inst.myDrafts')}
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{custom.map(card)}</ul>
              </section>
            ) : null}
            <Card aria-labelledby="trad">
              <CardHeader id="trad" title={t('inst.traditionalTitle')} action={<StatusBadge status="review">{t('common.pendingReview')}</StatusBadge>} />
              <p className="text-sm text-muted">{t('inst.traditionalBody', { n: TRADITIONAL_COLLECTION.filter((p) => p.instrument === instrument).length })}</p>
              <Button className="mt-3" variant="secondary" size="sm" onClick={() => setTab('author')}>
                {t('inst.traditionalImport')}
              </Button>
            </Card>
          </div>
        ) : null}
        {tab === 'play' ? <FreePlay instrument={instrument} /> : null}
        {tab === 'tune' && isString ? <TuningStudio instrument={instrument} /> : null}
        {tab === 'calibrate' && (instrument === 'kebero' || instrument === 'tsenatsil') ? <CalibrationPanel instrument={instrument} /> : null}
        {tab === 'sounds' ? <SamplesPanel instrument={instrument} /> : null}
        {tab === 'author' ? <PatternEditor instrument={instrument} /> : null}
        {tab === 'sources' ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">{sourceRegistryNote}</p>
            <ul className="space-y-3">
              {sourceRegistry.map((s) => (
                <li key={s.id} className="rounded-xl border border-border p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{s.title}</span>
                    <StatusBadge status={s.class === 'generic-original' ? 'available' : 'review'}>{t(`inst.sourceClass.${s.class}`)}</StatusBadge>
                  </div>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 break-all text-xs underline">
                      {s.url}
                      <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                    </a>
                  ) : null}
                  {s.supports.length ? <p className="mt-2 text-xs">{t('inst.sourceSupports')}: {s.supports.join('; ')}</p> : null}
                  {s.caveats.length ? <p className="mt-1 text-xs text-muted">{t('inst.sourceCaveats')}: {s.caveats.join(' ')}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  );
}

export function InstrumentExercisePage() {
  const { academyId = '', exerciseId = '' } = useParams();
  const { t } = useTranslation();
  const custom = useProfile((s) => s.customPatterns);
  if (!isInstrumentAcademy(academyId)) return <NotFoundPage />;
  const def = getInstrumentExercise(exerciseId) ?? custom.find((p) => p.id === exerciseId);
  if (!def || def.instrument !== academyId) return <NotFoundPage />;
  return (
    <>
      <PageHeader title={`${t(`nav.${academyId}`)} · ${t(`inst.focus.${def.focus}`)}`} description={t('inst.exerciseIntro')} status="partial" phase={3} />
      <InstrumentPractice key={def.id} def={def} />
      <p className="mt-6 text-sm">
        <Link to={`/academies/${academyId}`} className="underline underline-offset-4">
          {t('inst.backToAcademy')}
        </Link>
      </p>
    </>
  );
}
