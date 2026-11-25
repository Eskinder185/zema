import { APP_ROUTES } from '../../apps/web/src/app/routes';
import { expect, freshStart, test } from './fixtures';

test.beforeEach(async ({ page }) => freshStart(page));

test('API health endpoint responds', async ({ request }) => {
  const res = await request.get('http://127.0.0.1:8000/api/health');
  expect(res.ok()).toBe(true);
  expect((await res.json()).status).toBe('ok');
});

test('every route renders with a heading and honest status', async ({ page, consoleErrors }) => {
  for (const route of APP_ROUTES) {
    await page.goto(route.path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    if (route.status === 'planned') {
      await expect(page.getByRole('main').getByText(`Planned for Phase ${route.phase}`).first()).toBeVisible();
    }
  }
  expect(consoleErrors).toEqual([]);
});

test('desktop shell: sidebar navigation and keyboard skip link', async ({ page }) => {
  await page.goto('/');
  const sidebar = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(sidebar).toBeVisible();
  await sidebar.getByRole('link', { name: 'Krar' }).click();
  await expect(page).toHaveURL(/\/academies\/krar$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Krar Academy');
  // After client-side navigation focus moves to <main> for screen readers.
  await expect(page.locator('main')).toBeFocused();
  await page.screenshot({ path: 'docs/screenshots/desktop-academy-krar.png' });
  // On a fresh load the first Tab reaches the skip link, which jumps to the content.
  await page.goto('/academies/krar');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Krar Academy'); // lazy route loaded
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('home dashboard (light and dark)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to ZEMA' })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/desktop-home-light.png' });
  await page.getByRole('button', { name: /Theme: Light/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: 'docs/screenshots/desktop-home-dark.png' });
});

test('English ↔ Amharic switching', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: /አማ/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'am');
  await expect(page.getByRole('heading', { level: 1, name: 'እንኳን ወደ ዜማ በደህና መጡ' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'ዋና ማውጫ' }).getByRole('link', { name: 'ክራር' })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/desktop-home-amharic.png' });
  await page.getByRole('group', { name: 'ቋንቋ' }).getByRole('button', { name: /EN/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to ZEMA' })).toBeVisible();
});

test('planned pages contain no interactive controls pretending to work', async ({ page }) => {
  await page.goto('/studio');
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  await page.screenshot({ path: 'docs/screenshots/desktop-pending-studio.png' });
});
