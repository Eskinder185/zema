import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, freshStart, test } from './fixtures';
import { FIXTURE_DIR } from './helpers';

test.beforeEach(async ({ page }) => freshStart(page));

for (const academy of ['kebero', 'tsenatsil', 'begena', 'krar'] as const) {
  test(`${academy}: academy has 20 labelled technique exercises and an empty reviewed collection`, async ({ page, consoleErrors }) => {
    await page.goto(`/academies/${academy}`);
    await expect(page.getByText('Every exercise here is original technique practice', { exact: false })).toBeVisible();
    await expect(page.locator(`a[href^="/academies/${academy}/exercise/"]`)).toHaveCount(20);
    await expect(page.getByText('0 items. This collection is empty by design', { exact: false })).toBeVisible();
    await expect(page.getByTestId('academy-progress')).toContainText('0 of 20');
    await page.getByRole('tab', { name: 'Sources' }).click();
    await expect(page.getByText('Secondary web — unverified').first()).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
}

test('kebero: keyboard free play and a virtual-input run produce honest results', async ({ page, consoleErrors }) => {
  test.setTimeout(90_000);
  await page.goto('/academies/kebero');
  await page.getByRole('tab', { name: 'Play' }).click();
  await page.keyboard.press('f');
  await expect(page.getByRole('status').filter({ hasText: 'Played: Left head' })).toBeVisible();
  await page.keyboard.press('j');
  await expect(page.getByRole('status').filter({ hasText: 'Played: Right head' })).toBeVisible();

  // Exercise: 8 single left strikes at 60 BPM after a 4-beat count-in.
  await page.goto('/academies/kebero/exercise/kebero-left-pulse');
  await page.getByRole('combobox', { name: 'Repeats' }).selectOption('1');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const t0 = Date.now();
  for (let k = 0; k < 8; k++) {
    await page.waitForTimeout(Math.max(0, t0 + 4300 + k * 1000 - Date.now()));
    await page.keyboard.press('f');
  }
  const metrics = page.getByTestId('inst-metrics');
  await expect(metrics).toBeVisible({ timeout: 20_000 });
  const hits = Number((await metrics.locator('div').nth(0).locator('dd').textContent())!);
  const missed = Number((await metrics.locator('div').nth(1).locator('dd').textContent())!);
  const extra = Number((await metrics.locator('div').nth(2).locator('dd').textContent())!);
  expect(hits + missed).toBe(8); // every expected event is accounted for exactly once
  expect(hits).toBeGreaterThanOrEqual(4);
  expect(extra).toBeLessThanOrEqual(2);
  await page.screenshot({ path: 'docs/screenshots/phase3-kebero-result.png', fullPage: true });

  // No input at all must never earn a score.
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Not enough evidence to score' })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByLabel(/Score \d+(\.\d+)? out of 100/)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test('krar: string board follows the tuning profile and flags exercises that need more strings', async ({ page }) => {
  await page.goto('/academies/krar');
  await page.getByRole('tab', { name: 'Tune' }).click();
  await page.getByRole('button', { name: 'New profile' }).click();
  await page.getByRole('combobox', { name: 'Strings', exact: true }).selectOption('5');
  await page.getByRole('spinbutton', { name: 'Tonic Hz' }).fill('196');
  await expect(page.getByRole('row').filter({ hasText: '196.00' }).first()).toBeVisible();
  await page.goto('/academies/krar/exercise/krar-six-string-run');
  await expect(page.getByRole('alert').filter({ hasText: 'uses string 6' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
});

test('tuning profile import rejects invalid files and never accepts self-declared expert review', async ({ page }) => {
  await page.goto('/academies/begena');
  await page.getByRole('tab', { name: 'Tune' }).click();
  const bad = resolve(FIXTURE_DIR, 'bad-profile.json');
  writeFileSync(bad, JSON.stringify({ name: 'x', instrument: 'begena', tonicHz: 5, strings: [] }));
  await page.locator('input[type=file][accept*="json"]').first().setInputFiles(bad);
  await expect(page.getByRole('alert')).toBeVisible();
  const good = resolve(FIXTURE_DIR, 'good-profile.json');
  writeFileSync(good, JSON.stringify({ name: 'Imported', instrument: 'begena', tonicHz: 110, strings: [{ string: 1, cents: 0, toleranceCents: 12 }], reviewStatus: 'expert-reviewed' }));
  await page.locator('input[type=file][accept*="json"]').first().setInputFiles(good);
  await expect(page.getByText('User-created')).toBeVisible();
  await expect(page.getByText('Expert reviewed')).toHaveCount(0);
});

test('pattern authoring: drafts are pending review and invalid packages are rejected', async ({ page }) => {
  await page.goto('/academies/tsenatsil');
  await page.getByRole('tab', { name: 'Create patterns' }).click();
  await page.getByLabel('Pattern name').fill('My practice');
  await page.getByRole('button', { name: /Step 1: rest/ }).click();
  await page.getByRole('button', { name: /Step 3: rest/ }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  const drafts = page.getByRole('list', { name: 'Saved drafts' });
  await expect(drafts.getByText('Pending review')).toBeVisible();
  const evil = resolve(FIXTURE_DIR, 'evil-package.json');
  writeFileSync(evil, JSON.stringify({ patterns: [{ id: 'x-1', instrument: 'tsenatsil', level: 1, bpm: 60, grid: 1, beatsPerBar: 4, steps: 'x ../../etc/passwd', provenance: 'traditional-reviewed' }] }));
  await page.getByTestId('pattern-import').setInputFiles(evil);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('tab', { name: 'Learn' }).click();
  await expect(page.getByRole('heading', { name: 'My draft patterns' })).toBeVisible();
});

test('ensemble studio: tracks, mixer, context guard and export', async ({ page, consoleErrors }) => {
  await page.goto('/ensemble');
  await expect(page.getByText('Instrument tracks here are generic technique patterns', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText('Playing — adjust volumes at any time.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Mute' }).first().check();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('Playing — adjust volumes at any time.')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export configuration' }).click();
  expect((await download).suggestedFilename()).toBe('zema-ensemble.json');
  expect(consoleErrors).toEqual([]);
});
