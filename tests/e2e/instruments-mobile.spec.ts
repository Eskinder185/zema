import { expect, freshStart, test } from './fixtures';

test.beforeEach(async ({ page }) => freshStart(page));

for (const academy of ['kebero', 'tsenatsil', 'begena', 'krar']) {
  test(`${academy} on a phone: no horizontal scroll and touch pads respond`, async ({ page }) => {
    await page.goto(`/academies/${academy}`);
    await page.getByRole('tab', { name: 'Play' }).click();
    const target =
      academy === 'kebero' ? page.getByRole('button', { name: 'Left head' }) : academy === 'tsenatsil' ? page.getByRole('button', { name: 'Shake the tsenatsil' }) : page.getByRole('button', { name: 'String 1', exact: true });
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(40);
    await target.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true });
    await expect(page.getByRole('status').filter({ hasText: 'Played:' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `docs/screenshots/phase3-${academy}-mobile.png`, fullPage: true });
  });
}
