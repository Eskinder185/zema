import { Award } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { achievements } from '@zema/music-engine';
import { Card } from '@zema/ui';
import { routeById } from '../app/routes';
import { useLearning } from '../features/learning/useLearning';
import { PageHeader } from '../layout/PageHeader';

export default function AchievementsPage() {
  const { t, i18n } = useTranslation();
  const route = routeById('achievements');
  const { attempts, marks } = useLearning();
  const list = achievements(attempts, marks);
  const earned = list.filter((a) => a.earnedAt !== null).length;
  return (
    <>
      <PageHeader title={t('nav.achievements')} description={t('ach.intro')} status={route.status} />
      <p className="mb-4 text-sm text-muted" role="status">
        {t('ach.count', { earned, total: list.length })}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((a) => (
          <li key={a.id}>
            <Card className="h-full" data-testid={`ach-${a.id}`} aria-labelledby={`ach-t-${a.id}`}>
              <div className="flex items-start gap-3">
                <Award aria-hidden="true" className={a.earnedAt ? 'size-6 text-accent-strong' : 'size-6 text-muted'} />
                <div>
                  <h2 id={`ach-t-${a.id}`} className="font-medium">
                    {t(`ach.items.${a.id}.title`)}
                  </h2>
                  <p className="text-sm text-muted">{t(`ach.items.${a.id}.desc`)}</p>
                  <p className="mt-2 text-xs">
                    {a.earnedAt ? t('ach.earned', { date: a.earnedAt.startsWith('1970') ? '' : new Date(a.earnedAt).toLocaleDateString(i18n.language === 'am' ? 'am-ET' : 'en') }) : t('ach.progress', { have: a.have, need: a.need })}
                  </p>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-xs text-muted">{t('ach.note')}</p>
    </>
  );
}
