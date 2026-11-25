import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE, resources } from '@zema/i18n';
import { usePreferences } from './store';

void i18next.use(initReactI18next).init({
  resources,
  lng: usePreferences.getState().language,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false }, // React escapes output
  returnNull: false,
});

export default i18next;
