import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests. Locally they use the installed Google Chrome (no browser
 * download); CI installs Playwright's Chromium. Chrome's fake media device
 * supplies a real synthetic audio stream to getUserMedia, so the microphone
 * pipeline (capture → AudioWorklet → metering) runs for real — no mocks.
 */
const isCI = !!process.env.CI;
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
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    permissions: ['microphone'],
    launchOptions: { args: fakeMedia },
    ...(isCI ? {} : { channel: 'chrome' }),
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...(isCI ? {} : { channel: 'chrome' }) },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'], ...(isCI ? {} : { channel: 'chrome' }) }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    {
      command: 'uv run --package zema-api uvicorn zema_api.main:app --port 8000 --app-dir services/api/src',
      url: 'http://127.0.0.1:8000/api/health',
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @zema/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  ],
});
