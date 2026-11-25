import { resolve } from 'node:path';
import { expect, freshStart, test } from './fixtures';
import { FIXTURE_DIR, devSignIn } from './helpers';

test.beforeEach(async ({ page }) => freshStart(page));

test('import → background analysis → playback → melody edit → practice → delete', async ({ page, consoleErrors }) => {
  test.setTimeout(150_000);
  await devSignIn(page);
  await page.goto('/imports');
  await page.getByTestId('file-input').setInputFiles(resolve(FIXTURE_DIR, 'melody.wav'));
  const queue = page.locator('section[aria-labelledby="queue"]');
  await queue.getByLabel('Amharic title').fill('የሙከራ ዜማ');
  await queue.getByLabel('Rights and permission').selectOption('own-recording');
  await queue.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('Uploaded')).toBeVisible();

  // The real worker analyses it in the background; the page polls status.
  const item = page.getByTestId('library-item').filter({ hasText: 'የሙከራ ዜማ' });
  await expect(item.getByText('Ready')).toBeVisible({ timeout: 90_000 });
  await page.screenshot({ path: 'docs/screenshots/phase2-imports.png', fullPage: true });

  // Duplicate detection.
  await page.getByTestId('file-input').setInputFiles(resolve(FIXTURE_DIR, 'melody.wav'));
  await queue.getByLabel('Amharic title').last().fill('dup');
  await queue.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('Already in your library')).toBeVisible();
  // The browser logs the (expected) HTTP 409 duplicate response; nothing else may appear.
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (/status of 409/.test(consoleErrors[i]!)) consoleErrors.splice(i, 1);

  // Detail: playable media + analysis report.
  await item.getByRole('link', { name: /የሙከራ ዜማ/ }).click();
  const audio = page.getByTestId('playback-audio');
  await expect(audio).toBeVisible();
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => (a.readyState >= 1 ? a.duration : 0)), { timeout: 15_000 }).toBeGreaterThan(3.5);
  const report = page.getByTestId('analysis-report');
  await expect(report.getByText('Reliable', { exact: true })).toBeVisible();
  await expect(report.getByText('Likely solo voice')).toBeVisible();

  // Melody editor: non-destructive edit saved as a version.
  await page.getByRole('link', { name: 'Edit melody' }).click();
  await expect(page.getByRole('img', { name: /Waveform and pitch contour/ })).toBeVisible();
  await page.getByLabel('Selection start (s)').fill('0.3');
  await page.getByLabel('Selection end (s)').fill('0.9');
  await page.getByRole('button', { name: 'Octave up' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('button', { name: 'Mark phrase' }).click();
  await page.getByRole('button', { name: 'Save new version' }).click();
  await expect(page.getByText('Saved as version 1')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/phase2-melody-editor.png', fullPage: true });

  // Practice in the Singing Studio (fake capture device: not singing → honest result).
  await page.goto('/studio');
  await page.getByRole('link', { name: /የሙከራ ዜማ/ }).click();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
  await page.getByText('Listen, then sing (assessment)').click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Your result|Not enough evidence to score/ })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'docs/screenshots/phase2-song-studio.png', fullPage: true });

  // Delete (with confirmation) removes the item.
  await page.goto('/imports');
  page.once('dialog', (d) => void d.accept());
  await item.getByRole('button', { name: /Delete/ }).click();
  await expect(item).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
