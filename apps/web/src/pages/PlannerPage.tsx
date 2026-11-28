import { Check, ChevronRight, Repeat2, RotateCcw, SkipForward } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { SESSION_MINUTES, buildSessionPlan, replacementCandidates } from '@zema/music-engine';
import type { AcademyKey, PlanItem, SessionMinutes } from '@zema/music-engine';
import { Button, Card, StatusBadge, buttonClasses, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import type { PlanState } from '../app/store';
import { useProfile } from '../app/store';
import { keyLabel } from '../features/learning/labels';
import { useLearning } from '../features/learning/useLearning';
import { useSongs } from '../features/learning/useSongs';
import { PageHeader } from '../layout/PageHeader';

const today = () => new Date().toISOString().slice(0, 10);

export default function PlannerPage() {
  const { t, i18n } = useTranslation();
  const route = routeById('planner');
  const { attempts, marks } = useLearning();
  const learner = useProfile((s) => s.learner);
  const stored = useProfile((s) => s.planState);
  const set = useProfile((s) => s.set);
  const { items: songs } = useSongs();
  const date = today();
  const state: PlanState = stored && stored.date === date ? stored : { date, minutes: learner.practiceMinutes, skipped: [], replacements: {}, done: [] };
  const save = (patch: Partial<PlanState>) => set({ planState: { ...state, ...patch } });
  const academies: AcademyKey[] = learner.focusAcademies.length ? learner.focusAcademies : ['mezmur'];
  const songRefs = useMemo(
    () => songs.filter((s) => s.processing_status === 'ready' || s.latest_analysis_id).map((s) => ({ id: s.id, lastPracticedAt: attempts.find((a) => a.key === `song:${s.id}`)?.createdAt ?? null })),
    [songs, attempts],
  );
  // Cheap, deterministic and always current: rebuilt from the recorded attempts on every render.
  const plan = buildSessionPlan({ date, minutes: state.minutes, academies, attempts, marks, songs: songRefs, skipped: state.skipped, replacements: state.replacements });
  const songTitle = (key: string): string | undefined => {
    const song = songs.find((x) => `song:${x.id}` === key);
    if (!song) return undefined;
    return (i18n.language === 'am' ? (song.title_am ?? song.title_en) : (song.title_en ?? song.title_am)) ?? undefined;
  };
  const title = (key: string) => keyLabel(t, key, songTitle(key));
  const doneCount = plan.items.filter((i) => state.done.includes(i.id)).length;
  const replace = (item: PlanItem, key: string) => save({ replacements: { ...state.replacements, [item.id]: key } });

  return (
    <>
      <PageHeader title={t('nav.planner')} description={t('plan.intro')} status={route.status} />
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card aria-labelledby="plan-settings" className="h-fit">
          <h2 id="plan-settings" className="mb-3 font-display text-lg font-semibold">
            {t('plan.settings')}
          </h2>
          <label className="block text-sm">
            {t('plan.minutes')}
            <select className="field-select mt-1" value={state.minutes} onChange={(e) => save({ minutes: Number(e.target.value) as SessionMinutes, skipped: [], replacements: {}, done: [] })}>
              {SESSION_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {t('plan.minuteOption', { m })}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-3 text-sm text-muted">{t('plan.total', { m: plan.totalMinutes, budget: state.minutes })}</p>
          <p className="mt-1 text-sm" role="status">
            {t('plan.progress', { done: doneCount, n: plan.items.length })}
          </p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => save({ skipped: [], replacements: {}, done: [] })}>
            <RotateCcw aria-hidden="true" className="size-4" />
            {t('plan.reset')}
          </Button>
          <p className="mt-4 text-xs text-muted">{t('plan.deterministic')}</p>
        </Card>
        <div className="space-y-4">
          <ol className="space-y-3" aria-label={t('plan.listLabel')}>
            {plan.items.map((item, i) => {
              const done = state.done.includes(item.id);
              const options = item.slot === 'review' ? [] : replacementCandidates(item, { attempts, marks });
              return (
                <li key={item.id} className={cn('rounded-xl border bg-surface p-4', done ? 'border-success/40 bg-success-soft/30' : 'border-border')} data-testid={`plan-item-${item.slot}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">
                        {i + 1}. {t(`plan.slot.${item.slot}`)} · {t('plan.itemMinutes', { m: item.minutes })}
                        {item.spaced ? <StatusBadge status="partial">{t('plan.spaced')}</StatusBadge> : null}
                        {item.replaced ? <StatusBadge status="review">{t('plan.replaced')}</StatusBadge> : null}
                      </p>
                      <h3 className="mt-1 font-display text-lg font-semibold">{title(item.key)}</h3>
                      <p className="text-sm text-muted">{t(`plan.reason.${item.reason}`, item.reasonParams)}</p>
                    </div>
                    <Link to={item.route} className={buttonClasses('primary', 'sm')}>
                      {t('plan.start')}
                      <ChevronRight aria-hidden="true" className="size-4" />
                    </Link>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" aria-pressed={done} onClick={() => save({ done: done ? state.done.filter((d) => d !== item.id) : [...state.done, item.id] })}>
                      <Check aria-hidden="true" className="size-4" />
                      {done ? t('plan.undone') : t('plan.markDone')}
                    </Button>
                    {item.slot !== 'review' ? (
                      <Button size="sm" variant="ghost" onClick={() => save({ skipped: [...state.skipped, item.id] })}>
                        <SkipForward aria-hidden="true" className="size-4" />
                        {t('plan.skip')}
                      </Button>
                    ) : null}
                    {options.length ? (
                      <label className="inline-flex items-center gap-2 text-sm">
                        <Repeat2 aria-hidden="true" className="size-4 text-muted" />
                        <span className="sr-only">{t('plan.replace')}</span>
                        <select className="field-select max-w-56" value="" aria-label={`${t('plan.replace')}: ${title(item.key)}`} onChange={(e) => e.target.value && replace(item, e.target.value)}>
                          <option value="">{t('plan.replaceWith')}</option>
                          {options.map((k) => (
                            <option key={k} value={k}>
                              {keyLabel(t, k)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
          {plan.omitted.length ? (
            <Card aria-labelledby="omitted-title">
              <h2 id="omitted-title" className="font-display text-lg font-semibold">
                {t('plan.omittedTitle')}
              </h2>
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {plan.omitted.map((o) => (
                  <li key={o.slot}>
                    <strong className="font-medium text-fg">{t(`plan.slot.${o.slot}`)}:</strong> {t(`plan.omitted.${o.because}`)}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
