import { expect, freshStart, test } from './fixtures';

/**
 * Cross-engine smoke tests. They run in Chromium (desktop project), and in Firefox and WebKit when
 * ZEMA_BROWSER_MATRIX=1 (see playwright.config.ts). WebKit has no fake microphone, so only capability and error handling
 * are asserted there — see docs/BROWSER_COMPATIBILITY.md for what is and is not verified per engine.
 */
test.beforeEach(async ({ page }) => freshStart(page));

const PAGES = ['/', '/pathways', '/practice-plan', '/history', '/library', '/settings', '/academies/kebero', '/academies/krar', '/help'];

test('core pages render without console errors', async ({ page, consoleErrors }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  }
  // Network-less assertions only: API 401/connection noise is not produced for guests.
  expect(consoleErrors.filter((e) => !/favicon|manifest/i.test(e))).toEqual([]);
});

test('language switch to Amharic persists across reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('group', { name: 'Language' }).first().getByRole('button', { name: /አማ/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('እንኳን');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('እንኳን');
  await expect(page.locator('html')).toHaveAttribute('lang', 'am');
});

test('keyboard-operated virtual kebero responds in this engine', async ({ page }) => {
  await page.goto('/academies/kebero');
  await page.getByRole('tab', { name: 'Play' }).click();
  await page.keyboard.press('f');
  await expect(page.getByRole('status').filter({ hasText: 'Played: Left head' })).toBeVisible();
  await page.keyboard.press('j');
  await expect(page.getByRole('status').filter({ hasText: 'Played: Right head' })).toBeVisible();
});

test('audio capabilities are reported honestly and microphone failure is recoverable', async ({ page, browserName }) => {
  await page.goto('/settings/audio');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const caps = await page.evaluate(() => ({ worklet: typeof AudioWorkletNode !== 'undefined', capture: !!navigator.mediaDevices?.getUserMedia, ctx: typeof AudioContext !== 'undefined' || 'webkitAudioContext' in window }));
  if (!caps.ctx || !caps.worklet || !caps.capture) {
    // An engine without Web Audio / AudioWorklet / capture (e.g. the Windows WebKit build): the app must explain, not crash.
    const startBtn = page.getByRole('button', { name: 'Start microphone' });
    if (await startBtn.isVisible()) await startBtn.click();
    await expect(page.getByText(/cannot capture audio|not supported|not available/i).or(page.getByRole('alert')).first()).toBeVisible({ timeout: 10_000 });
    return;
  }
  const start = page.getByRole('button', { name: 'Start microphone' });
  await expect(start).toBeVisible();
  await start.click();
  // Either capture starts, or a clear, announced message with a way out appears — never a silent hang or a crash.
  await expect(page.getByRole('status').getByText('Listening').or(page.getByRole('alert')).first()).toBeVisible({ timeout: 15_000 });
  if (browserName !== 'webkit') await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible();
  const stop = page.getByRole('button', { name: /Stop microphone/ });
  if (await stop.isVisible()) {
    await stop.click();
    await expect(page.getByRole('button', { name: 'Start microphone' })).toBeVisible();
  }
});

for (const width of [320, 375, 430, 768, 1024, 1440]) {
  test(`layout at ${width}px: no horizontal scroll, one navigation landmark set, tappable controls`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    for (const path of ['/', '/pathways', '/practice-plan', '/history', '/settings', '/academies/kebero']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
    }
    await page.goto('/');
    if (width < 1024) await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
    else await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    // WCAG 2.2 target size (minimum 24×24 CSS px) for buttons and form controls.
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main button, main select, main input:not([type=hidden]):not(.sr-only), nav a')]
        .filter((el) => el.offsetParent !== null && !el.classList.contains('sr-only'))
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && (r.width < 24 || r.height < 24))
        .map(({ el, r }) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
    expect(small).toEqual([]);
  });
}
