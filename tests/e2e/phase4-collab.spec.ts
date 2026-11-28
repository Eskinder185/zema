import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { FIXTURE_DIR, signedInContext } from './helpers';

const dev = (subject: string) => ({ 'X-Zema-Dev-User': subject, 'X-Zema-Dev-Name': 'E2E' });

async function contentId(page: Page, subject: string, title: string): Promise<string> {
  const res = await page.request.get('/api/v1/content?mine=false', { headers: dev(subject) });
  const list = (await res.json()) as Array<{ id: string; title: { en?: string } | null }>;
  const hit = list.find((i) => i.title?.en === title);
  if (!hit) throw new Error(`item "${title}" not visible to this account`);
  return hit.id;
}

test('content workflow: draft → technical → content/rights review → approval → publication, enforced per role', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const title = `E2E Hymn ${Date.now()}`;
  const learner = await signedInContext(browser, baseURL!);
  const author = await signedInContext(browser, baseURL!, ['instructor']);
  const reviewer = await signedInContext(browser, baseURL!, ['reviewer']);
  const editor = await signedInContext(browser, baseURL!, ['content-editor']);

  // A plain learner has no content workspace.
  await learner.page.goto('/content');
  await expect(learner.page.getByTestId('content-gate')).toContainText('You do not have a content role');
  await learner.page.goto('/instructor');
  await expect(learner.page.getByTestId('not-instructor')).toBeVisible();

  // The instructor creates a private draft. Invalid bodies are refused before anything is sent.
  await author.page.goto('/content');
  await author.page.getByLabel('Type').selectOption('rhythm-pattern');
  await author.page.getByLabel('Identifier (letters, digits, hyphens)').fill(`bad-${Date.now()}`);
  await author.page.getByLabel('Title (English)').fill('Bad');
  await author.page.getByLabel('Content (JSON)').fill('{"id":"x","instrument":"kebero","steps":"Q Q","bpm":80,"grid":1,"beatsPerBar":4,"level":1}');
  await author.page.getByLabel('Rights holder').fill('Me');
  await author.page.getByLabel('Rights statement').fill('Mine');
  await author.page.getByRole('button', { name: 'Create draft' }).click();
  await expect(author.page.getByTestId('content-problem')).toBeVisible();

  await author.page.getByLabel('Type').selectOption('mezmur');
  await author.page.getByLabel('Identifier (letters, digits, hyphens)').fill(`e2e-hymn-${Date.now()}`);
  await author.page.getByLabel('Title (English)').fill(title);
  await author.page.getByLabel('Content (JSON)').fill(JSON.stringify({ performer: 'Test Choir', difficulty: 2, themes: ['praise'], lyrics: 'ሰላም ለኪ ማርያም', reviewed_context: '' }));
  await author.page.getByLabel('Rights holder').fill('Test Choir');
  await author.page.getByLabel('Rights statement').fill('Recorded and released by the choir for this use.');
  await author.page.getByRole('button', { name: 'Create draft' }).click();
  await expect(author.page.getByTestId('content-message')).toHaveText('Draft created.');
  const detail = author.page.getByTestId('content-detail');
  await expect(detail).toContainText('Draft');
  await expect(detail.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await detail.getByRole('button', { name: 'Submit for technical review' }).click();
  await expect(detail).toContainText('Needs technical review');

  // Nothing is public yet — uploading and submitting never publishes.
  await learner.page.goto('/library');
  await expect(learner.page.getByTestId('library-entry')).toHaveCount(0);

  // The reviewer cannot skip steps: each approval is recorded against this version.
  await reviewer.page.goto('/content');
  await reviewer.page.getByRole('button', { name: new RegExp(title) }).click();
  const rd = reviewer.page.getByTestId('content-detail');
  await expect(rd.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await expect(rd.getByRole('button', { name: 'Pass to content review' })).toBeVisible();
  await rd.getByRole('button', { name: 'Record review' }).click(); // technical / approve (defaults)
  await expect(rd.getByTestId('content-reviews')).toContainText('Technical: Approve');
  await rd.getByRole('button', { name: 'Pass to content review' }).click();
  await expect(rd).toContainText('Needs content review');
  await expect(rd.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
  for (const kind of ['Cultural and content accuracy', 'Source rights']) {
    await rd.locator('select').first().selectOption({ label: kind });
    await rd.getByRole('button', { name: 'Record review' }).click();
    await expect(rd.getByTestId('content-reviews')).toContainText(`${kind}: Approve`);
  }
  await rd.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(rd).toContainText('Approved');
  await expect(rd.getByRole('button', { name: 'Publish' })).toHaveCount(0); // reviewers review; editors publish

  // Approval alone still does not make it public.
  await learner.page.goto('/library');
  await expect(learner.page.getByTestId('library-entry')).toHaveCount(0);
  // Direct API attempts by the wrong roles are refused.
  const id = await contentId(reviewer.page, reviewer.subject, title);
  for (const who of [author, reviewer]) {
    const r = await who.page.request.post(`/api/v1/content/${id}/transition`, { headers: dev(who.subject), data: { to: 'published' } });
    expect(r.status(), 'only a content editor may publish').toBe(403);
  }

  // The content editor publishes.
  await editor.page.goto('/content');
  await editor.page.getByRole('button', { name: new RegExp(title) }).click();
  await editor.page.getByTestId('content-detail').getByRole('button', { name: 'Publish' }).click();
  await expect(editor.page.getByTestId('content-detail')).toContainText('Published');

  // Learners now find it, including by a lyrics search with a spelling variant.
  await learner.page.goto('/library');
  const entry = learner.page.getByTestId('library-entry').filter({ hasText: title });
  await expect(entry).toBeVisible();
  await expect(entry).toContainText('Approved');
  await expect(entry).toContainText('No religious or liturgical context has been reviewed');
  await learner.page.getByLabel('Search', { exact: true }).fill('ሠላም ማርያም');
  await expect(learner.page.getByTestId('library-count')).toHaveText('1 results');
  await learner.page.getByLabel('Search', { exact: true }).fill('choir');
  await expect(entry).toBeVisible();
  await learner.page.screenshot({ path: 'docs/screenshots/phase4-library.png', fullPage: true });
  const refused = await learner.page.request.post(`/api/v1/content/${id}/transition`, { headers: dev(learner.subject), data: { to: 'archived' } });
  expect(refused.status()).toBe(403);

  // Archiving removes it from the public library.
  await editor.page.getByTestId('content-detail').getByRole('button', { name: 'Archive' }).click();
  await expect(editor.page.getByTestId('content-detail')).toContainText('Archived');
  await learner.page.reload();
  await expect(learner.page.getByTestId('library-entry').filter({ hasText: title })).toHaveCount(0);
  for (const c of [learner, author, reviewer, editor]) await c.context.close();
});

test('lyrics, private sharing with instructor feedback, revocation and recording deletion', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const learner = await signedInContext(browser, baseURL!);
  const teacher = await signedInContext(browser, baseURL!, ['instructor']);
  const other = await signedInContext(browser, baseURL!, ['instructor']);
  const lp = learner.page;

  // Import a recording and wait for the real worker to analyse it.
  await lp.goto('/imports');
  await lp.getByTestId('file-input').setInputFiles(resolve(FIXTURE_DIR, 'melody.wav'));
  const queue = lp.locator('section[aria-labelledby="queue"]');
  await queue.getByLabel('Amharic title').fill('የፈተና ዜማ');
  await queue.getByLabel('Rights and permission').selectOption('own-recording');
  await queue.getByRole('button', { name: 'Upload', exact: true }).click();
  const item = lp.getByTestId('library-item').filter({ hasText: 'የፈተና ዜማ' });
  await expect(item.getByText('Ready')).toBeVisible({ timeout: 90_000 });
  await item.getByRole('link', { name: /የፈተና ዜማ/ }).click();
  await expect(lp.getByTestId('song-range')).not.toHaveText('');
  await expect(lp.getByTestId('song-attempts')).toHaveCount(0);

  // Synchronised lyrics: add text, align by hand, undo/redo, export and save to the account.
  await lp.getByRole('link', { name: 'Edit synchronised lyrics' }).click();
  await lp.getByLabel('Lyrics (one line per row)').fill('ቅዱስ\nቅዱስ ቅዱስ\nእግዚአብሔር');
  await lp.getByRole('button', { name: 'Create lyrics document' }).click();
  const lines = lp.getByTestId('lyrics-lines').getByRole('listitem');
  await expect(lines).toHaveCount(3);
  await lp.getByLabel('Start (s) 1').fill('0.5');
  await lp.getByLabel('Start (s) 2').fill('1.5');
  await lp.getByLabel('Start (s) 3').fill('2.5');
  await lp.getByLabel('Start (s) 2').fill('1.0');
  await lp.getByRole('button', { name: 'Undo' }).click();
  await expect(lp.getByLabel('Start (s) 2')).toHaveValue('1.5');
  await lp.getByRole('button', { name: 'Redo' }).click();
  await expect(lp.getByLabel('Start (s) 2')).toHaveValue('1');
  // Editing text keeps the original and records history; religious text is never silently replaced.
  const first = lp.getByLabel('Original 1');
  await first.fill('ቅዱስ ቅዱስ');
  await expect(lp.getByText('Original text: ቅዱስ').first()).toBeVisible();
  await expect(lp.getByTestId('lyrics-history')).toContainText('Text edited');
  await lp.getByLabel('English').first().fill('Holy');
  const dl = lp.waitForEvent('download');
  await lp.getByRole('button', { name: 'LRC', exact: true }).click();
  const lrc = await readFile((await (await dl).path())!, 'utf8');
  expect(lrc).toContain('[00:00.50]ቅዱስ ቅዱስ');
  await lp.getByRole('button', { name: 'Save' }).first().click();
  await expect(lp.getByText('Saved on this device and to your account.')).toBeVisible();
  await lp.reload();
  await expect(lp.getByLabel('Original 1')).toHaveValue('ቅዱስ ቅዱስ');
  // The only automatic help is a clearly labelled suggestion that must be accepted.
  await expect(lp.getByText(/Speech recognition for Amharic and Ge/)).toBeVisible();
  await lp.getByRole('link', { name: 'Back to the recording' }).click();

  // Private sharing with ONE instructor.
  await teacher.page.goto('/account');
  const code = (await teacher.page.getByTestId('account-code').textContent())!.trim();
  await expect(teacher.page.getByTestId('account-roles')).toContainText('Instructor');
  await lp.getByLabel("Instructor's share code or e-mail").fill(code);
  await lp.getByLabel('Message (optional)').fill('Please check my breathing between phrases');
  await lp.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(lp.getByTestId('active-share')).toBeVisible();
  await lp.screenshot({ path: 'docs/screenshots/phase4-share.png', fullPage: true });

  await teacher.page.goto('/instructor');
  const inbox = teacher.page.getByTestId('shares-received');
  await expect(inbox).toContainText('recording');
  await expect(inbox).toContainText('Please check my breathing');
  await inbox.getByRole('link', { name: 'Open' }).click();
  await expect(teacher.page.getByRole('heading', { name: 'Shared recording' })).toBeVisible();
  const shareUrl = teacher.page.url();
  await teacher.page.getByRole('textbox', { name: 'Comment' }).fill('Lovely steady start; slow the second phrase.');
  await teacher.page.getByLabel('At time (seconds, optional)').fill('1.2');
  await teacher.page.getByRole('button', { name: 'Add comment' }).click();
  await expect(teacher.page.getByTestId('annotations')).toContainText('slow the second phrase');

  // An unrelated instructor sees nothing.
  await other.page.goto('/instructor');
  await expect(other.page.getByText('Nothing has been shared with you yet.')).toBeVisible();
  await other.page.goto(new URL(shareUrl).pathname);
  await expect(other.page.getByTestId('share-gone')).toBeVisible();

  // The learner sees the timestamped feedback.
  await lp.goto('/feedback');
  await expect(lp.getByTestId('my-shares')).toContainText('1.2s · Lovely steady start');

  // Assignment from the instructor.
  await teacher.page.goto('/instructor');
  await teacher.page.getByLabel('Learner').selectOption({ index: 1 });
  await teacher.page.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(teacher.page.getByText('Lesson assigned.')).toBeVisible();
  await lp.reload();
  await expect(lp.getByTestId('assignments')).toBeVisible();

  // Revocation is immediate.
  await lp.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(lp.getByTestId('my-shares')).toContainText('Stopped');
  await teacher.page.goto(new URL(shareUrl).pathname);
  await expect(teacher.page.getByTestId('share-gone')).toBeVisible();
  await teacher.page.goto('/instructor');
  await expect(teacher.page.getByText('Nothing has been shared with you yet.')).toBeVisible();

  // Deleting the recording removes it.
  await lp.goto('/imports');
  lp.once('dialog', (d) => void d.accept());
  await item.getByRole('button', { name: /Delete/ }).click();
  await expect(item).toHaveCount(0);
  await lp.goto('/library');
  await expect(lp.getByTestId('library-entry').filter({ hasText: 'የፈተና ዜማ' })).toHaveCount(0);
  for (const c of [learner, teacher, other]) await c.context.close();
});
