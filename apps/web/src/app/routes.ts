import {
  Activity,
  Award,
  Bot,
  MessageSquareText,
  CalendarCheck,
  BookOpen,
  Drum,
  FolderUp,
  Gauge,
  Heart,
  HelpCircle,
  History,
  Home,
  LayoutDashboard,
  ListMusic,
  Mic,
  Mic2,
  Music2,
  Route,
  Settings,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
  Waves,
  Layers,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type NavGroup = 'learn' | 'academies' | 'practice' | 'library' | 'progress' | 'teach' | 'account';
export type RouteStatus = 'available' | 'partial' | 'planned';

export type PendingId =
  | 'warmUp'
  | 'studio'
  | 'library'
  | 'imports'
  | 'rhythm'
  | 'tuner'
  | 'history'
  | 'achievements'
  | 'favorites'
  | 'instructor'
  | 'content';

export interface AppRoute {
  /** i18n key under `nav.` */
  id: string;
  path: string;
  group: NavGroup;
  icon: LucideIcon;
  status: RouteStatus;
  /** Phase in which the remaining functionality is planned. */
  phase?: number;
  /** Feature-registry requirement IDs (docs/feature-registry.json). */
  requirementIds: string[];
  pendingId?: PendingId;
}

/**
 * Single source of truth for navigation. Status values must match the feature
 * registry; `scripts/check-registry.mjs` cross-checks the requirement IDs.
 */
export const APP_ROUTES: AppRoute[] = [
  { id: 'home', path: '/', group: 'learn', icon: Home, status: 'available', requirementIds: ['UX-NAV-001'] },
  { id: 'pathways', path: '/pathways', group: 'learn', icon: Route, status: 'available', requirementIds: ['LRN-PATH-001', 'LRN-CURR-001', 'LRN-PROFILE-001'] },
  { id: 'mezmur', path: '/academies/mezmur', group: 'academies', icon: Music2, status: 'partial', phase: 3, requirementIds: ['ACAD-001'] },
  { id: 'kebero', path: '/academies/kebero', group: 'academies', icon: Drum, status: 'partial', phase: 4, requirementIds: ['ACAD-001', 'INST-001'] },
  { id: 'tsenatsil', path: '/academies/tsenatsil', group: 'academies', icon: Sparkles, status: 'partial', phase: 4, requirementIds: ['ACAD-001', 'INST-001'] },
  { id: 'begena', path: '/academies/begena', group: 'academies', icon: Waves, status: 'partial', phase: 4, requirementIds: ['ACAD-001', 'INST-001'] },
  { id: 'krar', path: '/academies/krar', group: 'academies', icon: ListMusic, status: 'partial', phase: 4, requirementIds: ['ACAD-001', 'INST-001'] },
  { id: 'voiceDiscovery', path: '/voice-discovery', group: 'practice', icon: Mic2, status: 'available', requirementIds: ['VOICE-001', 'VOICE-002'] },
  { id: 'warmUp', path: '/warm-up', group: 'practice', icon: Activity, status: 'available', requirementIds: ['WARM-001'] },
  { id: 'planner', path: '/practice-plan', group: 'practice', icon: CalendarCheck, status: 'available', requirementIds: ['PLAN-001', 'PLAN-002'] },
  { id: 'studio', path: '/studio', group: 'practice', icon: LayoutDashboard, status: 'available', requirementIds: ['STUDIO-001', 'EX-001', 'SCORE-001'] },
  { id: 'rhythm', path: '/rhythm', group: 'practice', icon: Drum, status: 'partial', phase: 4, requirementIds: ['RHY-001'] },
  { id: 'ensemble', path: '/ensemble', group: 'practice', icon: Layers, status: 'partial', phase: 4, requirementIds: ['ENS-001'] },
  { id: 'tuner', path: '/tuner', group: 'practice', icon: Gauge, status: 'partial', phase: 3, requirementIds: ['TUNER-001'] },
  { id: 'library', path: '/library', group: 'library', icon: BookOpen, status: 'available', requirementIds: ['LIB-001', 'LIB-002'] },
  { id: 'imports', path: '/imports', group: 'library', icon: FolderUp, status: 'available', requirementIds: ['IMP-001', 'PIPE-001', 'EDIT-001'] },
  { id: 'favorites', path: '/favorites', group: 'library', icon: Heart, status: 'available', requirementIds: ['FAV-001'] },
  { id: 'history', path: '/history', group: 'progress', icon: History, status: 'available', requirementIds: ['HIST-001', 'PROG-001', 'COACH-001'] },
  { id: 'feedback', path: '/feedback', group: 'progress', icon: MessageSquareText, status: 'available', requirementIds: ['SHARE-001'] },
  { id: 'achievements', path: '/achievements', group: 'progress', icon: Award, status: 'available', requirementIds: ['ACH-001'] },
  { id: 'instructor', path: '/instructor', group: 'teach', icon: Users, status: 'available', requirementIds: ['INS-001', 'SHARE-001'] },
  { id: 'operations', path: '/operations', group: 'teach', icon: Activity, status: 'available', requirementIds: ['OPS-001'] },
  { id: 'content', path: '/content', group: 'teach', icon: SlidersHorizontal, status: 'available', requirementIds: ['CMS-001', 'CMS-002', 'RBAC-001'] },
  { id: 'account', path: '/account', group: 'account', icon: User, status: 'partial', phase: 5, requirementIds: ['AUTH-001', 'AUTH-002'] },
  { id: 'settings', path: '/settings', group: 'account', icon: Settings, status: 'available', requirementIds: ['UX-A11Y-001', 'UX-THEME-001'] },
  { id: 'aiSettings', path: '/settings/ai', group: 'account', icon: Bot, status: 'available', requirementIds: ['AI-001', 'AI-002'] },
  { id: 'audioSetup', path: '/settings/audio', group: 'account', icon: Mic, status: 'available', requirementIds: ['AUD-MIC-001', 'AUD-QC-001'] },
  { id: 'help', path: '/help', group: 'account', icon: HelpCircle, status: 'available', requirementIds: ['UX-A11Y-001'] },
];

export const NAV_GROUP_ORDER: NavGroup[] = ['learn', 'academies', 'practice', 'library', 'progress', 'teach', 'account'];

export function routeById(id: string): AppRoute {
  const r = APP_ROUTES.find((x) => x.id === id);
  if (!r) throw new Error(`Unknown route id ${id}`);
  return r;
}

/** Bottom navigation tabs on mobile; everything else lives under "More". */
export const MOBILE_TABS = [
  { id: 'home', labelKey: 'nav.home', path: '/', icon: Home },
  { id: 'learn', labelKey: 'nav.learnTab', path: '/pathways', icon: Route },
  { id: 'practice', labelKey: 'nav.practiceTab', path: '/studio', icon: Mic2 },
  { id: 'library', labelKey: 'nav.libraryTab', path: '/imports', icon: BookOpen },
] as const;
