import { am } from './locales/am';
import { en } from './locales/en';

export { en, am };
export type { TranslationShape } from './types';
export * from './ethiopic';

export const SUPPORTED_LANGUAGES = ['en', 'am'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'en';

export const LANGUAGE_META: Record<Language, { nativeName: string; dir: 'ltr'; htmlLang: string }> = {
  en: { nativeName: 'English', dir: 'ltr', htmlLang: 'en' },
  am: { nativeName: 'አማርኛ', dir: 'ltr', htmlLang: 'am' },
};

export const resources = {
  en: { translation: en },
  am: { translation: am },
} as const;

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** Picks the best supported language from navigator.languages-style input. */
export function detectPreferredLanguage(candidates: readonly string[] | undefined): Language {
  for (const c of candidates ?? []) {
    const base = c.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}
