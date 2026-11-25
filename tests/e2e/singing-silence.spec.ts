import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

test.use({ launchOptions: fakeFileLaunch('silence.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

test('silence cannot earn a score', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/studio/exercise/sustain-4');
  await page.getByRole('tab', { name: 'Assess' }).click();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await page.getByRole('button', { name: 'Start assessment' }).click();
  await expect(page.getByRole('heading', { name: 'Not enough evidence to score' })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByLabel(/Score \d+ out of 100/)).toHaveCount(0);
});
