import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGE_META } from '@zema/i18n';
import { usePreferences } from './store';

/** Reflects preferences onto <html> attributes and the i18n language. */
export function PreferenceEffects() {
  const { language, theme, reducedMotion, highContrast, largeText } = usePreferences();
  const { i18n, t } = useTranslation();

  useEffect(() => {
    if (i18n.language !== language) void i18n.changeLanguage(language);
    const root = document.documentElement;
    root.lang = LANGUAGE_META[language].htmlLang;
    root.dir = LANGUAGE_META[language].dir;
  }, [language, i18n]);

  useEffect(() => {
    document.title = `${t('app.name')} · ${t('app.nativeName')}`;
  }, [t, language]);

  useEffect(() => {
    const root = document.documentElement;
    const toggle = (attr: string, on: boolean, value: string) => (on ? root.setAttribute(attr, value) : root.removeAttribute(attr));
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    toggle('data-motion', reducedMotion, 'reduced');
    toggle('data-contrast', highContrast, 'high');
    toggle('data-text-size', largeText, 'large');
  }, [theme, reducedMotion, highContrast, largeText]);

  return null;
}
