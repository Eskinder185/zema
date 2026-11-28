import AxeBuilder from '@axe-core/playwright';
import { expect, freshStart, test } from './fixtures';
import { devSignIn } from './helpers';

test.beforeEach(async ({ page }) => freshStart(page));

test('guest journey: pathways, practice plan and an honest empty progress record', async ({ page, consoleErrors }) => {
  await page.goto('/pathways');
  await expect(page.getByRole('heading', { level: 1, name: 'Learning pathways' })).toBeVisible();
  await expect(page.getByText(/nothing is locked/i)).toBeVisible();
  await page.getByRole('tab', { name: 'Kebero' }).click();
  const comp = page.getByTestId('comp-keb.pulse');
  await expect(comp.getByText('Not started')).toBeVisible();
  // Everything stays open: an advanced competency offers its exercises even though prerequisites are unmet.
  await expect(page.getByTestId('comp-keb.displaced-accent').getByRole('link').first()).toBeVisible();
  await comp.getByRole('button', { name: 'Mark as done myself' }).click();
  await expect(page.getByTestId('course-kebero-foundations')).toContainText('1 of 3');
  await page.reload();
  await page.getByRole('tab', { name: 'Kebero' }).click();
  await expect(page.getByTestId('comp-keb.pulse').getByText('Confirmed by you')).toBeVisible();

  await page.goto('/practice-plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Practice plan' })).toBeVisible();
  await page.getByLabel('Session length').selectOption('30');
  const steps = page.getByRole('list', { name: 'Practice plan steps' }).getByRole('listitem');
  expect(await steps.count()).toBeGreaterThanOrEqual(4);
  await expect(page.getByText(/No AI is used/)).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/phase4-plan.png', fullPage: true });

  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'No practice recorded yet' })).toBeVisible();
  await expect(page.getByTestId('series')).toHaveCount(0);
  await page.goto('/achievements');
  // Confirming a competency yourself is real evidence for exactly one achievement; nothing else is earned.
  await expect(page.getByText('1 of 9 earned')).toBeVisible();
  await expect(page.getByTestId('ach-first-scored')).toContainText('Progress: 0 of 1');
  expect(consoleErrors).toEqual([]);
});

test('a real virtual-input attempt appears in the progress center with its measured findings', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/academies/kebero/exercise/kebero-left-pulse');
  await page.getByRole('combobox', { name: 'Repeats' }).selectOption('1');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const t0 = Date.now();
  for (let k = 0; k < 8; k++) {
    await page.waitForTimeout(Math.max(0, t0 + 4300 + k * 1000 - Date.now()));
    await page.keyboard.press('f');
  }
  await expect(page.getByTestId('inst-metrics')).toBeVisible({ timeout: 20_000 });

  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'No practice recorded yet' })).toHaveCount(0);
  await expect(page.getByText('Attempts', { exact: true }).first()).toBeVisible();
  const today = new Date().getDate();
  await expect(page.getByLabel(new RegExp(`^Day ${today}: 1 attempts`))).toBeVisible();
  await expect(page.getByTestId('acad-kebero')).toContainText('1 attempts');
  await page.screenshot({ path: 'docs/screenshots/phase4-progress.png', fullPage: true });
  // Home reflects the same record.
  await page.goto('/');
  await expect(page.getByTestId('home-practice')).toContainText('You practised on 1 of the last 28 days');
});

const PAGES = ['/', '/pathways', '/practice-plan', '/history', '/achievements', '/library', '/favorites', '/feedback', '/instructor', '/content', '/settings', '/settings/ai', '/settings/audio', '/account', '/operations', '/academies/krar', '/academies/begena', '/help'];

for (const mode of ['desktop', 'phone'] as const) {
  test(`accessibility (axe) and layout on ${mode}`, async ({ page }) => {
    test.setTimeout(120_000);
    if (mode === 'phone') await page.setViewportSize({ width: 412, height: 915 });
    const problems: string[] = [];
    for (const path of PAGES) {
      await page.goto(path);
      await page.getByRole('main').waitFor();
      await page.waitForTimeout(250);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      for (const v of results.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
        problems.push(`${path}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) problems.push(`${path}: horizontal overflow ${overflow}px`);
    }
    expect(problems).toEqual([]);
  });
}

test('basic mode explains in plain language and advanced mode shows the numbers behind a result', async ({ page }) => {
  await page.addInitScript(() => {
    const now = Date.now();
    const mk = (i: number) => ({ key: 'song:abc', configHash: 'cfgA', overall: 50 + i, status: 'scored', createdAt: new Date(now - (4 - i) * 3_600_000).toISOString(), findingKinds: ['start-low'], findings: [{ kind: 'start-low', phraseIndex: 1, magnitude: 60 }], academy: 'mezmur', dimensions: { pitchAccuracy: 0.7 }, scoreVersion: 'zema.vocal-score@1.0.0' });
    if (!sessionStorage.getItem('zema.e2e.seed')) {
      sessionStorage.setItem('zema.e2e.seed', '1');
      // Test fixture only: a fixed record so the screen under test has something to explain.
      localStorage.setItem('zema.profile', JSON.stringify({ state: { attempts: [0, 1, 2].map(mk) }, version: 1 }));
    }
  });
  await page.goto('/history');
  const card = page.getByTestId('advice-voc-start-low');
  await expect(card).toContainText('started phrase 2 below the reference in 3 of your last 3 attempts');
  await expect(card.getByText('How this was worked out')).toHaveCount(0);
  await page.goto('/settings');
  await page.getByLabel('Feedback detail').selectOption('advanced');
  await page.goto('/history');
  await page.getByTestId('advice-voc-start-low').getByText('How this was worked out').click();
  await expect(page.getByTestId('advice-voc-start-low')).toContainText('attemptsWith:start-low = 3');
  await expect(page.getByText(/Configuration: cfgA/)).toBeVisible();
});

test('personal data export contains only the signed-in account’s data', async ({ page }) => {
  await devSignIn(page);
  await page.goto('/account');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export my data' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('zema-export.json');
  const body = JSON.parse(await (await import('node:fs/promises')).readFile((await file.path())!, 'utf8')) as { schema: string; library_items: unknown[] };
  expect(body.schema).toBe('zema.export/1');
  expect(body.library_items).toEqual([]);
});
