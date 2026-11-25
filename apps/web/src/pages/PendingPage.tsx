import { Construction } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader } from '@zema/ui';
import { routeById } from '../app/routes';
import { PageHeader } from '../layout/PageHeader';

/**
 * Honest placeholder for routes whose functionality is planned for a later
 * phase. It renders no interactive controls that pretend to work.
 */
export default function PendingPage({ routeId }: { routeId: string }) {
  const { t } = useTranslation();
  const route = routeById(routeId);
  const key = route.pendingId!;
  const planned = t(`pending.${key}.planned`, { returnObjects: true }) as unknown as string[];
  return (
    <>
      <PageHeader title={t(`nav.${route.id}`)} description={t(`pending.${key}.description`)} status={route.status} phase={route.phase} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card aria-labelledby="planned-title">
          <CardHeader id="planned-title" title={t('common.plannedCapabilities')} />
          <ul className="space-y-2">
            {planned.map((item) => (
              <li key={item} className="flex gap-3 rounded-lg border border-dashed border-border-strong px-3 py-2.5 text-sm">
                <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rotate-45 bg-accent" />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-start gap-2 text-sm text-muted">
            <Construction aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t('pending.honesty')}
          </p>
        </Card>
        <div className="space-y-6">
          <Card aria-labelledby="now-title">
            <CardHeader id="now-title" title={t('common.whatYouCanDoNow')} />
            <ul className="space-y-2 text-sm">
              <li>
                <Link className="font-medium text-accent-strong underline underline-offset-4" to="/settings/audio">
                  {t('nav.audioSetup')}
                </Link>
              </li>
              <li>
                <Link className="font-medium text-accent-strong underline underline-offset-4" to="/pathways">
                  {t('nav.pathways')}
                </Link>
              </li>
            </ul>
          </Card>
          <Card aria-labelledby="req-title">
            <CardHeader id="req-title" title={t('common.requirementIds')} level={3} />
            <p className="font-mono text-xs text-muted">{route.requirementIds.join(', ')}</p>
          </Card>
        </div>
      </div>
    </>
  );
}
