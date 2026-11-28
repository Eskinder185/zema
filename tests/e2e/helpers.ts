import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';

export const FIXTURE_DIR = resolve(import.meta.dirname, '../../test-results/fixtures');
export const fakeFileLaunch = (file: string) => ({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${resolve(FIXTURE_DIR, file)}`,
    '--autoplay-policy=no-user-gesture-required',
  ],
});

/** Signs in with an isolated, random development identity (development builds only). */
export async function devSignIn(page: Page) {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Use local developer identity' }).click();
  await page.getByRole('heading', { name: /Signed in as/ }).waitFor();
}

/** The random development subject stored by "Use local developer identity". */
export async function devSubject(page: Page): Promise<string> {
  const raw = await page.evaluate(() => localStorage.getItem('zema.profile'));
  return (JSON.parse(raw ?? '{}') as { state?: { devIdentity?: { subject?: string } } }).state?.devIdentity?.subject ?? '';
}

/** Grants a role through the real administration CLI (the same path an operator would use). */
export function grantRole(subject: string, role: string) {
  const r = spawnSync('uv', ['run', '--package', 'zema-api', 'python', '-m', 'zema_api.cli', 'grant-role', '--subject', subject, '--role', role], {
    cwd: resolve(import.meta.dirname, '../..'),
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) throw new Error(`grant-role failed: ${r.stderr || r.stdout}`);
}

/** A separate signed-in browser session (own storage) with the given roles. */
export async function signedInContext(browser: Browser, baseURL: string, roles: string[] = []): Promise<{ context: BrowserContext; page: Page; subject: string }> {
  const context = await browser.newContext({ baseURL, permissions: ['microphone'] });
  const page = await context.newPage();
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('zema.e2e.init')) {
      localStorage.clear();
      localStorage.setItem('zema.preferences', JSON.stringify({ state: { language: 'en', theme: 'light' }, version: 1 }));
      sessionStorage.setItem('zema.e2e.init', '1');
    }
  });
  await devSignIn(page);
  const subject = await devSubject(page);
  for (const r of roles) grantRole(subject, r);
  return { context, page, subject };
}
