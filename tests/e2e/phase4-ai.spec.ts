import { expect, freshStart, test } from './fixtures';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

test.beforeEach(async ({ page }) => {
  await freshStart(page);
  // Test fixture: a fixed practice record with a repeated measured finding, so there is advice to put into words.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('zema.e2e.seeded')) return;
    sessionStorage.setItem('zema.e2e.seeded', '1');
    const now = Date.now();
    const attempts = [0, 1, 2].map((i) => ({ key: 'song:abc', configHash: 'cfgA', overall: 52 + i, status: 'scored', createdAt: new Date(now - (4 - i) * 3_600_000).toISOString(), findingKinds: ['start-low'], findings: [{ kind: 'start-low', phraseIndex: 1, magnitude: 60 }], academy: 'mezmur' }));
    localStorage.setItem('zema.profile', JSON.stringify({ state: { attempts }, version: 1 }));
  });
});

test('AI is optional: off by default, local setup workflow with consent, sanitised output, and graceful failure', async ({ page }) => {
  let mode: 'ok' | 'down' = 'ok';
  const seenBodies: string[] = [];
  await page.route('http://localhost:11434/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (mode === 'down') return route.abort('connectionrefused');
    if (req.url().endsWith('/models')) return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ data: [{ id: 'llama3' }, { id: 'qwen' }] }) });
    seenBodies.push(req.postData() ?? '');
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify({ choices: [{ message: { content: 'Try <b>humming</b> the first note. More at https://evil.example/x' } }] }),
    });
  });

  // Default: everything works without AI, and no AI button appears.
  await page.goto('/history');
  const card = page.getByTestId('advice-voc-start-low');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /AI/ })).toHaveCount(0);

  await page.goto('/settings/ai');
  await expect(page.getByRole('radio', { name: 'Off (default)' })).toBeChecked();
  await expect(page.getByTestId('ai-works-without')).toContainText('keeps working');
  await expect(page.getByText(/Never sent: your recordings, lyrics, titles/)).toBeVisible();

  // Setup workflow: provider → endpoint → discover models → select → test → save.
  await page.getByRole('radio', { name: 'A model on this computer' }).check();
  await page.getByLabel('Endpoint address').fill('https://example.com/v1');
  await expect(page.getByText('Private and local addresses are not allowed here.')).toHaveCount(0); // https public is fine for the local-mode validator
  await page.getByLabel('Endpoint address').fill('ftp://localhost/v1');
  await expect(page.getByRole('alert').filter({ hasText: 'Use an http or https address.' })).toBeVisible();
  await page.getByLabel('Endpoint address').fill('http://localhost:11434/v1');
  await page.getByRole('button', { name: 'Find available models' }).click();
  await expect(page.getByTestId('ai-step-status')).toContainText('2 models found.');
  await page.getByLabel(/Model$/).selectOption('llama3');
  await page.getByRole('button', { name: 'Test the connection' }).click();
  await expect(page.getByTestId('ai-step-status')).toContainText('The connection works.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('ai-step-status')).toContainText('Saved.');

  // Without consent nothing is sent: the button does not exist.
  await page.goto('/history');
  await expect(page.getByTestId('advice-voc-start-low').getByRole('button', { name: /AI/ })).toHaveCount(0);
  await page.goto('/settings/ai');
  await page.getByLabel('Share measured findings').check();

  await page.goto('/history');
  const ai = page.getByTestId('advice-voc-start-low').getByRole('button', { name: 'Explain in plain words (AI)' });
  await ai.click();
  const text = page.getByTestId('ai-text');
  await expect(text).toContainText('humming the first note');
  await expect(text).not.toContainText('<b>');
  await expect(text).not.toContainText('evil.example');
  await expect(text).toContainText('AI-generated wording. Your measured results are unchanged.');
  // What was sent is measured findings only: no titles, ids or recording details.
  const sent = seenBodies.join('\n');
  expect(sent).toContain('voc-start-low');
  expect(sent).not.toContain('song:abc');
  expect(sent).not.toMatch(/abc|\.wav|\.mp3/);

  // When the model is unreachable, the deterministic advice is unchanged and the rest of the app works.
  mode = 'down';
  await page.reload();
  await page.getByTestId('advice-voc-start-low').getByRole('button', { name: 'Explain in plain words (AI)' }).click();
  await expect(page.getByText('The AI helper is unavailable right now.')).toBeVisible();
  await expect(page.getByTestId('advice-voc-start-low')).toContainText('started phrase 2 below the reference');
  await page.goto('/practice-plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Practice plan' })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/phase4-ai-settings.png', fullPage: true });
});
