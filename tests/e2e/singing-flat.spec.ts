import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

// Same exercise, but the "singer" is 80 cents flat throughout.
test.use({ launchOptions: fakeFileLaunch('tone-flat.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

test('singing flat lowers the score and produces evidence-based feedback', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/studio/exercise/sustain-4');
  await page.getByRole('tab', { name: 'Assess' }).click();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await page.getByRole('button', { name: 'Start assessment' }).click();
  const score = page.getByLabel(/Score \d+(\.\d+)? out of 100/);
  await expect(score).toBeVisible({ timeout: 40_000 });
  const value = Number((await score.getAttribute('aria-label'))!.match(/Score ([\d.]+)/)![1]);
  expect(value).toBeLessThan(55);
  await expect(page.getByText(/cents (below the melody|lower than the target)/).first()).toBeVisible();
});
