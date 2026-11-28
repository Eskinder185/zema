import { expect, freshStart, test } from './fixtures';

// Chrome is started WITHOUT the fake-UI auto-grant and with permission prompts denied: getUserMedia rejects.
test.use({ permissions: [], launchOptions: { args: ['--deny-permission-prompts', '--use-fake-device-for-media-stream'] } });
test.beforeEach(async ({ page }) => freshStart(page));

test('denied microphone permission is explained and recoverable without leaving the page', async ({ page }) => {
  await page.goto('/settings/audio');
  await page.getByRole('button', { name: 'Start microphone' }).click();
  const alert = page.getByRole('alert').first();
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).toContainText(/permission|allow|blocked/i);
  await expect(page.getByRole('button', { name: 'Start microphone' })).toBeVisible(); // can try again
  // The rest of the app still works with no microphone.
  await page.goto('/academies/kebero');
  await page.getByRole('tab', { name: 'Play' }).click();
  await page.keyboard.press('f');
  await expect(page.getByRole('status').filter({ hasText: 'Played: Left head' })).toBeVisible();
});
