import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import { detectPreferredLanguage } from '@zema/i18n';
import type { Language } from '@zema/i18n';
import type { AcademyId } from '@zema/content';
import type { MicQualityIssue, StrikeClassifier } from '@zema/audio-engine';
import type {
  AcademyKey,
  AiConsent,
  AttemptRecord,
  LearningGoal,
  LessonPackage,
  LyricsDoc,
  ManualMark,
  RhythmPatternDef,
  SessionMinutes,
  TuningProfile,
} from '@zema/music-engine';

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

/** One recorded attempt (measured facts only). See AttemptRecord in the music engine. */
export type LocalAttempt = AttemptRecord;

export interface StrikeCalibration {
  classifier: StrikeClassifier | null;
  /** Number of strikes the detector found per labelled class during calibration. */
  detected: Record<string, number>;
  noiseFloor: number;
  /** Raised in noisy rooms. */
  thresholdMultiplier: number;
  measuredAt: string;
}

export const LEARNING_STYLES = ['listen-first', 'try-first', 'visual', 'guided'] as const;
export type LearningStyle = (typeof LEARNING_STYLES)[number];

/** Learning-related facts only. Nothing here is inferred; every field is chosen by the learner or measured. */
export interface LearnerProfile {
  practiceMinutes: SessionMinutes;
  learningStyle: LearningStyle | null;
  /** Academies the learner wants in daily plans (all academies stay open regardless). */
  focusAcademies: AcademyKey[];
  favoriteInstruments: AcademyKey[];
  instrumentExperience: Partial<Record<AcademyKey, ExperienceLevel>>;
  /** Library item ids the learner chose as repertoire. */
  selectedRepertoire: string[];
  /** Pathway track the learner prefers to follow. */
  track: 'independent' | 'instructor-led';
}

export interface PlanState {
  date: string;
  minutes: SessionMinutes;
  skipped: string[];
  replacements: Record<string, string>;
  done: string[];
}

export interface LocalCollection {
  id: string;
  name: string;
  kind: 'collection' | 'playlist';
  items: Array<{ type: 'library_item' | 'exercise'; id: string }>;
}

export interface LocalAiSettings {
  /** A model server on the learner's own machine, called directly from the browser (no key involved). */
  localEndpoint: string | null;
  localModel: string | null;
  /** Which route to use for AI wording: none (default), the local endpoint, or the server-side provider. */
  mode: 'off' | 'local' | 'server';
}

export interface SyncState {
  /** Server state version this device last saw (0 = never synchronised). */
  version: number;
  dirty: boolean;
  lastSyncedAt: string | null;
  /** Subject of the account the local data belongs to (shared-device safety). */
  ownerSubject: string | null;
}

export interface DevIdentity {
  /** Development: stable random id sent as X-Zema-Dev-User. Supabase: the account id (the API verifies the Bearer token). */
  subject: string;
  displayName: string;
  provider?: 'dev' | 'supabase';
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
  /** User/instructor-defined tuning profiles (never shipped as authoritative). */
  tuningProfiles: TuningProfile[];
  activeTuning: Partial<Record<'begena' | 'krar', string>>;
  /** Per-instrument microphone calibration recorded on the learner's own instrument. */
  strikeCalibrations: Partial<Record<'kebero' | 'tsenatsil', StrikeCalibration>>;
  /** Locally authored patterns (always drafts pending review). */
  customPatterns: RhythmPatternDef[];
  /** Exercises the learner marked complete manually (assessment never blocks progress). */
  manualDone: string[];
  /** Whole-competency confirmations (self or instructor). */
  manualMarks: ManualMark[];
  learner: LearnerProfile;
  learningGoals: LearningGoal[];
  planState: PlanState | null;
  favorites: string[];
  collections: LocalCollection[];
  /** Lyrics documents by library item id (local first; synced when signed in). */
  lyrics: Record<string, LyricsDoc>;
  /** Imported lesson packages (always unverified drafts). */
  lessonPackages: LessonPackage[];
  aiConsent: AiConsent;
  ai: LocalAiSettings;
  sync: SyncState;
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
  tuningProfiles: [] as TuningProfile[],
  activeTuning: {} as Partial<Record<'begena' | 'krar', string>>,
  strikeCalibrations: {} as Partial<Record<'kebero' | 'tsenatsil', StrikeCalibration>>,
  customPatterns: [] as RhythmPatternDef[],
  manualDone: [] as string[],
  manualMarks: [] as ManualMark[],
  learner: {
    practiceMinutes: 10,
    learningStyle: null,
    focusAcademies: [],
    favoriteInstruments: [],
    instrumentExperience: {},
    selectedRepertoire: [],
    track: 'independent',
  } as LearnerProfile,
  learningGoals: [] as LearningGoal[],
  planState: null as PlanState | null,
  favorites: [] as string[],
  collections: [] as LocalCollection[],
  lyrics: {} as Record<string, LyricsDoc>,
  lessonPackages: [] as LessonPackage[],
  aiConsent: { shareMeasuredFindings: false, shareLyricsAndTitles: false, shareRecordingMetadata: false } as AiConsent,
  ai: { localEndpoint: null, localModel: null, mode: 'off' } as LocalAiSettings,
  sync: { version: 0, dirty: false, lastSyncedAt: null, ownerSubject: null } as SyncState,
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
