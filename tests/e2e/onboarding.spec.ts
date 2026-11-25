import { expect, freshStart, test } from './fixtures';

test.beforeEach(async ({ page }) => freshStart(page));

test('completes onboarding including a live microphone step', async ({ page, consoleErrors }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Set up your learning profile' }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  await page.getByText('አማርኛ', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'am');
  await page.getByText('English', { exact: true }).click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByText('None — I am completely new').click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByText('Sing mezmur well').click();
  await page.getByText('Improve my pitch').click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByText('Mezmur Academy').click();
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('switch', { name: 'Reduce motion' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await page.getByRole('button', { name: /Continue/ }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Microphone' })).toBeVisible();
  await page.getByRole('button', { name: 'Start microphone' }).click();
  await expect(page.getByRole('status').getByText('Listening')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/desktop-onboarding-microphone.png' });
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('button', { name: 'Go to dashboard' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible();
  await expect(page.getByText('Mezmur Academy').first()).toBeVisible();
  await expect(page.getByText('None — I am completely new')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
