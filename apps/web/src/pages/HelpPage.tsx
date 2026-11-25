import { useTranslation } from 'react-i18next';
import { toEthiopicNumeral } from '@zema/i18n';
import { Card, CardHeader } from '@zema/ui';
import { routeById } from '../app/routes';
import { PageHeader } from '../layout/PageHeader';

export default function HelpPage() {
  const { t } = useTranslation();
  const route = routeById('help');
  const items = t('help.troubleshootingItems', { returnObjects: true }) as unknown as string[];
  const sections = ['keyboard', 'screenReader', 'motion', 'privacy'] as const;
  return (
    <>
      <PageHeader title={t('help.title')} status={route.status} />
      <div className="grid gap-6 lg:grid-cols-2">
        {sections.map((s) => (
          <Card key={s} aria-labelledby={`help-${s}`}>
            <CardHeader id={`help-${s}`} title={t(`help.${s}`)} />
            <p className="text-sm text-muted">{t(`help.${s}Body`)}</p>
          </Card>
        ))}
        <Card aria-labelledby="help-trouble">
          <CardHeader id="help-trouble" title={t('help.troubleshooting')} />
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ol>
        </Card>
        <Card aria-labelledby="help-geez">
          <CardHeader id="help-geez" title={t('help.geez')} />
          <p className="text-sm text-muted">{t('help.geezBody')}</p>
          <figure className="mt-4 rounded-lg bg-surface-2 p-4">
            <figcaption className="mb-1 text-xs text-muted">{t('help.sample')}</figcaption>
            <p lang="gez" className="font-ethiopic-serif text-2xl">
              ስብሐት ለእግዚአብሔር
            </p>
            <p lang="gez" className="mt-1 font-ethiopic text-sm text-muted" aria-label="Ge'ez numerals 1, 7, 12, 100">
              {[1, 7, 12, 100].map((n) => toEthiopicNumeral(n)).join(' · ')}
            </p>
          </figure>
        </Card>
      </div>
    </>
  );
}
