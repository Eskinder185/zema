import { ArrowRight, Mic } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { academies, getAcademy } from '@zema/content';
import { coachOverview, consistency, dueReviews } from '@zema/music-engine';
import { Card, CardHeader, MotifBand, StatusBadge, buttonClasses } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile, usePreferences } from '../app/store';
import { adviceRoute, keyLabel } from '../features/learning/labels';
import { useLearning } from '../features/learning/useLearning';

export default function HomePage() {
  const { t } = useTranslation();
  const lang = usePreferences((s) => s.language);
  const profile = useProfile();
  const preferred = profile.preferredAcademy ? getAcademy(profile.preferredAcademy) : undefined;
  const started = profile.onboardingStep > 0;
  const { attempts } = useLearning();
  const due = dueReviews(attempts);
  const tip = coachOverview(attempts, 1)[0];
  const cons = consistency(attempts);

  return (
    <div className="space-y-8">
      <section aria-labelledby="welcome" className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[var(--zema-shadow)]">
        <MotifBand className="opacity-60" height={10} />
        <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div>
            <h1 id="welcome" className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              {profile.onboardingCompleted ? t('home.welcomeBack') : t('home.welcomeGuest')}
            </h1>
            <p className="mt-3 max-w-xl text-muted">{t('home.intro')}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {!profile.onboardingCompleted ? (
                <Link to="/onboarding" className={buttonClasses('primary', 'lg')}>
                  {started ? t('home.resumeOnboarding') : t('home.startOnboarding')}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              ) : null}
              <Link to="/settings/audio" className={buttonClasses(profile.onboardingCompleted ? 'primary' : 'secondary', 'lg')}>
                <Mic aria-hidden="true" className="size-4" />
                {t('home.checkMicrophone')}
              </Link>
            </div>
          </div>
          <dl className="grid gap-3 rounded-xl bg-surface-2 p-5 text-sm" aria-label={t('home.yourSetup')}>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t('home.preferredAcademy')}</dt>
              <dd className="text-right font-medium">{preferred ? preferred.name[lang] : t('common.notSet')}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t('home.experience')}</dt>
              <dd className="text-right font-medium">
                {profile.experience ? t(`onboarding.experience.options.${profile.experience}`) : t('common.notSet')}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t('home.microphone')}</dt>
              <dd className="text-right font-medium">
                {profile.micCheck
                  ? t('home.micChecked', { verdict: t(`audio.quality.verdict.${profile.micCheck.verdict}`) })
                  : t('home.micNotChecked')}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section aria-labelledby="academies-title">
        <div className="mb-4">
          <h2 id="academies-title" className="font-display text-2xl font-semibold">
            {t('home.academiesTitle')}
          </h2>
          <p className="text-sm text-muted">{t('home.academiesIntro')}</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {academies.map((a) => {
            const route = routeById(a.id);
            const Icon = route.icon;
            return (
              <li key={a.id}>
                <Link
                  to={route.path}
                  className="group flex h-full flex-col rounded-xl border border-border bg-surface p-4 transition-colors hover:border-accent"
                >
                  <span className="flex items-center justify-between">
                    <span className="inline-flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="font-ethiopic-serif text-2xl text-accent-strong" lang="am" aria-hidden="true">
                      {a.name.native}
                    </span>
                  </span>
                  <span className="mt-4 font-display text-lg font-semibold">{a.name[lang]}</span>
                  <span className="mt-1 flex-1 text-sm text-muted">{a.tagline[lang]}</span>
                  <span className="mt-3">
                    <StatusBadge status="planned">{t('academy.lessonsPhase', { phase: a.lessonsPlannedPhase })}</StatusBadge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card aria-labelledby="practice-title">
          <CardHeader id="practice-title" title={t('home.practiceTitle')} />
          <p className="text-sm">
            <Link to="/practice-plan" className="font-medium text-accent-strong underline underline-offset-4">
              {t('home.todayPlan')}
            </Link>
          </p>
          {attempts.length ? (
            <ul className="mt-3 space-y-2 text-sm text-muted" data-testid="home-practice">
              <li>{t('home.daysPracticed', { n: cons.daysPracticed, days: cons.windowDays })}</li>
              <li>{due.length ? t('home.reviewsDue', { n: due.length, first: keyLabel(t, due[0]!.key) }) : t('home.noReviewsDue')}</li>
              {tip ? (
                <li>
                  <Link to={adviceRoute(tip)} className="underline underline-offset-4">
                    {t(tip.what, tip.params)}
                  </Link>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">{t('home.noSessions')}</p>
          )}
        </Card>
        <Card aria-labelledby="next-title">
          <CardHeader id="next-title" title={t('home.nextStepsTitle')} />
          {profile.micCheck ? (
            <p className="text-sm">
              {t('home.nextStepVoice')}{' '}
              <Link to="/voice-discovery" className="font-medium text-accent-strong underline underline-offset-4">
                {t('nav.voiceDiscovery')}
              </Link>
            </p>
          ) : (
            <p className="text-sm">
              {t('home.nextStepAudio')}{' '}
              <Link to="/settings/audio" className="font-medium text-accent-strong underline underline-offset-4">
                {t('nav.audioSetup')}
              </Link>
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
