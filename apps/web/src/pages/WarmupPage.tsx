import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { planDailyWarmup } from '@zema/music-engine';
import { Button, Card, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { ExercisePlayer } from '../features/practice/ExercisePlayer';
import { recentDifficulties } from '../features/practice/history';
import { PageHeader } from '../layout/PageHeader';

const MINUTES = [5, 10, 15, 20, 30] as const;

export default function WarmupPage() {
  const { t } = useTranslation();
  const route = routeById('warmUp');
  const [minutes, setMinutes] = useState<(typeof MINUTES)[number]>(10);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState<Set<string>>(new Set());
  const today = new Date().toISOString().slice(0, 10);
  const plan = useMemo(() => planDailyWarmup({ date: today, minutes, recentDifficulties: recentDifficulties() }), [today, minutes]);
  const current = plan[Math.min(index, plan.length - 1)]!;
  return (
    <>
      <PageHeader title={t('nav.warmUp')} description={t('warmup.intro')} status={route.status} />
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card aria-labelledby="plan" className="h-fit">
          <h2 id="plan" className="mb-3 font-display text-lg font-semibold">{t('warmup.plan')}</h2>
          <label className="mb-3 block text-sm">
            {t('warmup.minutes')}
            <select className="field-select mt-1" value={minutes} onChange={(e) => { setMinutes(Number(e.target.value) as (typeof MINUTES)[number]); setIndex(0); }}>
              {MINUTES.map((m) => <option key={m} value={m}>{t('warmup.minuteOption', { m })}</option>)}
            </select>
          </label>
          <ol className="space-y-1">
            {plan.map((e, i) => (
              <li key={e.id}>
                <button type="button" onClick={() => setIndex(i)} aria-current={i === index ? 'step' : undefined}
                  className={cn('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm', i === index ? 'bg-accent-soft font-medium' : 'hover:bg-surface-2')}>
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-surface-3 text-xs tabular-nums">
                    {done.has(e.id) ? <Check aria-hidden="true" className="size-3.5 text-success" /> : i + 1}
                  </span>
                  {t(`exercise.title.${e.id}`)}
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted">{t('warmup.deterministic')}</p>
        </Card>
        <Card aria-labelledby="current">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="current" className="font-display text-xl font-semibold">{t(`exercise.title.${current.id}`)}</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => setIndex(index - 1)} aria-label={t('common.back')}>
                <ChevronLeft aria-hidden="true" className="size-4" />
              </Button>
              <Button size="sm" variant="secondary" onClick={() => { setDone(new Set(done).add(current.id)); setIndex(Math.min(plan.length - 1, index + 1)); }}>
                {t('warmup.markDone')}
                <ChevronRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
          <ExercisePlayer key={current.id} def={current} onFinished={() => setDone(new Set(done).add(current.id))} />
        </Card>
      </div>
    </>
  );
}
