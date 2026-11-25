import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { academies } from '@zema/content';
import { LANGUAGE_META, SUPPORTED_LANGUAGES } from '@zema/i18n';
import { Button, Card, MotifBand, Toggle } from '@zema/ui';
import { EXPERIENCE_LEVELS, GOALS, useProfile, usePreferences } from '../../app/store';
import type { Goal } from '../../app/store';
import { MicrophonePanel } from '../audio/MicrophonePanel';
import { QualityCheck, QualityReportView } from '../audio/QualityCheck';
import { useMicrophone } from '../audio/useMicrophone';

const STEPS = ['welcome', 'language', 'experience', 'goals', 'academy', 'accessibility', 'microphone', 'done'] as const;
type Step = (typeof STEPS)[number];

function MicrophoneStep() {
  const { t } = useTranslation();
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const mic = useMicrophone(deviceId); // released automatically when this step unmounts
  const micCheck = useProfile((s) => s.micCheck);
  return (
    <div className="space-y-6">
      <p className="text-muted">{t('onboarding.microphone.body')}</p>
      <p className="text-sm">{t('onboarding.microphone.openSetup')}</p>
      <MicrophonePanel mic={mic} showAnalysis={false} />
      <div className="border-t border-border pt-5">
        <h3 className="mb-3 font-display text-lg font-semibold">{t('audio.quality.title')}</h3>
        <QualityCheck mic={mic} />
        {micCheck && mic.state !== 'running' ? (
          <div className="mt-4">
            <QualityReportView report={micCheck} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const prefs = usePreferences();
  const profile = useProfile();
  const index = Math.min(profile.onboardingStep, STEPS.length - 1);
  const step: Step = STEPS[index]!;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousIndex = useRef(index);

  useEffect(() => {
    if (previousIndex.current === index) return;
    previousIndex.current = index;
    headingRef.current?.focus();
  }, [index]);

  const go = (delta: number) => profile.set({ onboardingStep: Math.max(0, Math.min(STEPS.length - 1, index + delta)) });
  const finish = () => {
    profile.set({ onboardingCompleted: true, onboardingStep: STEPS.length - 1 });
    navigate('/');
  };
  const toggleGoal = (g: Goal) =>
    profile.set({ goals: profile.goals.includes(g) ? profile.goals.filter((x) => x !== g) : [...profile.goals, g] });

  const title =
    step === 'welcome'
      ? t('onboarding.welcome.title')
      : step === 'done'
        ? t('onboarding.done.title')
        : t(`onboarding.${step}.title`);

  return (
    <div className="mx-auto max-w-2xl">
      <p className="mb-2 text-sm text-muted">{t('onboarding.title')}</p>
      <div
        className="mb-6 h-1.5 overflow-hidden rounded-full bg-surface-3"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={STEPS.length}
        aria-valuenow={index + 1}
        aria-valuetext={t('common.stepOf', { current: index + 1, total: STEPS.length })}
        aria-label={t('onboarding.title')}
      >
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
      </div>

      <Card className="p-0">
        {step === 'welcome' || step === 'done' ? <MotifBand className="opacity-60" height={10} /> : null}
        <div className="p-6 sm:p-8">
          <p className="mb-1 text-xs font-medium tracking-wide text-muted uppercase">
            {t('common.stepOf', { current: index + 1, total: STEPS.length })}
          </p>
          <h1 ref={headingRef} tabIndex={-1} className="font-display text-2xl font-semibold outline-none sm:text-3xl">
            {title}
          </h1>

          <div className="mt-6">
            {step === 'welcome' ? <p className="text-muted">{t('onboarding.welcome.body')}</p> : null}

            {step === 'language' ? (
              <fieldset className="grid gap-3 sm:grid-cols-2">
                <legend className="sr-only">{t('onboarding.language.title')}</legend>
                {SUPPORTED_LANGUAGES.map((lng) => (
                  <label key={lng} className="choice" lang={LANGUAGE_META[lng].htmlLang}>
                    <input type="radio" name="language" className="sr-only" checked={prefs.language === lng} onChange={() => prefs.set({ language: lng })} />
                    <span className="text-lg font-medium">{LANGUAGE_META[lng].nativeName}</span>
                  </label>
                ))}
              </fieldset>
            ) : null}

            {step === 'experience' ? (
              <fieldset className="grid gap-3">
                <legend className="sr-only">{t('onboarding.experience.title')}</legend>
                {EXPERIENCE_LEVELS.map((level) => (
                  <label key={level} className="choice">
                    <input type="radio" name="experience" className="sr-only" checked={profile.experience === level} onChange={() => profile.set({ experience: level })} />
                    {t(`onboarding.experience.options.${level}`)}
                  </label>
                ))}
              </fieldset>
            ) : null}

            {step === 'goals' ? (
              <fieldset className="grid gap-3 sm:grid-cols-2">
                <legend className="mb-3 text-sm text-muted">{t('onboarding.goals.hint')}</legend>
                {GOALS.map((g) => (
                  <label key={g} className="choice">
                    <input type="checkbox" className="sr-only" checked={profile.goals.includes(g)} onChange={() => toggleGoal(g)} />
                    <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center rounded border border-border-strong">
                      {profile.goals.includes(g) ? <Check className="size-3.5" /> : null}
                    </span>
                    {t(`onboarding.goals.options.${g}`)}
                  </label>
                ))}
              </fieldset>
            ) : null}

            {step === 'academy' ? (
              <fieldset className="grid gap-3 sm:grid-cols-2">
                <legend className="sr-only">{t('onboarding.academy.title')}</legend>
                {academies.map((a) => (
                  <label key={a.id} className="choice">
                    <input type="radio" name="academy" className="sr-only" checked={profile.preferredAcademy === a.id} onChange={() => profile.set({ preferredAcademy: a.id })} />
                    <span className="flex-1">
                      <span className="block font-medium">{a.name[prefs.language]}</span>
                      <span className="block text-xs text-muted">{a.tagline[prefs.language]}</span>
                    </span>
                    <span className="font-ethiopic-serif text-xl text-accent-strong" lang="am" aria-hidden="true">
                      {a.name.native}
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : null}

            {step === 'accessibility' ? (
              <div className="divide-y divide-border">
                <Toggle label={t('onboarding.accessibility.reducedMotion')} checked={prefs.reducedMotion} onCheckedChange={(v) => prefs.set({ reducedMotion: v })} />
                <Toggle label={t('onboarding.accessibility.highContrast')} checked={prefs.highContrast} onCheckedChange={(v) => prefs.set({ highContrast: v })} />
                <Toggle label={t('onboarding.accessibility.largeText')} checked={prefs.largeText} onCheckedChange={(v) => prefs.set({ largeText: v })} />
              </div>
            ) : null}

            {step === 'microphone' ? <MicrophoneStep /> : null}

            {step === 'done' ? <p className="text-muted">{t('onboarding.done.body')}</p> : null}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            {index > 0 ? (
              <Button variant="ghost" onClick={() => go(-1)}>
                <ArrowLeft aria-hidden="true" className="size-4" />
                {t('common.back')}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              {step === 'microphone' ? (
                <Button variant="secondary" onClick={() => go(1)}>
                  {t('common.skip')}
                </Button>
              ) : null}
              {step === 'done' ? (
                <Button onClick={finish}>{t('onboarding.done.goHome')}</Button>
              ) : (
                <Button onClick={() => go(1)}>
                  {index === 0 ? t('common.start') : t('common.continue')}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
