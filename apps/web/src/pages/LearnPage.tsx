import { CheckCircle2, Circle, CircleDot, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CURRICULUM, CURRICULUM_LEVELS, CURRICULUM_VERSION, courseCompletion, currentLevel, recommendCompetencies } from '@zema/music-engine';
import type { AcademyKey, Competency, CompetencyProgress, CompetencyState, SessionMinutes } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { EXPERIENCE_LEVELS, LEARNING_STYLES, useProfile } from '../app/store';
import type { ExperienceLevel, LearningStyle } from '../app/store';
import { keyLabel } from '../features/learning/labels';
import { useLearning } from '../features/learning/useLearning';
import { keyRoute } from '@zema/music-engine';
import { PageHeader } from '../layout/PageHeader';

const ACADEMIES: AcademyKey[] = ['mezmur', 'kebero', 'tsenatsil', 'begena', 'krar'];
const MINUTES: SessionMinutes[] = [5, 10, 15, 20, 30];

function StateBadge({ state }: { state: CompetencyState }) {
  const { t } = useTranslation();
  const Icon = state === 'not-started' ? Circle : state === 'practising' ? CircleDot : CheckCircle2;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', state === 'not-started' ? 'text-muted' : state === 'practising' ? 'text-warning' : 'text-success')}>
      <Icon aria-hidden="true" className="size-3.5" />
      {t(`learn.state.${state}`)}
    </span>
  );
}

function CompetencyRow({ c, p }: { c: Competency; p: CompetencyProgress }) {
  const { t } = useTranslation();
  const marks = useProfile((s) => s.manualMarks);
  const set = useProfile((s) => s.set);
  const confirmed = marks.find((m) => m.key === `comp:${c.id}`);
  const prereqNames = c.prerequisites.filter((id) => id).map((id) => t(`curr.comp.${id}.title`));
  return (
    <li className="rounded-xl border border-border bg-surface p-4" data-testid={`comp-${c.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="font-medium">{t(`curr.comp.${c.id}.title`)}</h4>
          <p className="text-sm text-muted">{t(`curr.comp.${c.id}.obj`)}</p>
        </div>
        <StateBadge state={p.state} />
      </div>
      {!p.prerequisitesMet && prereqNames.length ? <p className="mt-2 text-xs text-muted">{t('learn.prereqNote', { names: prereqNames.join(', ') })}</p> : null}
      <p className="mt-2 text-xs text-muted">
        {p.evidence.scoredAttempts ? t('learn.evidence', { n: p.evidence.scoredAttempts, best: Math.round(p.evidence.best ?? 0) }) : p.evidence.attempted.length ? t('learn.practisedUnscored') : t('learn.noEvidence')}
        {' · '}
        {t('learn.exerciseCount', { done: p.evidence.demonstrated.length, need: c.requires })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {(c.keyPrefix ? [] : c.exerciseKeys).map((k) => (
          <Link key={k} to={keyRoute(k)} className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface-2 px-3 text-xs font-medium hover:border-accent">
            {k.startsWith('tune:') ? t('learn.openTuner') : keyLabel(t, k)}
          </Link>
        ))}
        {c.keyPrefix ? (
          <Link to="/imports" className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface-2 px-3 text-xs font-medium hover:border-accent">
            {t('learn.openMyStudio')}
          </Link>
        ) : null}
        {confirmed ? (
          <Button size="sm" variant="ghost" onClick={() => set({ manualMarks: marks.filter((m) => m.key !== `comp:${c.id}`) })}>
            <Undo2 aria-hidden="true" className="size-4" />
            {t('learn.undoDone')}
          </Button>
        ) : !p.complete ? (
          <Button size="sm" variant="ghost" onClick={() => set({ manualMarks: [...marks, { key: `comp:${c.id}`, at: new Date().toISOString(), by: 'self' }] })}>
            {t('learn.markDone')}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function ProfilePanel() {
  const { t } = useTranslation();
  const learner = useProfile((s) => s.learner);
  const set = useProfile((s) => s.set);
  const patch = (next: Partial<typeof learner>) => set({ learner: { ...learner, ...next } });
  const toggle = (list: AcademyKey[], a: AcademyKey) => (list.includes(a) ? list.filter((x) => x !== a) : [...list, a]);
  return (
    <Card aria-labelledby="profile-title">
      <CardHeader id="profile-title" title={t('learn.profileTitle')} description={t('learn.profileNote')} />
      <div className="grid gap-4 md:grid-cols-2">
        <label className="text-sm">
          {t('learn.minutes')}
          <select className="field-select mt-1" value={learner.practiceMinutes} onChange={(e) => patch({ practiceMinutes: Number(e.target.value) as SessionMinutes })}>
            {MINUTES.map((m) => (
              <option key={m} value={m}>
                {t('plan.minuteOption', { m })}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {t('learn.style')}
          <select className="field-select mt-1" value={learner.learningStyle ?? ''} onChange={(e) => patch({ learningStyle: (e.target.value || null) as LearningStyle | null })}>
            <option value="">{t('common.notSet')}</option>
            {LEARNING_STYLES.map((s) => (
              <option key={s} value={s}>
                {t(`learn.styles.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="text-sm">
          <legend className="mb-1">{t('learn.focus')}</legend>
          <div className="flex flex-wrap gap-2">
            {ACADEMIES.map((a) => (
              <label key={a} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border bg-surface-2 px-3">
                <input type="checkbox" checked={learner.focusAcademies.includes(a)} onChange={() => patch({ focusAcademies: toggle(learner.focusAcademies, a) })} />
                {t(`nav.${a}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="text-sm">
          <legend className="mb-1">{t('learn.favorites')}</legend>
          <div className="flex flex-wrap gap-2">
            {ACADEMIES.map((a) => (
              <label key={a} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border bg-surface-2 px-3">
                <input type="checkbox" checked={learner.favoriteInstruments.includes(a)} onChange={() => patch({ favoriteInstruments: toggle(learner.favoriteInstruments, a) })} />
                {t(`nav.${a}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="text-sm md:col-span-2">
          <legend className="mb-1">{t('learn.experience')}</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ACADEMIES.map((a) => (
              <label key={a} className="flex items-center justify-between gap-2">
                <span>{t(`nav.${a}`)}</span>
                <select
                  className="field-select w-40"
                  aria-label={`${t('learn.experience')}: ${t(`nav.${a}`)}`}
                  value={learner.instrumentExperience[a] ?? ''}
                  onChange={(e) => patch({ instrumentExperience: { ...learner.instrumentExperience, [a]: (e.target.value || undefined) as ExperienceLevel | undefined } })}
                >
                  <option value="">{t('common.notSet')}</option>
                  {EXPERIENCE_LEVELS.map((x) => (
                    <option key={x} value={x}>
                      {t(`onboarding.experience.options.${x}`)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="text-sm md:col-span-2">
          <legend className="mb-1">{t('learn.track')}</legend>
          <div className="flex flex-wrap gap-4">
            {(['independent', 'instructor-led'] as const).map((tr) => (
              <label key={tr} className="inline-flex items-center gap-2">
                <input type="radio" name="track" checked={learner.track === tr} onChange={() => patch({ track: tr })} />
                {t(`learn.tracks.${tr}`)}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">{t('learn.trackNote')}</p>
        </fieldset>
      </div>
    </Card>
  );
}

export default function LearnPage() {
  const { t } = useTranslation();
  const route = routeById('pathways');
  const { progress } = useLearning();
  const learner = useProfile((s) => s.learner);
  const [academy, setAcademy] = useState<AcademyKey>(learner.focusAcademies[0] ?? 'mezmur');
  const list = CURRICULUM.filter((c) => c.academy === academy);
  const level = currentLevel(academy, progress);
  const recs = recommendCompetencies(academy, progress, 3);
  return (
    <>
      <PageHeader title={t('nav.pathways')} description={t('learn.intro')} status={route.status} />
      <div className="space-y-6">
        <ProfilePanel />
        <div role="tablist" aria-label={t('learn.academyTabs')} className="flex flex-wrap gap-2">
          {ACADEMIES.map((a) => (
            <button
              key={a}
              role="tab"
              type="button"
              aria-selected={academy === a}
              onClick={() => setAcademy(a)}
              className={cn('min-h-11 rounded-lg border px-4 text-sm font-medium', academy === a ? 'border-accent bg-accent-soft' : 'border-border bg-surface hover:border-accent')}
            >
              {t(`nav.${a}`)}
            </button>
          ))}
        </div>
        <section aria-label={t(`nav.${academy}`)} className="space-y-6">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status="partial">{level === 'all-complete' ? t('learn.allComplete') : t('learn.current', { level: t(`learn.level.${level}`) })}</StatusBadge>
            <span className="text-muted">{t('learn.curriculumVersion', { version: CURRICULUM_VERSION })}</span>
            <span className="text-muted">{t('learn.genericNote')}</span>
          </div>
          {recs.length ? (
            <Card aria-labelledby="recs-title">
              <CardHeader id="recs-title" title={t('learn.recommended')} description={t('learn.recommendedNote')} />
              <ul className="space-y-2">
                {recs.map((r) => (
                  <li key={r.competencyId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
                    <span className="font-medium">{t(`curr.comp.${r.competencyId}.title`)}</span>
                    <span className="text-xs text-muted">{t(`learn.reason.${r.reason}`)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {CURRICULUM_LEVELS.map((lv) => {
            const comps = list.filter((c) => c.level === lv);
            if (!comps.length) return null;
            const cc = courseCompletion(academy, lv, progress);
            return (
              <section key={lv} aria-labelledby={`lv-${lv}`}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 id={`lv-${lv}`} className="font-display text-xl font-semibold">
                    {t(`learn.level.${lv}`)}
                  </h3>
                  <span className="text-sm text-muted" data-testid={`course-${academy}-${lv}`}>
                    {t('learn.courseProgress', { done: cc.complete, total: cc.total })}
                    {cc.done ? ` · ${t('learn.courseDone')}` : ''}
                  </span>
                </div>
                <ul className="grid gap-3 lg:grid-cols-2">
                  {comps.map((c) => (
                    <CompetencyRow key={c.id} c={c} p={progress.get(c.id)!} />
                  ))}
                </ul>
              </section>
            );
          })}
        </section>
        <p className="text-xs text-muted">{t('learn.instructorLed')}</p>
      </div>
    </>
  );
}
