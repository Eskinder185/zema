import { CheckCircle2, Clock, Info } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, StatusBadge, buttonClasses, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { PageHeader } from '../layout/PageHeader';

const STEPS = ['environment', 'speaking', 'low', 'high', 'result'] as const;

/**
 * Voice Discovery flow foundation. Step 1 (environment) is live and uses the
 * real microphone quality check. Range steps connect to the pitch engine in
 * Phase 2 (VOICE-002); estimateVocalRange() and its guardrails already exist.
 */
export default function VoiceDiscoveryPage() {
  const { t } = useTranslation();
  const route = routeById('voiceDiscovery');
  const micCheck = useProfile((s) => s.micCheck);
  return (
    <>
      <PageHeader title={t('voice.title')} description={t('voice.intro')} status={route.status} phase={route.phase} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card aria-labelledby="steps-title">
          <CardHeader id="steps-title" title={t('voice.title')} />
          <ol className="space-y-3">
            {STEPS.map((step, i) => {
              const live = step === 'environment';
              const done = live && !!micCheck;
              return (
                <li
                  key={step}
                  className={cn('flex items-start gap-3 rounded-xl border p-4', live ? 'border-border-strong bg-surface' : 'border-dashed border-border bg-surface-2')}
                >
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-sm font-semibold tabular-nums">
                    {done ? <CheckCircle2 aria-hidden="true" className="size-5 text-success" /> : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{t(`voice.steps.${step}`)}</p>
                    {live ? (
                      <div className="mt-2 space-y-2 text-sm">
                        <p className="text-muted">
                          {micCheck
                            ? t('voice.environmentDone', { verdict: t(`audio.quality.verdict.${micCheck.verdict}`) })
                            : t('voice.environmentTodo')}
                        </p>
                        <Link to="/settings/audio" className={buttonClasses(micCheck ? 'secondary' : 'primary', 'sm')}>
                          {t('home.checkMicrophone')}
                        </Link>
                      </div>
                    ) : null}
                  </div>
                  {live ? (
                    <StatusBadge status="available">{t('voice.stepReady')}</StatusBadge>
                  ) : (
                    <StatusBadge status="planned">
                      <Clock aria-hidden="true" className="size-3" />
                      {t('voice.stepPhase2')}
                    </StatusBadge>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
        <div className="space-y-6">
          <Card aria-labelledby="phase2-title">
            <CardHeader id="phase2-title" title={t('common.plannedPhase', { phase: 2 })} />
            <p className="text-sm text-muted">{t('voice.phase2Notice')}</p>
          </Card>
          <div className="flex gap-3 rounded-xl border border-accent/40 bg-accent-soft p-4 text-sm">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent-strong" />
            <p>{t('voice.disclaimer')}</p>
          </div>
        </div>
      </div>
    </>
  );
}
