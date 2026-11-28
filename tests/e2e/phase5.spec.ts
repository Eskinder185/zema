import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, freshStart, test } from './fixtures';
import { FIXTURE_DIR, devSignIn, devSubject, signedInContext } from './helpers';

const dev = (subject: string) => ({ 'X-Zema-Dev-User': subject, 'X-Zema-Dev-Name': 'E2E' });

test.beforeEach(async ({ page }) => freshStart(page));

test('privacy: retention choice, and permanent account deletion that really removes server data', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await devSignIn(page);
  const subject = await devSubject(page);
  const me = (await (await page.request.get('/api/v1/me', { headers: dev(subject) })).json()) as { id: string };
  const cid = crypto.randomUUID();
  expect((await page.request.put(`/api/v1/studio/collections/${cid}`, { headers: dev(subject), data: { name: 'Private study', items: [] } })).status()).toBe(200);

  await page.goto('/account');
  const panel = page.getByRole('region', { name: 'Privacy and your recordings' });
  await expect(panel).toContainText('analysed on this device and are not uploaded');
  await panel.getByLabel('Automatically delete my imported recordings').selectOption('30');
  await expect(panel.getByText('Saved.')).toBeVisible();
  const prefs = (await (await page.request.get('/api/v1/me/preferences', { headers: dev(subject) })).json()) as { recording_retention_days: number | null };
  expect(prefs.recording_retention_days).toBe(30);

  // Deletion needs the exact phrase.
  const del = panel.getByRole('button', { name: 'Delete my account permanently' });
  await expect(del).toBeDisabled();
  await panel.getByLabel(/Type DELETE MY ACCOUNT to confirm/).fill('delete');
  await expect(del).toBeDisabled();
  await panel.getByLabel(/Type DELETE MY ACCOUNT to confirm/).fill('DELETE MY ACCOUNT');
  await del.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('foreign-data-banner')).toHaveCount(0);
  expect(await devSubject(page)).toBe(''); // signed out locally

  // The server holds nothing for that identity any more: signing in with the same subject gives a brand-new empty account.
  const again = (await (await page.request.get('/api/v1/me', { headers: dev(subject) })).json()) as { id: string };
  expect(again.id).not.toBe(me.id);
  expect(await (await page.request.get('/api/v1/studio/collections', { headers: dev(subject) })).json()).toEqual([]);
  void browser;
  void baseURL;
});

test('operations status is for administrators only and shows live worker and queue data', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const learner = await signedInContext(browser, baseURL!);
  const admin = await signedInContext(browser, baseURL!, ['admin']);
  await learner.page.goto('/operations');
  await expect(learner.page.getByTestId('ops-gate')).toBeVisible();
  expect((await learner.page.request.get('/api/v1/admin/ops', { headers: dev(learner.subject) })).status()).toBe(403);

  await admin.page.goto('/operations');
  await expect(admin.page.getByTestId('ops-api')).toBeVisible();
  await expect(admin.page.getByTestId('ops-queue')).toBeVisible();
  await expect(admin.page.getByTestId('ops-workers')).toBeVisible({ timeout: 40_000 }); // the E2E worker heartbeats every 15 s
  await expect(admin.page.getByTestId('ops-api')).toContainText('Database');
  const text = await admin.page.getByRole('main').innerText();
  expect(text).not.toMatch(/@|\.wav|Bearer/); // counts and timings only
  await admin.page.screenshot({ path: 'docs/screenshots/phase5-operations.png', fullPage: true });
  await learner.context.close();
  await admin.context.close();
});

test('an expired account session is explained and local practice keeps working', async ({ page }) => {
  await devSignIn(page);
  await page.route('**/api/v1/studio/state', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'Invalid or expired token' }) }));
  await page.goto('/pathways');
  await page.getByRole('tab', { name: 'Kebero' }).click();
  await page.getByTestId('comp-keb.pulse').getByRole('button', { name: 'Mark as done myself' }).click(); // triggers a sync attempt
  await expect(page.getByTestId('session-expired-banner')).toContainText('session has expired');
  await expect(page.getByTestId('comp-keb.pulse').getByText('Confirmed by you')).toBeVisible(); // nothing was lost
  await page.getByTestId('session-expired-banner').getByRole('link', { name: 'Sign in again' }).click();
  await expect(page).toHaveURL(/\/account$/);
});

test('API outage: the import screen explains the failure and recovers when the service returns', async ({ page }) => {
  await devSignIn(page);
  let down = true;
  await page.route('**/api/v1/library/items', (route) => (down ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"Service unavailable"}' }) : route.continue()));
  await page.goto('/imports');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('imports-load-failed')).toBeVisible({ timeout: 15_000 });
  down = false;
  await page.reload();
  await expect(page.getByTestId('file-input')).toBeAttached();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('invalid and corrupt files are rejected or fail safely with a way to recover', async ({ page, consoleErrors }) => {
  test.setTimeout(150_000);
  await devSignIn(page);
  await page.goto('/imports');
  // 1) Not audio at all: refused in the browser before anything is uploaded.
  await page.getByTestId('file-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not audio') });
  await expect(page.getByRole('alert').first()).toBeVisible();
  // 2) A text file renamed .wav: the server inspects the bytes and refuses it.
  await page.getByTestId('file-input').setInputFiles({ name: 'fake.wav', mimeType: 'audio/wav', buffer: Buffer.from('this is plain text pretending to be audio') });
  const queue = page.locator('section[aria-labelledby="queue"]');
  await queue.getByLabel('English title').first().fill('Fake audio');
  await queue.getByLabel('Rights and permission').first().selectOption('own-recording');
  await queue.getByRole('button', { name: 'Upload', exact: true }).first().click();
  await expect(page.getByText(/unsupported|not a supported|unrecogni[sz]ed|could not be uploaded|Upload failed/i).first()).toBeVisible({ timeout: 20_000 });
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (/status of (415|400)/.test(consoleErrors[i]!)) consoleErrors.splice(i, 1);
  // 3) Valid header, corrupt body: accepted, then the worker fails permanently; the item stays listed with recovery actions.
  const corrupt = Buffer.concat([Buffer.from('RIFF\x24\x10\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x44\xac\x00\x00\x88\x58\x01\x00\x02\x00\x10\x00data\x00\x10\x00\x00', 'latin1'), Buffer.alloc(40, 7)]);
  await page.reload();
  await page.getByTestId('file-input').setInputFiles({ name: 'corrupt.wav', mimeType: 'audio/wav', buffer: corrupt });
  const q2 = page.locator('section[aria-labelledby="queue"]');
  await q2.getByLabel('English title').first().fill('Corrupt take');
  await q2.getByLabel('Rights and permission').first().selectOption('own-recording');
  await q2.getByRole('button', { name: 'Upload', exact: true }).first().click();
  const item = page.getByTestId('library-item').filter({ hasText: 'Corrupt take' });
  await expect(item.getByText(/Failed|could not be analy/i).first()).toBeVisible({ timeout: 90_000 });
  page.once('dialog', (d) => void d.accept());
  await item.getByRole('button', { name: /Delete/ }).click();
  await expect(item).toHaveCount(0);
  for (let i = consoleErrors.length - 1; i >= 0; i--) if (/status of (415|400|409)/.test(consoleErrors[i]!)) consoleErrors.splice(i, 1);
});

test('another learner cannot open or fetch a private recording', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const owner = await signedInContext(browser, baseURL!);
  const other = await signedInContext(browser, baseURL!);
  const meta = JSON.stringify({ title_en: 'Private hymn', rights_status: 'own-recording', lyrics: { am: 'ሚስጥር' } });
  const res = await owner.page.request.post('/api/v1/library/uploads', {
    headers: dev(owner.subject),
    multipart: { file: { name: 'melody.wav', mimeType: 'audio/wav', buffer: (await import('node:fs')).readFileSync(resolve(FIXTURE_DIR, 'melody.wav')) }, metadata: meta },
  });
  expect(res.status()).toBe(201);
  const item = (await res.json()) as { id: string; media_asset_id: string };
  // The other learner's UI shows no data; direct API calls are refused.
  await other.page.goto(`/imports/${item.id}`);
  await expect(other.page.getByText('Private hymn')).toHaveCount(0);
  await expect(other.page.getByRole('alert')).toBeVisible();
  expect((await other.page.request.get(`/api/v1/library/items/${item.id}`, { headers: dev(other.subject) })).status()).toBe(404);
  expect((await other.page.request.get(`/api/v1/media/${item.media_asset_id}/url`, { headers: dev(other.subject) })).status()).toBe(404);
  const token = (await (await owner.page.request.get(`/api/v1/media/${item.media_asset_id}/url`, { headers: dev(owner.subject) })).json()) as { url: string };
  expect((await other.page.request.get(token.url.replace(/token=[^&]+/, 'token=forged'))).status()).toBe(403);
  const list = (await (await other.page.request.get('/api/v1/library/items', { headers: dev(other.subject) })).json()) as unknown[];
  expect(list).toEqual([]);
  await owner.context.close();
  await other.context.close();
});

async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}
test('text scaling to large text keeps the primary screens usable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zema.preferences', JSON.stringify({ state: { language: 'en', largeText: true }, version: 1 })));
  await page.setViewportSize({ width: 390, height: 800 });
  for (const path of ['/', '/pathways', '/practice-plan', '/history', '/settings']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await noHorizontalScroll(page);
  }
});
