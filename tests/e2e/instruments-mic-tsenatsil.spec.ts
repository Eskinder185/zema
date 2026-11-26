import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

test.use({ launchOptions: fakeFileLaunch('tsenatsil-shakes.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

test('each shake is detected once despite internal rattles', async ({ page }) => {
  test.setTimeout(45_000);
  await page.goto('/academies/tsenatsil');
  await page.getByRole('tab', { name: 'Calibrate microphone' }).click();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
  await page.getByRole('button', { name: 'Record 6 s' }).click();
  await expect(page.getByTestId('calib-count-shake')).toContainText('detected', { timeout: 15_000 });
  const n = Number((await page.getByTestId('calib-count-shake').textContent())!.match(/\d+/)![0]);
  expect(n).toBeGreaterThanOrEqual(4); // 6 s of one shake per 1.2 s ⇒ ~5
  expect(n).toBeLessThanOrEqual(6);
});
