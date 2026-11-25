import { expect, freshStart, test } from './fixtures';

test.beforeEach(async ({ page }) => freshStart(page));

test('mobile shell: bottom navigation and More sheet', async ({ page, consoleErrors }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeHidden();
  const noHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(noHorizontalScroll).toBe(true);
  await page.screenshot({ path: 'docs/screenshots/mobile-home.png', fullPage: true });

  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  await expect(sheet).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/mobile-more-sheet.png' });
  await sheet.getByRole('link', { name: 'Audio Device Setup' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Audio Device Setup' })).toBeVisible();

  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/mobile-audio-setup.png', fullPage: true });
  await page.getByRole('button', { name: 'Stop microphone' }).click();

  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: 'Learn' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Learning pathways' })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
