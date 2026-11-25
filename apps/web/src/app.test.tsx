import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from './app/i18n';
import { APP_ROUTES } from './app/routes';
import { useProfile, usePreferences } from './app/store';
import { PreferenceEffects } from './app/PreferenceEffects';
import { routes } from './app/router';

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

beforeEach(async () => {
  usePreferences.getState().reset();
  usePreferences.getState().set({ language: 'en' });
  useProfile.getState().reset();
  await i18n.changeLanguage('en');
});

describe('navigation', () => {
  it.each(APP_ROUTES.map((r) => [r.path, r.id] as const))('renders %s with a level-1 heading', async (path) => {
    renderAt(path);
    expect((await screen.findAllByRole('heading', { level: 1 })).length).toBeGreaterThan(0);
  });

  it('marks every planned route with its phase and renders no fake controls', async () => {
    for (const r of APP_ROUTES.filter((x) => x.status === 'planned')) {
      const { unmount } = render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [r.path] })} />);
      const main = await screen.findByRole('main');
      expect((await within(main).findAllByText(`Planned for Phase ${r.phase}`)).length).toBeGreaterThan(0);
      // Pending pages contain links to available areas but no buttons.
      expect(within(main).queryAllByRole('button')).toHaveLength(0);
      unmount();
    }
  });

  it('renders a not-found page for unknown routes', () => {
    renderAt('/does-not-exist');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('language switching', () => {
  it('switches the interface to Amharic and updates <html lang>', async () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome to ZEMA' })).toBeInTheDocument();
    const group = screen.getAllByRole('group', { name: 'Language' })[0]!;
    await act(async () => {
      fireEvent.click(within(group).getByRole('button', { name: /አማ/ }));
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'እንኳን ወደ ዜማ በደህና መጡ' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('am');
  });
});

describe('onboarding', () => {
  it('walks through the steps and records answers', async () => {
    renderAt('/onboarding');
    fireEvent.click(await screen.findByRole('button', { name: /Start/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Which language do you prefer?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(screen.getByLabelText('I sing in a church choir'));
    expect(useProfile.getState().experience).toBe('choir');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(screen.getByLabelText('Learn a traditional instrument'));
    expect(useProfile.getState().goals).toEqual(['learn-instrument']);
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(screen.getByLabelText(/Krar Academy/));
    expect(useProfile.getState().preferredAcademy).toBe('krar');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(screen.getByRole('switch', { name: 'High contrast' }));
    expect(usePreferences.getState().highContrast).toBe(true);
    expect(document.documentElement.getAttribute('data-contrast')).toBe('high');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Microphone' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to dashboard' }));
    expect(useProfile.getState().onboardingCompleted).toBe(true);
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
  });
});

describe('API offline handling', () => {
  it('shows the offline status instead of failing', async () => {
    renderAt('/');
    expect((await screen.findAllByText('Offline — working locally')).length).toBeGreaterThan(0);
  });
});
