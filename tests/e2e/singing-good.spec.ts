import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

// The fake microphone plays a steady harmonic tone exactly at the exercise target (B3).
test.use({ launchOptions: fakeFileLaunch('tone-good.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

test('singing on pitch earns a passing score; a second attempt shows a compatible comparison', async ({ page, consoleErrors }) => {
  test.setTimeout(120_000);
  await page.goto('/studio/exercise/sustain-4');
  await page.getByRole('tab', { name: 'Assess' }).click();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByText('B3').first()).toBeVisible();
  await page.getByRole('button', { name: 'Start assessment' }).click();
  const score = page.getByLabel(/Score \d+(\.\d+)? out of 100/);
  await expect(score).toBeVisible({ timeout: 40_000 });
  const value = Number((await score.getAttribute('aria-label'))!.match(/Score ([\d.]+)/)![1]);
  expect(value).toBeGreaterThanOrEqual(65);
  await page.screenshot({ path: 'docs/screenshots/phase2-exercise-result.png', fullPage: true });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('comparison')).toBeVisible({ timeout: 40_000 });
  expect(consoleErrors).toEqual([]);
});

test('tuner shows a confident in-tune reading for a steady tone', async ({ page }) => {
  await page.goto('/tuner');
  await page.getByRole('button', { name: 'Start microphone' }).click();
  const reading = page.locator('section[aria-labelledby="tuner-reading"]');
  await expect(reading.getByText('B3', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(reading.getByText('In tune')).toBeVisible();
});

test('voice discovery refuses to estimate a range from a single sustained note', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/voice-discovery');
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
  await page.getByRole('listitem').filter({ hasText: 'Sustained comfortable note' }).getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Sustained comfortable note' }).getByRole('button', { name: 'Redo' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Analyse my voice' }).click();
  await expect(page.getByText('Insufficient evidence')).toBeVisible();
});
