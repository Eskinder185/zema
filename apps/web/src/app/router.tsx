import type { RouteObject } from 'react-router';
import { AppShell } from '../layout/AppShell';
import HomePage from '../pages/HomePage';
import NotFoundPage from '../pages/NotFoundPage';
import { APP_ROUTES } from './routes';

/** Route-level code splitting: the audio engine and secondary pages load on demand. */
const page = (load: () => Promise<{ default: React.ComponentType }>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
});

const pendingRoutes: RouteObject[] = APP_ROUTES.filter((r) => r.pendingId).map((r) => ({
  path: r.path,
  lazy: async () => {
    const { default: PendingPage } = await import('../pages/PendingPage');
    return { element: <PendingPage routeId={r.id} /> };
  },
}));

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    HydrateFallback: () => <p className="p-6 text-muted">…</p>,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'onboarding', ...page(() => import('../features/onboarding/OnboardingPage')) },
      { path: 'pathways', ...page(() => import('../pages/LearnPage')) },
      { path: 'practice-plan', ...page(() => import('../pages/PlannerPage')) },
      { path: 'academies/:academyId', ...page(() => import('../pages/AcademyPage')) },
      { path: 'academies/:academyId/exercise/:exerciseId', lazy: async () => ({ Component: (await import('../pages/InstrumentAcademyPage')).InstrumentExercisePage }) },
      { path: 'voice-discovery', ...page(() => import('../pages/VoiceDiscoveryPage')) },
      { path: 'warm-up', ...page(() => import('../pages/WarmupPage')) },
      { path: 'studio', ...page(() => import('../pages/StudioPage')) },
      { path: 'studio/exercise/:exerciseId', lazy: async () => ({ Component: (await import('../pages/StudioPage')).ExercisePage }) },
      { path: 'studio/song/:itemId', ...page(() => import('../pages/SongStudioPage')) },
      { path: 'tuner', ...page(() => import('../pages/TunerPage')) },
      { path: 'ensemble', ...page(() => import('../pages/EnsemblePage')) },
      { path: 'rhythm', ...page(() => import('../pages/RhythmStudioPage')) },
      { path: 'library', ...page(() => import('../pages/LibraryPage')) },
      { path: 'favorites', ...page(() => import('../pages/FavoritesPage')) },
      { path: 'history', ...page(() => import('../pages/ProgressPage')) },
      { path: 'achievements', ...page(() => import('../pages/AchievementsPage')) },
      { path: 'feedback', ...page(() => import('../pages/FeedbackPage')) },
      { path: 'instructor', ...page(() => import('../pages/InstructorPage')) },
      { path: 'instructor/share/:shareId', lazy: async () => ({ Component: (await import('../pages/InstructorPage')).ShareDetailPage }) },
      { path: 'operations', ...page(() => import('../pages/OperationsPage')) },
      { path: 'content', ...page(() => import('../pages/ContentPage')) },
      { path: 'settings/ai', ...page(() => import('../pages/AiSettingsPage')) },
      { path: 'imports', ...page(() => import('../pages/ImportsPage')) },
      { path: 'imports/:itemId', ...page(() => import('../pages/ImportDetailPage')) },
      { path: 'imports/:itemId/lyrics', ...page(() => import('../pages/LyricsEditorPage')) },
      { path: 'imports/:itemId/editor', ...page(() => import('../pages/MelodyEditorPage')) },
      { path: 'account', ...page(() => import('../pages/AccountPage')) },
      { path: 'settings', ...page(() => import('../pages/SettingsPage')) },
      { path: 'settings/audio', ...page(() => import('../pages/AudioSetupPage')) },
      { path: 'help', ...page(() => import('../pages/HelpPage')) },
      ...pendingRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
