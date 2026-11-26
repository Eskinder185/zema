import { expect, freshStart, test } from './fixtures';
import { fakeFileLaunch } from './helpers';

test.use({ launchOptions: fakeFileLaunch('kebero-strikes.wav') });
test.beforeEach(async ({ page }) => freshStart(page));

test('calibration detects strikes; identical sounds fall back to timing-only', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/academies/kebero');
  await page.getByRole('tab', { name: 'Calibrate microphone' }).click();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
  for (const side of ['left', 'right'] as const) {
    const row = page.getByRole('listitem').filter({ hasText: side === 'left' ? 'Left head position' : 'Right head position' });
    await row.getByRole('button', { name: 'Record 6 s' }).click();
    await expect(page.getByTestId(`calib-count-${side}`)).toContainText('detected', { timeout: 15_000 });
    const n = Number((await page.getByTestId(`calib-count-${side}`).textContent())!.match(/\d+/)![0]);
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(8);
  }
  await page.getByRole('button', { name: 'Save calibration' }).click();
  await expect(page.getByText('did not sound different enough')).toBeVisible();
  await expect(page.getByTestId('calib-stored')).toContainText('Timing-only evaluation');
  await page.screenshot({ path: 'docs/screenshots/phase3-kebero-calibration.png', fullPage: true });
});
