import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import { detectPreferredLanguage } from '@zema/i18n';
import type { Language } from '@zema/i18n';
import type { AcademyId } from '@zema/content';
import type { MicQualityIssue } from '@zema/audio-engine';

/** localStorage can throw (private mode, blocked storage); never let that break the app. */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return globalThis.localStorage?.getItem(name) ?? null;
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      globalThis.localStorage?.setItem(name, value);
    } catch {
      /* storage unavailable: preferences last for this session only */
    }
  },
  removeItem: (name) => {
    try {
      globalThis.localStorage?.removeItem(name);
    } catch {
      /* ignore */
    }
  },
};

export type ThemePreference = 'system' | 'light' | 'dark';

export interface PreferencesState {
  language: Language;
  theme: ThemePreference;
  reducedMotion: boolean;
  highContrast: boolean;
  largeText: boolean;
  preferredInputDeviceId: string | null;
  /** Measured round-trip latency (click calibration) and the device it belongs to. */
  calibratedLatencyMs: number | null;
  calibratedDeviceLabel: string | null;
  /** The learner confirmed they use headphones (enables sing-along assessment). */
  headphones: boolean;
  toleranceProfile: 'beginner' | 'intermediate' | 'advanced';
  /** basic = plain language; advanced = Hz, cents, ms. */
  detailMode: 'basic' | 'advanced';
  set: (patch: Partial<Omit<PreferencesState, 'set' | 'reset'>>) => void;
  reset: () => void;
}

const defaultPreferences = () => ({
  language: detectPreferredLanguage(globalThis.navigator?.languages),
  theme: 'system' as ThemePreference,
  reducedMotion: false,
  highContrast: false,
  largeText: false,
  preferredInputDeviceId: null,
  calibratedLatencyMs: null as number | null,
  calibratedDeviceLabel: null as string | null,
  headphones: false,
  toleranceProfile: 'beginner' as const,
  detailMode: 'basic' as const,
});

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      ...defaultPreferences(),
      set: (patch) => set(patch),
      reset: () => set(defaultPreferences()),
    }),
    { name: 'zema.preferences', version: 1, storage: createJSONStorage(() => safeStorage) },
  ),
);

export const EXPERIENCE_LEVELS = ['none', 'some', 'experienced', 'choir', 'instructor'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];
export const GOALS = ['sing-mezmur', 'join-choir', 'learn-instrument', 'improve-pitch', 'learn-geez', 'teach'] as const;
export type Goal = (typeof GOALS)[number];

export interface MicCheckSummary {
  verdict: 'good' | 'acceptable' | 'poor';
  noiseFloorDbfs: number;
  voiceLevelDbfs: number;
  snrDb: number;
  issues: MicQualityIssue[];
  deviceLabel: string;
  checkedAt: string;
}

export interface VocalRangeSummary {
  observedLowMidi: number | null;
  observedHighMidi: number | null;
  comfortableLowMidi: number | null;
  comfortableHighMidi: number | null;
  speakingMidi: number | null;
  confidence: 'insufficient' | 'low' | 'moderate';
  candidates: Array<{ type: string; fit: number }>;
  measuredAt: string;
}

export interface LocalAttempt {
  key: string;
  configHash: string;
  overall: number | null;
  status: 'scored' | 'insufficient-evidence';
  createdAt: string;
  findingKinds: string[];
}

export interface DevIdentity {
  /** Stable random id sent as X-Zema-Dev-User. Development only. */
  subject: string;
  displayName: string;
}

export interface ProfileState {
  onboardingCompleted: boolean;
  onboardingStep: number;
  experience: ExperienceLevel | null;
  goals: Goal[];
  preferredAcademy: AcademyId | null;
  micCheck: MicCheckSummary | null;
  vocalRange: VocalRangeSummary | null;
  /** Local practice history (guest mode and offline); server history is used when signed in. */
  attempts: LocalAttempt[];
  devIdentity: DevIdentity | null;
  set: (patch: Partial<Omit<ProfileState, 'set' | 'reset'>>) => void;
  reset: () => void;
}

const defaultProfile = () => ({
  onboardingCompleted: false,
  onboardingStep: 0,
  experience: null,
  goals: [] as Goal[],
  preferredAcademy: null,
  micCheck: null,
  vocalRange: null,
  attempts: [] as LocalAttempt[],
  devIdentity: null,
});

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      ...defaultProfile(),
      set: (patch) => set(patch),
      reset: () => set(defaultProfile()),
    }),
    { name: 'zema.profile', version: 1, storage: createJSONStorage(() => safeStorage) },
  ),
);
