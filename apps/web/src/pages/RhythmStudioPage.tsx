import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ALL_INSTRUMENT_EXERCISES } from '@zema/music-engine';
import { Card, CardHeader, StatusBadge, buttonClasses } from '@zema/ui';
import { routeById } from '../app/routes';
import { PageHeader } from '../layout/PageHeader';

/** Hub for rhythm training: the real work happens in the kebero and tsenatsil academies and the Ensemble Studio. */
export default function RhythmStudioPage() {
  const { t } = useTranslation();
  const route = routeById('rhythm');
  const cards = [
    { id: 'kebero', to: '/academies/kebero', count: ALL_INSTRUMENT_EXERCISES.kebero.length },
    { id: 'tsenatsil', to: '/academies/tsenatsil', count: ALL_INSTRUMENT_EXERCISES.tsenatsil.length },
  ];
  return (
    <>
      <PageHeader title={t('nav.rhythm')} description={t('rhythm.intro')} status={route.status} phase={route.phase} />
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">
        <StatusBadge status="partial">{t('inst.genericBadge')}</StatusBadge>
        <span>{t('inst.bannerNoTraditional')}</span>
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.id} aria-labelledby={`r-${c.id}`}>
            <CardHeader id={`r-${c.id}`} title={t(`nav.${c.id}`)} description={t('rhythm.count', { n: c.count })} />
            <Link to={c.to} className={buttonClasses('primary', 'md', 'w-full')}>
              {t('rhythm.open')}
            </Link>
          </Card>
        ))}
        <Card aria-labelledby="r-ensemble">
          <CardHeader id="r-ensemble" title={t('nav.ensemble')} description={t('rhythm.ensemble')} />
          <Link to="/ensemble" className={buttonClasses('secondary', 'md', 'w-full')}>
            {t('rhythm.open')}
          </Link>
        </Card>
      </div>
    </>
  );
}
