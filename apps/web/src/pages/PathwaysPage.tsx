import { CheckCircle2, Clock } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { pathways } from '@zema/content';
import { Card, CardHeader } from '@zema/ui';
import { routeById } from '../app/routes';
import { usePreferences } from '../app/store';
import { PageHeader } from '../layout/PageHeader';

const CURRENT_PHASE = 1;

export default function PathwaysPage() {
  const { t } = useTranslation();
  const lang = usePreferences((s) => s.language);
  const route = routeById('pathways');
  return (
    <>
      <PageHeader title={t('nav.pathways')} description={t('pathways.intro')} status={route.status} phase={route.phase} />
      <div className="grid gap-6 lg:grid-cols-3">
        {pathways.map((p) => (
          <Card key={p.id} aria-labelledby={`pw-${p.id}`}>
            <CardHeader id={`pw-${p.id}`} title={p.name[lang]} description={p.summary[lang]} />
            <ol className="space-y-2">
              {p.steps.map((s, i) => {
                const available = s.availableInPhase <= CURRENT_PHASE;
                const label = t(`pathways.steps.${s.id}`);
                return (
                  <li key={s.id} className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2.5 text-sm">
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-semibold tabular-nums">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      {available ? (
                        <Link to={s.route} className="font-medium underline underline-offset-4">
                          {label}
                        </Link>
                      ) : (
                        label
                      )}
                    </span>
                    {available ? (
                      <span className="inline-flex items-center gap-1 text-xs text-success">
                        <CheckCircle2 aria-hidden="true" className="size-3.5" />
                        {t('pathways.stepAvailable')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted">
                        <Clock aria-hidden="true" className="size-3.5" />
                        {t('pathways.stepPlanned', { phase: s.availableInPhase })}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
        ))}
      </div>
    </>
  );
}
