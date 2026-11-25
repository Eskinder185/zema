import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { buttonClasses } from '@zema/ui';

export default function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="py-16 text-center">
      <h1 className="font-display text-3xl font-semibold">{t('notFound.title')}</h1>
      <p className="mt-2 text-muted">{t('notFound.body')}</p>
      <Link to="/" className={buttonClasses('primary', 'md', 'mt-6')}>
        {t('notFound.home')}
      </Link>
    </div>
  );
}
