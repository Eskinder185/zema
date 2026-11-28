import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { devSignIn, devSubject } from './helpers';

/** These tests run against the production build served by `vite preview` (the service worker is not registered in dev). */
const PREVIEW = `http://localhost:${process.env.ZEMA_E2E_PREVIEW_PORT ?? '4273'}`;
test.use({ baseURL: PREVIEW });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('zema.e2e.init')) {
      localStorage.clear();
      localStorage.setItem('zema.preferences', JSON.stringify({ state: { language: 'en', theme: 'light' }, version: 1 }));
      sessionStorage.setItem('zema.e2e.init', '1');
    }
  });
});

async function controlled(page: Page) {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // the first load is not controlled; the reload is
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('installable: manifest, icons and a build-stamped service worker that never handles the API', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.name).toContain('ZEMA');
  expect(manifest.display).toBe('standalone');
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  const pre = await (await request.get('/precache-manifest.json')).json();
  expect(pre.build).toMatch(/^[0-9a-f]{12}$/);
  expect(pre.files.some((f: string) => f.startsWith('/assets/') && f.endsWith('.js'))).toBe(true);
  const sw = await (await request.get('/sw.js')).text();
  expect(sw).not.toContain('__BUILD_ID__');
  expect(sw).toContain(pre.build);
  expect(sw).toContain("startsWith('/api/')");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0); // before navigation nothing is loaded
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
});

test('the app shell is cached for offline use and the cache never contains private API data', async ({ page }) => {
  await controlled(page);
  await devSignIn(page);
  await page.goto('/imports');
  const keys = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) out.push(`${name} ${new URL(r.url).pathname}`);
    return out;
  });
  expect(keys.some((k) => k.startsWith('zema-app-') && k.endsWith(' /'))).toBe(true);
  expect(keys.filter((k) => /\/assets\/.*\.js$/.test(k)).length).toBeGreaterThan(5);
  expect(keys.filter((k) => k.includes('/api/'))).toEqual([]);
});

test('offline: lessons and practice work, results are buffered, and they sync after reconnecting', async ({ page, context }) => {
  test.setTimeout(150_000);
  await controlled(page);
  await devSignIn(page);
  const subject = await devSubject(page);
  await page.goto('/academies/kebero/exercise/kebero-left-pulse');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByTestId('offline-banner')).toContainText('You are offline');
  await page.getByRole('combobox', { name: 'Repeats' }).selectOption('1');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const t0 = Date.now();
  for (let k = 0; k < 8; k++) {
    await page.waitForTimeout(Math.max(0, t0 + 4300 + k * 1000 - Date.now()));
    await page.keyboard.press('f');
  }
  await expect(page.getByTestId('inst-metrics')).toBeVisible({ timeout: 20_000 });
  // The result is kept locally and queued for the account.
  await expect(page.getByTestId('offline-banner')).toContainText('1 practice results are saved here');
  await page.goto('/history');
  await expect(page.getByTestId('acad-kebero')).toContainText('1 attempts');
  await page.goto('/practice-plan'); // a full reload of another page also works offline
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice plan' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);
  await expect(page.getByTestId('pending-banner')).toHaveCount(0, { timeout: 30_000 });
  const res = await page.request.get('/api/v1/practice/sessions', { headers: { 'X-Zema-Dev-User': subject } });
  const sessions = (await res.json()) as Array<{ exercise_key: string }>;
  expect(sessions.map((s) => s.exercise_key)).toContain('kebero-left-pulse');
});

test('storage controls: usage, delete saved app files, delete local data', async ({ page }) => {
  await controlled(page);
  await page.goto('/settings');
  await expect(page.getByTestId('pwa-status')).toContainText('The app can start offline.');
  await expect(page.getByTestId('pwa-usage')).toContainText(/Storage used:|does not report/);
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('zema.profile') ?? '{"state":{},"version":1}');
    raw.state.attempts = [{ key: 'exercise:thirds', configHash: 'c', overall: 70, status: 'scored', createdAt: new Date().toISOString(), findingKinds: [] }];
    localStorage.setItem('zema.profile', JSON.stringify(raw));
  });
  await page.reload();
  await expect(page.getByTestId('pwa-local')).toContainText('1 practice attempts');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete all data on this device' }).click();
  await expect(page.getByTestId('pwa-local')).toContainText('0 practice attempts');
  await page.getByRole('button', { name: 'Delete saved app files' }).click();
  await expect(page.getByText('Saved app files deleted.')).toBeVisible();
  const remaining = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('zema-')).length);
  expect(remaining).toBe(0);
  await page.screenshot({ path: 'docs/screenshots/phase4-offline-storage.png', fullPage: true });
});

test('shared device: another account’s local data is never mixed in or synced, and can be removed', async ({ page }) => {
  test.setTimeout(120_000);
  await controlled(page);
  await devSignIn(page);
  await page.goto('/pathways');
  await page.getByRole('tab', { name: 'Kebero' }).click();
  await page.getByTestId('comp-keb.pulse').getByRole('button', { name: 'Mark as done myself' }).click();
  await page.goto('/settings');
  await expect(page.getByTestId('sync-status')).toContainText('In step with your account.', { timeout: 30_000 });

  // A different person signs in on the same device.
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Use local developer identity' }).click();
  await expect(page.getByTestId('foreign-data-banner')).toContainText('data from a different account');
  await page.screenshot({ path: 'docs/screenshots/phase4-shared-device.png', fullPage: true });
  await page.getByRole('button', { name: 'Remove it and continue' }).click();
  await expect(page.getByTestId('foreign-data-banner')).toHaveCount(0);
  await page.goto('/pathways');
  await page.getByRole('tab', { name: 'Kebero' }).click();
  await expect(page.getByTestId('comp-keb.pulse').getByText('Not started')).toBeVisible();
});


test('Content-Security-Policy and security headers are enforced and the app runs under them', async ({ page, request }) => {
  test.setTimeout(90_000);
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("script-src 'self'");
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['content-security-policy']).toContain("object-src 'none'");
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['permissions-policy']).toContain('microphone=(self)');
  expect(h['strict-transport-security']).toContain('max-age');

  const violations: string[] = [];
  page.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text()));
  await page.goto('/');
  // Inline script injection is blocked (eval is excluded by the policy text: there is no 'unsafe-eval'; the CDP evaluate
  // call itself is exempt from CSP, so it cannot be used to test eval).
  expect(h['content-security-policy']).not.toContain('unsafe-eval');
  const injected = await page.evaluate(() => {
    const el = document.createElement('script');
    el.textContent = 'window.__pwned = true';
    document.head.appendChild(el);
    return (window as unknown as { __pwned?: boolean }).__pwned === true;
  });
  expect(injected).toBe(false);
  // The real pipeline (AudioWorklet, workers, blob media, microphone) works under the policy.
  for (const path of ['/pathways', '/history', '/library', '/settings/ai', '/academies/kebero']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  }
  await page.goto('/settings/audio');
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening').first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Stop microphone/ }).click();
  expect(violations.filter((v) => !/inline script|unsafe-eval|'unsafe-eval'/.test(v) || /worklet|worker|blob/i.test(v))).toEqual([]);
});
