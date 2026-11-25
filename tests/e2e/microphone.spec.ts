import { expect, freshStart, test } from './fixtures';

/**
 * Uses Chrome's fake capture device (a generated tone), so this exercises the
 * real getUserMedia → MediaStreamSource → AudioWorklet → metering pipeline.
 */
test.beforeEach(async ({ page }) => freshStart(page));

test('acquires the microphone, meters real audio, runs the quality check and releases the device', async ({
  page,
  consoleErrors,
}) => {
  await page.goto('/settings/audio');
  await expect(page.getByText('Your browser supports live microphone analysis.')).toBeVisible();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening')).toBeVisible();

  // The level meter announces a value above the -72 dBFS floor once audio flows through the worklet.
  const meter = page.getByRole('meter', { name: 'Input level' });
  await expect
    .poll(async () => Number(await meter.getAttribute('aria-valuenow')), { timeout: 10_000 })
    .toBeGreaterThan(-72);

  const audioState = await page.evaluate(async () => {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput').length;
  });
  expect(audioState).toBeGreaterThan(0);

  await page.screenshot({ path: 'docs/screenshots/desktop-audio-setup-live.png', fullPage: true });

  await page.getByRole('button', { name: 'Run quality check' }).click();
  await expect(page.getByText('Stay quiet…')).toBeVisible();
  await expect(page.getByText(/Result: (Good|Acceptable|Needs attention)/)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: 'docs/screenshots/desktop-audio-quality-result.png', fullPage: true });

  // The check result is persisted to the local profile and shown on the dashboard.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('zema.profile') ?? '{}').state?.micCheck);
  expect(stored.verdict).toMatch(/good|acceptable|poor/);
  expect(typeof stored.noiseFloorDbfs).toBe('number');

  await page.getByRole('button', { name: 'Stop microphone' }).click();
  await expect(page.getByRole('status').getByText('Microphone off')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start microphone' })).toBeEnabled();
  expect(consoleErrors).toEqual([]);
});

test('navigating away releases the microphone tracks', async ({ page }) => {
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    (window as unknown as { __zemaTracks: MediaStreamTrack[] }).__zemaTracks = tracks;
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await original(c);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  await page.goto('/settings/audio');
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening')).toBeVisible();
  const live = () =>
    page.evaluate(() =>
      (window as unknown as { __zemaTracks: MediaStreamTrack[] }).__zemaTracks.filter((t) => t.readyState === 'live').length,
    );
  expect(await live()).toBe(1);
  await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to ZEMA' })).toBeVisible();
  await expect.poll(live).toBe(0);
});
