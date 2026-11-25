import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@zema/ui';
import type { RouteStatus } from '../app/routes';

export function RouteStatusBadge({ status, phase }: { status: RouteStatus; phase?: number }) {
  const { t } = useTranslation();
  if (status === 'available') return <StatusBadge status="available">{t('common.availableNow')}</StatusBadge>;
  if (status === 'partial')
    return (
      <StatusBadge status="partial">
        {t('common.inProgress')}
        {phase ? ` · ${t('common.plannedPhase', { phase })}` : ''}
      </StatusBadge>
    );
  return <StatusBadge status="planned">{t('common.plannedPhase', { phase })}</StatusBadge>;
}

export function PageHeader({
  title,
  native,
  description,
  status,
  phase,
  actions,
}: {
  title: string;
  native?: string;
  description?: ReactNode;
  status?: RouteStatus;
  phase?: number;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8">
      <div className="flex flex-wrap items-center gap-3">
        {status ? <RouteStatusBadge status={status} phase={phase} /> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-fg sm:text-[2.1rem]">
            {title}
            {native ? (
              <span className="ml-3 align-baseline font-ethiopic-serif text-2xl text-accent-strong" lang="am">
                {native}
              </span>
            ) : null}
          </h1>
          {description ? <p className="mt-2 max-w-2xl text-[0.975rem] text-muted">{description}</p> : null}
        </div>
        {actions}
      </div>
    </header>
  );
}
