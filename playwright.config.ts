import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests. Locally they use the installed Google Chrome (no browser
 * download); CI installs Playwright's Chromium. Chrome's fake media device
 * supplies a real synthetic audio stream to getUserMedia, so the microphone
 * pipeline (capture → AudioWorklet → metering) runs for real — no mocks.
 */
const isCI = !!process.env.CI;
/** Dedicated port so a different app on 5173 is never mistaken for ZEMA. */
const WEB_PORT = process.env.ZEMA_E2E_WEB_PORT ?? '5273';
const WEB_URL = `http://localhost:${WEB_PORT}`;
/** Production build served by `vite preview` for the PWA / service-worker tests (the worker is not registered in dev). */
const PREVIEW_PORT = process.env.ZEMA_E2E_PREVIEW_PORT ?? '4273';
const PREVIEW_URL = `http://localhost:${PREVIEW_PORT}`;
const fakeMedia = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
];

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    permissions: ['microphone'],
    launchOptions: { args: fakeMedia },
    ...(isCI ? {} : { channel: 'chrome' }),
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /mobile\.spec\.ts|instruments-mobile\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...(isCI ? {} : { channel: 'chrome' }) },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'], ...(isCI ? {} : { channel: 'chrome' }) }, testMatch: /mobile\.spec\.ts|instruments-mobile\.spec\.ts/ },
  ],
  webServer: [
    {
      command: 'uv run --package zema-api uvicorn zema_api.main:app --port 8000 --app-dir services/api/src',
      url: 'http://127.0.0.1:8000/api/health',
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: `pnpm --filter @zema/web build && pnpm --filter @zema/web exec vite preview --port ${PREVIEW_PORT} --strictPort`,
      url: PREVIEW_URL,
      reuseExistingServer: !isCI,
      timeout: 300_000,
    },
    {
      command: 'pnpm --filter @zema/web dev',
      env: { ZEMA_WEB_PORT: WEB_PORT },
      url: WEB_URL,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  ],
});
