import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from './app/i18n';
import { PreferenceEffects } from './app/PreferenceEffects';
import { routes } from './app/router';
import { useProfile, usePreferences } from './app/store';
import type { LocalAttempt } from './app/store';
import { mergeSyncState } from './features/sync/merge';
import { enqueueSession, flushOutbox, outboxSize } from './features/sync/outbox';
import { api } from './lib/api';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <>
      <PreferenceEffects />
      <RouterProvider router={router} />
    </>,
  );
  return router;
}

const attempt = (over: Partial<LocalAttempt>): LocalAttempt => ({
  key: 'exercise:thirds',
  configHash: 'cfg1',
  overall: 80,
  status: 'scored',
  createdAt: new Date().toISOString(),
  findingKinds: [],
  academy: 'mezmur',
  durationSec: 120,
  dimensions: { pitchAccuracy: 0.8 },
  ...over,
});

beforeEach(async () => {
  localStorage.clear();
  usePreferences.getState().reset();
  usePreferences.getState().set({ language: 'en' });
  useProfile.getState().reset();
  await i18n.changeLanguage('en');
});

describe('learning pathways', () => {
  it('lists measurable competencies per academy with nothing locked, and lets the learner confirm and undo', async () => {
    renderAt('/pathways');
    expect(await screen.findByRole('heading', { level: 1, name: 'Learning pathways' })).toBeInTheDocument();
    expect(screen.getByText(/nothing is locked/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Kebero' }));
    const row = await screen.findByTestId('comp-keb.pulse');
    expect(within(row).getByText('Not started')).toBeInTheDocument();
    // An advanced competency is fully open even though its prerequisites are not met.
    const advanced = screen.getByTestId('comp-keb.displaced-accent');
    expect(within(advanced).getByText(/Usually done after/)).toBeInTheDocument();
    expect(within(advanced).getAllByRole('link').length).toBeGreaterThan(0);
    fireEvent.click(within(row).getByRole('button', { name: 'Mark as done myself' }));
    expect(within(screen.getByTestId('comp-keb.pulse')).getByText('Confirmed by you')).toBeInTheDocument();
    expect(screen.getByTestId('course-kebero-foundations')).toHaveTextContent('1 of 3 competencies');
    fireEvent.click(within(screen.getByTestId('comp-keb.pulse')).getByRole('button', { name: 'Undo' }));
    expect(within(screen.getByTestId('comp-keb.pulse')).getByText('Not started')).toBeInTheDocument();
  });
});

describe('practice plan', () => {
  it('builds a deterministic plan, supports skipping and never invents repertoire or difficulties', async () => {
    renderAt('/practice-plan');
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice plan' })).toBeInTheDocument();
    const steps = within(await screen.findByRole('list', { name: 'Practice plan steps' })).getAllByRole('listitem');
    expect(steps.length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByTestId('plan-item-repertoire')).toBeNull();
    expect(screen.queryByTestId('plan-item-difficult')).toBeNull();
    expect(screen.getByText(/No AI is used/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is due for repeating yet/)).toBeInTheDocument();
    fireEvent.click(within(steps[1]!).getByRole('button', { name: 'Skip' }));
    expect(within(screen.getByRole('list', { name: 'Practice plan steps' })).getAllByRole('listitem')).toHaveLength(steps.length - 1);
    fireEvent.click(screen.getByRole('button', { name: 'Reset my changes' }));
    expect(within(screen.getByRole('list', { name: 'Practice plan steps' })).getAllByRole('listitem')).toHaveLength(steps.length);
  });

  it('puts a measured difficulty into the plan as a spaced review', async () => {
    useProfile.getState().set({ attempts: [attempt({ overall: 40, createdAt: '2020-01-01T10:00:00.000Z' })] });
    renderAt('/practice-plan');
    fireEvent.change(await screen.findByLabelText('Session length'), { target: { value: '15' } });
    const item = await screen.findByTestId('plan-item-difficult');
    expect(within(item).getByText('Spaced review')).toBeInTheDocument();
    expect(item).toHaveTextContent(/score was 40/);
  });
});

describe('progress center', () => {
  it('shows an honest empty state and no fabricated numbers', async () => {
    renderAt('/history');
    expect(await screen.findByRole('heading', { name: 'No practice recorded yet' })).toBeInTheDocument();
    expect(screen.queryByTestId('series')).toBeNull();
    expect(screen.queryByText(/streak/i)).toBeNull();
  });

  it('keeps different scoring configurations in separate trend lines and compares only compatible attempts', async () => {
    const t0 = Date.now() - 5 * 86_400_000;
    const at = (d: number) => new Date(t0 + d * 86_400_000).toISOString();
    useProfile.getState().set({
      attempts: [
        attempt({ overall: 50, createdAt: at(0) }),
        attempt({ overall: 70, createdAt: at(1) }),
        attempt({ overall: 99, configHash: 'cfg2', createdAt: at(2) }),
      ],
    });
    renderAt('/history');
    expect(await screen.findAllByTestId('series')).toHaveLength(2);
    expect(screen.getByTestId('before-after')).toHaveTextContent(/First 50 .* latest 70/);
    expect(screen.getByTestId('before-after')).toHaveTextContent('+20');
    expect(screen.getByText(/never mixed/)).toBeInTheDocument();
    expect(screen.getByText(/There are no streaks to lose/)).toBeInTheDocument();
  });

  it('turns repeated measured findings into traceable coaching and offers no AI unless enabled', async () => {
    const findings = { findingKinds: ['start-low'], findings: [{ kind: 'start-low', phraseIndex: 1, magnitude: 60 }] };
    useProfile.getState().set({
      attempts: [0, 1, 2].map((i) => attempt({ key: 'song:abc', overall: 55 + i, createdAt: new Date(Date.now() - (3 - i) * 3_600_000).toISOString(), ...findings })),
    });
    renderAt('/history');
    const card = await screen.findByTestId('advice-voc-start-low');
    expect(card).toHaveTextContent(/started phrase 2 below the reference in 3 of your last 3 attempts/);
    expect(within(card).queryByRole('button', { name: /AI/ })).toBeNull();
  });
});

describe('achievements', () => {
  it('earns nothing without real practice', async () => {
    renderAt('/achievements');
    expect(await screen.findByText('0 of 9 earned')).toBeInTheDocument();
    expect(screen.getByTestId('ach-first-scored')).toHaveTextContent('Progress: 0 of 1');
    act(() => useProfile.getState().set({ attempts: [attempt({})] }));
    expect(await screen.findByText('1 of 9 earned')).toBeInTheDocument();
  });
});

describe('library and sharing screens', () => {
  it('shows an honest empty library that explains nothing unreviewed ships', async () => {
    renderAt('/library');
    expect(await screen.findByRole('heading', { name: 'The library is empty' })).toBeInTheDocument();
    expect(screen.getByText(/ZEMA ships no unreviewed recordings/)).toBeInTheDocument();
  });

  it('keeps instructor and content workspaces behind accounts and roles', async () => {
    renderAt('/instructor');
    expect(await screen.findByRole('heading', { name: 'Sign in to use the instructor workspace' })).toBeInTheDocument();
    renderAt('/content');
    expect(await screen.findByTestId('content-gate')).toBeInTheDocument();
  });

  it('AI settings default to Off and explain that everything works without AI', async () => {
    renderAt('/settings/ai');
    const off = await screen.findByRole('radio', { name: 'Off (default)' });
    expect(off).toBeChecked();
    expect(screen.getByTestId('ai-works-without')).toHaveTextContent('keeps working');
    expect(screen.getByText(/Never sent: your recordings, lyrics, titles/)).toBeInTheDocument();
  });
});

describe('translations of the Phase 4 screens', () => {
  const paths = ['/pathways', '/practice-plan', '/history', '/achievements', '/library', '/favorites', '/feedback', '/instructor', '/content', '/settings/ai', '/settings'];
  it.each(paths)('renders %s in Amharic without raw translation keys', async (path) => {
    usePreferences.getState().set({ language: 'am' });
    await i18n.changeLanguage('am');
    renderAt(path);
    const main = await screen.findByRole('main');
    await screen.findAllByRole('heading', { level: 1 });
    const text = main.textContent ?? '';
    expect(text).not.toMatch(/\b(learn|plan|progress|coachx|ach|library|favorites|lyrics|content|instructor|feedback|ai|pwa|share|song|curr)\.[A-Za-z][A-Za-z.-]+/);
  });
});

describe('offline buffering and sync merge', () => {
  it('buffers practice results while offline and sends them in order after reconnecting', async () => {
    localStorage.removeItem('zema.outbox');
    const sent: string[] = [];
    const spy = vi.spyOn(api, 'createPracticeSession').mockImplementation(async (body) => {
      sent.push(String(body.exercise_key));
      return {} as never;
    });
    const body = (k: string) => ({ exercise_key: k, started_at: new Date().toISOString(), mode: 'exercise' }) as never;
    enqueueSession(body('a'));
    enqueueSession(body('b'));
    expect(outboxSize()).toBe(2);
    expect(await flushOutbox()).toMatchObject({ sent: 2, remaining: 0 });
    expect(sent).toEqual(['a', 'b']);
    spy.mockRestore();
  });

  it('keeps items when the network fails and drops permanently-invalid ones', async () => {
    localStorage.removeItem('zema.outbox');
    const { ApiError } = await import('@zema/contracts');
    const calls: number[] = [];
    const spy = vi.spyOn(api, 'createPracticeSession').mockImplementation(async () => {
      calls.push(1);
      if (calls.length === 1) throw new ApiError(422, {});
      throw new TypeError('network');
    });
    enqueueSession({ exercise_key: 'bad' } as never);
    enqueueSession({ exercise_key: 'good' } as never);
    const r = await flushOutbox();
    expect(r).toMatchObject({ sent: 0, dropped: 1, remaining: 1 });
    expect(outboxSize()).toBe(1);
    spy.mockRestore();
  });

  it('merges concurrent changes by uniting lists and never deleting', () => {
    const merged = mergeSyncState(
      { favorites: ['item:1'], manualMarks: [{ key: 'comp:a', at: '1', by: 'self' }], learningGoals: [{ id: 'g1', kind: 'days-per-week', target: 3 }], manualDone: ['x'] },
      { favorites: ['item:2'], manualMarks: [{ key: 'comp:b', at: '2', by: 'instructor' }], learningGoals: [{ id: 'g2', kind: 'minutes-per-week', target: 60 }], manualDone: ['y'] },
    );
    expect(merged.favorites?.sort()).toEqual(['item:1', 'item:2']);
    expect(merged.manualMarks?.map((m) => m.key).sort()).toEqual(['comp:a', 'comp:b']);
    expect(merged.learningGoals?.map((g) => g.id).sort()).toEqual(['g1', 'g2']);
    expect(merged.manualDone?.sort()).toEqual(['x', 'y']);
  });
});
