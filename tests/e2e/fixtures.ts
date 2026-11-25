import { test as base, expect } from '@playwright/test';
import type { ConsoleMessage, Page } from '@playwright/test';

/** Fails a test on any browser console error or uncaught page error. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (msg: ConsoleMessage) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    await use(errors);
    expect(errors, 'unexpected browser console errors').toEqual([]);
  },
});

export { expect };

export async function freshStart(page: Page, language: 'en' | 'am' = 'en') {
  await page.addInitScript((lng) => {
    if (!sessionStorage.getItem('zema.e2e.init')) {
      localStorage.clear();
      localStorage.setItem('zema.preferences', JSON.stringify({ state: { language: lng, theme: 'light' }, version: 1 }));
      sessionStorage.setItem('zema.e2e.init', '1');
    }
  }, language);
}
