import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  attemptAcademy, beforeAfter, coachOverview, compatibleSeries, consistency, goalProgress, perAcademy, personalBests, practiceCalendar, recurringDifficulties, reviewSchedule, totals,
  weeklySummary,
} from '@zema/music-engine';
import type { AcademyKey, CoachAdvice, LearningGoal } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { usePreferences, useProfile } from '../app/store';
import { useAiExplain } from '../features/ai/useAiExplain';
import { Sparkline } from '../features/learning/Sparkline';
import { adviceRoute, keyLabel } from '../features/learning/labels';
import { useLearning } from '../features/learning/useLearning';
import { PageHeader } from '../layout/PageHeader';

const FRACTION = new Set(['pitchAccuracy', 'startNote', 'direction', 'stability', 'timing', 'completion', 'precision', 'recall']);
const fmt = (metric: string, v: number) => (FRACTION.has(metric) ? `${Math.round(v * 100)}%` : metric === 'overall' ? `${Math.round(v)}` : `${Math.round(v * 10) / 10}`);
const mondayOf = (d: Date) => {
  const day = (d.getDay() + 6) % 7;
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(m.getDate()).padStart(2, '0')}`;
};
const minutes = (sec: number) => Math.round(sec / 60);

export function AdviceCard({ a, advanced }: { a: CoachAdvice; advanced: boolean }) {
  const { t } = useTranslation();
  const ai = useAiExplain();
  return (
    <li className="rounded-xl border border-border bg-surface p-4" data-testid={`advice-${a.ruleId}`}>
      <p className="font-medium">{t(a.what, a.params)}</p>
      <dl className="mt-2 grid gap-1 text-sm">
        <div>
          <dt className="inline font-medium">{t('progress.advice.where')}: </dt>
          <dd className="inline text-muted">{a.where.phrase === null ? keyLabel(t, a.key) : `${keyLabel(t, a.key)} · ${t('progress.advice.phrase', { n: a.where.phrase + 1 })}`}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t('progress.advice.why')}: </dt>
          <dd className="inline text-muted">{t(a.why, a.params)}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t('progress.advice.how')}: </dt>
          <dd className="inline text-muted">{t(a.how, a.params)}</dd>
        </div>
        <div>
          <dt className="inline font-medium">{t('progress.advice.trend')}: </dt>
          <dd className="inline text-muted">{a.trend.state === 'unknown' ? t('progress.advice.trendUnknown') : t(`progress.advice.trends.${a.trend.state}`, { delta: Math.abs(a.trend.delta ?? 0) })}</dd>
        </div>
      </dl>
      <Link to={adviceRoute(a)} className="mt-3 inline-flex min-h-9 items-center rounded-lg border border-border bg-surface-2 px-3 text-sm font-medium hover:border-accent">
        {t(`progress.advice.action.${a.action.type}`, { speed: a.action.type === 'slower-practice' ? Math.round(a.action.speed * 100) : 0 })}
      </Link>
      {ai.available ? (
        <div className="mt-3 text-sm">
          <Button size="sm" variant="ghost" disabled={ai.state.status === 'loading'} onClick={() => void ai.explain([a])}>
            {t('progress.advice.aiExplain')}
          </Button>
          {ai.state.status === 'done' ? (
            <p className="mt-2 rounded-lg bg-surface-2 p-3" data-testid="ai-text">
              {ai.state.text}
              <span className="mt-1 block text-xs text-muted">{t('progress.advice.aiLabel')}</span>
            </p>
          ) : null}
          {ai.state.status === 'unavailable' ? <p role="status" className="mt-2 text-xs text-muted">{t('progress.advice.aiUnavailable')}</p> : null}
        </div>
      ) : null}
      {advanced ? (
        <details className="mt-3 text-xs text-muted">
          <summary className="cursor-pointer">{t('progress.advice.traceable')}</summary>
          <p>
            {t('progress.advice.rule')}: {a.ruleId} · {t('progress.advice.confidence')}: {Math.round(a.confidence * 100)}% · {t('progress.advice.priority')}: {a.priority}
          </p>
          <ul className="list-disc pl-5">
            {a.inputs.map((i) => (
              <li key={i.name}>
                {i.name} = {String(i.value)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

function Calendar({ month, setMonth }: { month: Date; setMonth: (d: Date) => void }) {
  const { t, i18n } = useTranslation();
  const { attempts } = useLearning();
  const cal = practiceCalendar(attempts);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const key = (d: number) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const monthName = first.toLocaleDateString(i18n.language === 'am' ? 'am-ET' : 'en', { month: 'long', year: 'numeric' });
  const wd = [1, 2, 3, 4, 5, 6, 7].map((d) => new Date(2024, 0, d).toLocaleDateString(i18n.language === 'am' ? 'am-ET' : 'en', { weekday: 'short' }));
  return (
    <Card aria-labelledby="cal-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="cal-title" className="font-display text-lg font-semibold">
          {t('progress.calendar')} · <span data-testid="cal-month">{monthName}</span>
        </h2>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" aria-label={t('progress.prevMonth')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>
          <Button size="sm" variant="ghost" aria-label={t('progress.nextMonth')} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>
      <table className="w-full table-fixed text-center text-sm">
        <caption className="sr-only">{t('progress.calendarCaption', { month: monthName })}</caption>
        <thead>
          <tr>
            {wd.map((d) => (
              <th key={d} scope="col" className="pb-1 text-xs font-medium text-muted">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={i}>
              {w.map((d, j) => {
                const s = d ? cal.get(key(d)) : undefined;
                return (
                  <td key={j} className="p-0.5">
                    {d ? (
                      <div
                        className={cn('flex min-h-11 flex-col items-center justify-center rounded-lg border text-xs', s ? 'border-accent bg-accent-soft font-medium' : 'border-border/60 text-muted')}
                        aria-label={s ? t('progress.dayPracticed', { day: d, n: s.attempts, min: minutes(s.seconds) }) : t('progress.dayEmpty', { day: d })}
                      >
                        <span>{d}</span>
                        {s ? <span aria-hidden="true">×{s.attempts}</span> : null}
                      </div>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">{t('progress.calendarNote')}</p>
    </Card>
  );
}

function Goals() {
  const { t } = useTranslation();
  const { attempts, marks } = useLearning();
  const goals = useProfile((s) => s.learningGoals);
  const set = useProfile((s) => s.set);
  const [kind, setKind] = useState<LearningGoal['kind']>('days-per-week');
  const [target, setTarget] = useState(3);
  const [academy, setAcademy] = useState<AcademyKey | ''>('');
  const progress = goalProgress(goals, attempts, marks);
  return (
    <Card aria-labelledby="goals-title">
      <CardHeader id="goals-title" title={t('progress.goals')} description={t('progress.goalsNote')} />
      <ul className="space-y-3">
        {progress.map(({ goal, have, met }) => (
          <li key={goal.id} className="rounded-lg bg-surface-2 p-3 text-sm" data-testid="goal">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{t(`progress.goalKind.${goal.kind}`, { target: goal.target, academy: goal.academy ? t(`nav.${goal.academy}`) : t('progress.allAcademies') })}</span>
              <Button size="sm" variant="ghost" aria-label={t('progress.removeGoal')} onClick={() => set({ learningGoals: goals.filter((g) => g.id !== goal.id) })}>
                <Trash2 aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={goal.target} aria-valuenow={Math.min(have, goal.target)} aria-label={t('progress.goalProgress', { have, target: goal.target })} className="mt-2 h-2 overflow-hidden rounded-full bg-border">
              <div className="h-full bg-accent" style={{ width: `${Math.min(100, (have / goal.target) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">{t('progress.goalProgress', { have, target: goal.target })}{met ? ` · ${t('progress.goalMet')}` : ''}</p>
          </li>
        ))}
      </ul>
      {!goals.length ? <p className="text-sm text-muted">{t('progress.noGoals')}</p> : null}
      <form
        className="mt-4 flex flex-wrap items-end gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          set({ learningGoals: [...goals, { id: crypto.randomUUID(), kind, target: Math.max(1, target), ...(kind === 'competencies' && academy ? { academy } : {}) }] });
        }}
      >
        <label>
          {t('progress.goalType')}
          <select className="field-select mt-1" value={kind} onChange={(e) => setKind(e.target.value as LearningGoal['kind'])}>
            {(['days-per-week', 'minutes-per-week', 'competencies'] as const).map((k) => (
              <option key={k} value={k}>
                {t(`progress.goalKindShort.${k}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('progress.goalTarget')}
          <input type="number" min={1} max={kind === 'days-per-week' ? 7 : 999} className="field-select mt-1 w-24" value={target} onChange={(e) => setTarget(Number(e.target.value))} />
        </label>
        {kind === 'competencies' ? (
          <label>
            {t('progress.goalAcademy')}
            <select className="field-select mt-1" value={academy} onChange={(e) => setAcademy(e.target.value as AcademyKey | '')}>
              <option value="">{t('progress.allAcademies')}</option>
              {(['mezmur', 'kebero', 'tsenatsil', 'begena', 'krar'] as const).map((a) => (
                <option key={a} value={a}>
                  {t(`nav.${a}`)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button type="submit" variant="secondary">
          {t('progress.addGoal')}
        </Button>
      </form>
    </Card>
  );
}

export default function ProgressPage() {
  const { t, i18n } = useTranslation();
  const route = routeById('history');
  const { attempts, marks, progress } = useLearning();
  const advanced = usePreferences((s) => s.detailMode) === 'advanced';
  const [month, setMonth] = useState(() => new Date());
  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const [scope, setScope] = useState<AcademyKey | 'all'>('all');
  const metrics = ['overall', ...new Set(attempts.flatMap((a) => Object.keys(a.dimensions ?? {}).filter((k) => typeof a.dimensions?.[k] === 'number')))];
  const [metric, setMetric] = useState('overall');
  const [compareKey, setCompareKey] = useState('');
  const locale = i18n.language === 'am' ? 'am-ET' : 'en';
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: 'short', day: 'numeric' });

  if (!attempts.length)
    return (
      <>
        <PageHeader title={t('nav.history')} description={t('progress.intro')} status={route.status} />
        <Card aria-labelledby="empty-title">
          <h2 id="empty-title" className="font-display text-xl font-semibold">
            {t('progress.emptyTitle')}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('progress.emptyBody')}</p>
          <Link to="/practice-plan" className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-accent bg-accent-soft px-4 text-sm font-medium">
            {t('progress.openPlan')}
          </Link>
        </Card>
        <div className="mt-6">
          <Goals />
        </div>
      </>
    );

  const tot = totals(attempts);
  const cons = consistency(attempts);
  const wk = weeklySummary(attempts, marks, week);
  const series = compatibleSeries(attempts, metric, (a) => scope === 'all' || attemptAcademy(a) === scope);
  const bests = personalBests(attempts).slice(0, 5);
  const comparable = [...new Set(attempts.map((a) => a.key))].map((k) => beforeAfter(attempts, k)).filter((x): x is NonNullable<typeof x> => x !== null);
  const chosen = comparable.find((c) => c.key === compareKey) ?? comparable[0];
  const phrases = reviewSchedule(attempts).filter((r) => r.phraseIndex !== null).slice(0, 8);
  const advice = coachOverview(attempts, 4);
  const recurring = recurringDifficulties(attempts);
  const acad = perAcademy(attempts, marks);
  const shiftWeek = (n: number) => setWeek(mondayOf(new Date(new Date(`${week}T12:00:00`).getTime() + n * 7 * 86_400_000)));

  return (
    <>
      <PageHeader title={t('nav.history')} description={t('progress.intro')} status={route.status} />
      <div className="space-y-6">
        <section aria-labelledby="sum-title" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 id="sum-title" className="sr-only">
            {t('progress.summary')}
          </h2>
          {[
            [t('progress.statDays'), `${cons.daysPracticed} / ${cons.windowDays}`],
            [t('progress.statAttempts'), `${tot.attempts}`],
            [t('progress.statScored'), `${tot.scored}`],
            [t('progress.statTime'), tot.seconds ? t('progress.minutes', { m: minutes(tot.seconds) }) : t('progress.notRecorded')],
          ].map(([label, value]) => (
            <Card key={label} className="!p-4">
              <p className="text-xs text-muted">{label}</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</p>
            </Card>
          ))}
          <p className="text-xs text-muted sm:col-span-2 lg:col-span-4">
            {t('progress.statNote', { insufficient: tot.insufficient, unknown: tot.attemptsWithoutDuration })} {t('progress.noStreaks')}
          </p>
        </section>

        {advice.length ? (
          <section aria-labelledby="coach-title">
            <h2 id="coach-title" className="mb-1 font-display text-xl font-semibold">
              {t('progress.coachTitle')}
            </h2>
            <p className="mb-3 text-sm text-muted">{t('progress.coachNote')}</p>
            <ul className="grid gap-3 lg:grid-cols-2">
              {advice.map((a) => (
                <AdviceCard key={`${a.ruleId}-${a.key}`} a={a} advanced={advanced} />
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-sm text-muted">{t('progress.coachNone')}</p>
        )}

        <Card aria-labelledby="week-title">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="week-title" className="font-display text-lg font-semibold">
              {t('progress.week')}: <span data-testid="week-start">{date(`${week}T12:00:00`)}</span>
            </h2>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" aria-label={t('progress.prevWeek')} onClick={() => shiftWeek(-1)}>
                <ChevronLeft aria-hidden="true" className="size-4" />
              </Button>
              <Button size="sm" variant="ghost" aria-label={t('progress.nextWeek')} onClick={() => shiftWeek(1)}>
                <ChevronRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
            <div><dt className="text-muted">{t('progress.statDaysShort')}</dt><dd className="font-medium">{wk.daysPracticed}</dd></div>
            <div><dt className="text-muted">{t('progress.statAttempts')}</dt><dd className="font-medium">{wk.attempts}</dd></div>
            <div><dt className="text-muted">{t('progress.statTime')}</dt><dd className="font-medium">{wk.seconds ? t('progress.minutes', { m: minutes(wk.seconds) }) : t('progress.notRecorded')}</dd></div>
            <div><dt className="text-muted">{t('progress.newCompetencies')}</dt><dd className="font-medium">{wk.competenciesNew.length ? wk.competenciesNew.map((c) => t(`curr.comp.${c}.title`)).join(', ') : t('progress.none')}</dd></div>
          </dl>
          {wk.bestImprovements.length ? (
            <p className="mt-2 text-sm text-muted">
              {t('progress.improved')}: {wk.bestImprovements.map((b) => `${keyLabel(t, b.key)} +${b.delta}`).join(', ')}
            </p>
          ) : null}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Calendar month={month} setMonth={setMonth} />
          <Goals />
        </div>

        <Card aria-labelledby="acad-title">
          <CardHeader id="acad-title" title={t('progress.perAcademy')} />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {acad.map((a) => (
              <li key={a.academy} className="rounded-lg bg-surface-2 p-3 text-sm" data-testid={`acad-${a.academy}`}>
                <p className="font-medium">{t(`nav.${a.academy}`)}</p>
                <p className="text-muted">{t('progress.academyLine', { done: a.competenciesComplete, total: a.competenciesTotal, n: a.attempts })}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">{t('progress.competencyCount', { n: [...progress.values()].filter((p) => p.complete).length })}</p>
        </Card>

        <Card aria-labelledby="trend-title">
          <CardHeader id="trend-title" title={t('progress.trends')} description={t('progress.trendsNote')} />
          <div className="mb-3 flex flex-wrap gap-3 text-sm">
            <label>
              {t('progress.metric')}
              <select className="field-select mt-1" value={metric} onChange={(e) => setMetric(e.target.value)}>
                {metrics.map((m) => (
                  <option key={m} value={m}>
                    {t(`progress.metrics.${m}`, { defaultValue: m })}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('progress.scope')}
              <select className="field-select mt-1" value={scope} onChange={(e) => setScope(e.target.value as AcademyKey | 'all')}>
                <option value="all">{t('progress.allAcademies')}</option>
                {(['mezmur', 'kebero', 'tsenatsil', 'begena', 'krar'] as const).map((a) => (
                  <option key={a} value={a}>
                    {t(`nav.${a}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {series.length ? (
            <ul className="space-y-4">
              {series.map((s, i) => (
                <li key={s.configHash} data-testid="series">
                  <p className="text-sm font-medium">
                    {t('progress.series', { n: i + 1 })} <span className="font-normal text-muted">{t('progress.seriesNote', { count: s.points.length })}</span>
                  </p>
                  {advanced ? (
                    <p className="text-xs text-muted">
                      {t('progress.configHash')}: {s.configHash} · {t('progress.scoreVersion')}: {s.scoreVersion ?? '—'}
                      {s.referenceVersion ? ` · ${t('progress.referenceVersion')}: ${s.referenceVersion.slice(0, 8)}` : ''}
                    </p>
                  ) : null}
                  <Sparkline points={s.points} min={metric === 'overall' ? 0 : undefined} max={metric === 'overall' ? 100 : undefined} label={t('progress.sparkLabel', { metric: t(`progress.metrics.${metric}`, { defaultValue: metric }), from: fmt(metric, s.points[0]!.value), to: fmt(metric, s.points.at(-1)!.value) })} />
                  <details className="text-xs text-muted">
                    <summary className="cursor-pointer">{t('progress.showValues')}</summary>
                    <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
                      {s.points.slice(-8).map((p) => (
                        <li key={p.at}>
                          {date(p.at)}: {fmt(metric, p.value)}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t('progress.noSeries')}</p>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card aria-labelledby="best-title">
            <CardHeader id="best-title" title={t('progress.bests')} description={t('progress.bestsNote')} />
            {bests.length ? (
              <ol className="space-y-1 text-sm">
                {bests.map((b) => (
                  <li key={`${b.key}|${b.configHash}`} className="flex justify-between gap-3">
                    <span>{keyLabel(t, b.key)}</span>
                    <span className="tabular-nums">{Math.round(b.best)} <span className="text-xs text-muted">({date(b.at)}{advanced ? ` · ${b.configHash}` : ''})</span></span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">{t('progress.noBests')}</p>
            )}
          </Card>
          <Card aria-labelledby="ba-title">
            <CardHeader id="ba-title" title={t('progress.beforeAfter')} description={t('progress.beforeAfterNote')} />
            {chosen ? (
              <div className="text-sm">
                <label className="block">
                  {t('progress.exercise')}
                  <select className="field-select mt-1" value={chosen.key} onChange={(e) => setCompareKey(e.target.value)}>
                    {comparable.map((c) => (
                      <option key={c.key} value={c.key}>
                        {keyLabel(t, c.key)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="mt-3" data-testid="before-after">
                  {t('progress.baLine', { first: Math.round(chosen.first.overall), latest: Math.round(chosen.latest.overall), n: chosen.attempts, d1: date(chosen.first.at), d2: date(chosen.latest.at) })}{' '}
                  <strong>{chosen.delta >= 0 ? `+${chosen.delta}` : chosen.delta}</strong>
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted">{t('progress.noComparison')}</p>
            )}
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card aria-labelledby="phr-title">
            <CardHeader id="phr-title" title={t('progress.phrases')} description={t('progress.phrasesNote')} />
            {phrases.length ? (
              <ul className="space-y-1 text-sm">
                {phrases.map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {keyLabel(t, p.key)} · {t('progress.advice.phrase', { n: (p.phraseIndex ?? 0) + 1 })}
                    </span>
                    <span className="text-muted">{t('progress.reviewDue', { date: date(p.dueAt), box: p.box + 1 })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('progress.noPhrases')}</p>
            )}
          </Card>
          <Card aria-labelledby="rec-title">
            <CardHeader id="rec-title" title={t('progress.recurring')} description={t('progress.recurringNote')} />
            {recurring.length ? (
              <ul className="space-y-1 text-sm">
                {recurring.map((r) => (
                  <li key={`${r.key}-${r.kind}`} className="flex flex-wrap justify-between gap-2">
                    <span>{keyLabel(t, r.key)}</span>
                    <StatusBadge status="partial">{t('progress.recurringLine', { kind: t(`progress.findings.${r.kind}`, { defaultValue: r.kind }), n: r.count, of: r.window })}</StatusBadge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('progress.noRecurring')}</p>
            )}
          </Card>
        </div>
        <p className="text-xs text-muted">
          <Link to="/achievements" className="font-medium text-accent-strong underline underline-offset-4">
            {t('progress.seeAchievements')}
          </Link>
        </p>
      </div>
    </>
  );
}

