import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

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
