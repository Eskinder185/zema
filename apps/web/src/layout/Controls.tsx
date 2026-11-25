import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, LANGUAGE_META } from '@zema/i18n';
import { cn } from '@zema/ui';
import { usePreferences } from '../app/store';
import type { ThemePreference } from '../app/store';
import { useApiStatus } from '../lib/api';

export function LanguageToggle({ className }: { className?: string }) {
  const { t } = useTranslation();
  const language = usePreferences((s) => s.language);
  const set = usePreferences((s) => s.set);
  return (
    <div role="group" aria-label={t('common.language')} className={cn('inline-flex rounded-lg border border-border bg-surface p-0.5', className)}>
      {SUPPORTED_LANGUAGES.map((lng) => (
        <button
          key={lng}
          type="button"
          lang={LANGUAGE_META[lng].htmlLang}
          aria-pressed={language === lng}
          onClick={() => set({ language: lng })}
          className={cn(
            'min-h-9 min-w-11 rounded-md px-2.5 text-sm font-medium transition-colors',
            language === lng ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg',
          )}
        >
          {lng === 'en' ? 'EN' : 'አማ'}
          <span className="sr-only"> — {LANGUAGE_META[lng].nativeName}</span>
        </button>
      ))}
    </div>
  );
}

const NEXT_THEME: Record<ThemePreference, ThemePreference> = { system: 'light', light: 'dark', dark: 'system' };
const THEME_ICON = { system: Monitor, light: Sun, dark: Moon } as const;

export function ThemeToggle() {
  const { t } = useTranslation();
  const theme = usePreferences((s) => s.theme);
  const set = usePreferences((s) => s.set);
  const Icon = THEME_ICON[theme];
  return (
    <button
      type="button"
      onClick={() => set({ theme: NEXT_THEME[theme] })}
      className="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-fg hover:bg-surface-2"
      aria-label={`${t('common.theme')}: ${t(`common.${theme}`)}`}
      title={`${t('common.theme')}: ${t(`common.${theme}`)}`}
    >
      <Icon aria-hidden="true" className="size-[1.1rem]" />
    </button>
  );
}

const STATUS_DOT = {
  checking: 'bg-muted',
  online: 'bg-success',
  degraded: 'bg-accent',
  offline: 'bg-muted',
} as const;

export function ApiStatusPill() {
  const { t } = useTranslation();
  const { status } = useApiStatus();
  return (
    <p className="inline-flex items-center gap-2 text-xs text-muted" role="status" aria-live="polite">
      <span aria-hidden="true" className={cn('size-2 rounded-full', STATUS_DOT[status])} />
      <span>
        <span className="sr-only">{t('api.label')}: </span>
        {t(`api.${status}`)}
      </span>
    </p>
  );
}
