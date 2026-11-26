import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

test.use({ launchOptions: fakeFileLaunch('pluck-g3.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

test('tuning studio reads a confident in-tune value for the target string', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/academies/krar');
  await page.getByRole('tab', { name: 'Tune' }).click();
  await page.getByRole('button', { name: 'New profile' }).click();
  await page.getByRole('spinbutton', { name: 'Tonic Hz' }).fill('196');
  await page.getByRole('button', { name: 'Start microphone' }).click();
  const verdict = page.getByTestId('tuner-verdict');
  await expect(verdict.getByText('In tune')).toBeVisible({ timeout: 30_000 });
  await expect(verdict).toContainText(/19[5-7]\.\d Hz/);
  await page.screenshot({ path: 'docs/screenshots/phase3-krar-tuning.png', fullPage: true });
});
