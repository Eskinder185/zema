/**
 * Typed API contracts. `generated/api.ts` is produced from the FastAPI OpenAPI
 * schema by `pnpm contracts:generate` — never edit it by hand. CI fails if the
 * committed schema drifts from the API (see TESTING.md).
 */
import type { components, paths } from './generated/api';

export type { components, paths };
type Schemas = components['schemas'];

export type HealthResponse = Schemas['HealthResponse'];
export type ReadinessResponse = Schemas['ReadinessResponse'];
export type MetaResponse = Schemas['MetaResponse'];
export type MeResponse = Schemas['MeResponse'];
export type PreferencesRead = Schemas['PreferencesRead'];
export type PreferencesUpdate = Schemas['PreferencesUpdate'];
export type AcademyRead = Schemas['AcademyRead'];
export type JobCreate = Schemas['JobCreate'];
export type JobRead = Schemas['JobRead'];
export type LibraryItemMeta = Schemas['LibraryItemMeta'];
export type LibraryItemPatch = Schemas['LibraryItemPatch'];
export type LibraryItemRead = Schemas['LibraryItemRead'];
export type MediaUrl = Schemas['MediaUrl'];
export type AnalysisRead = Schemas['AnalysisRead'];
export type MelodyVersionCreate = Schemas['MelodyVersionCreate'];
export type MelodyVersionRead = Schemas['MelodyVersionRead'];
export type VocalProfileCreate = Schemas['VocalProfileCreate'];
export type VocalProfileRead = Schemas['VocalProfileRead'];
export type PracticeSessionCreate = Schemas['PracticeSessionCreate'];
export type PracticeSessionRead = Schemas['PracticeSessionRead'];
export type ContentItemRead = Schemas['ItemRead'];
export type ContentItemDetail = Schemas['ItemDetail'];
export type ContentCreate = Schemas['ContentCreate'];
export type ContentVersionCreate = Schemas['VersionCreate'];
export type ContentReviewCreate = Schemas['ReviewCreate'];
export type ContentTransition = Schemas['TransitionBody'];
export type ShareCreate = Schemas['ShareCreate'];
export type ShareRead = Schemas['ShareRead'];
export type AnnotationCreate = Schemas['AnnotationCreate'];
export type AnnotationRead = Schemas['AnnotationRead'];
export type AssignmentCreate = Schemas['AssignmentCreate'];
export type AssignmentRead = Schemas['AssignmentRead'];
export type LyricsRead = Schemas['LyricsRead'];
export type LyricsWrite = Schemas['LyricsWrite'];
export type CollectionRead = Schemas['CollectionRead'];
export type CollectionWrite = Schemas['CollectionWrite'];
export type StateRead = Schemas['StateRead'];
export type AiConfigRead = Schemas['ConfigRead'];
export type AiConfigWrite = Schemas['ConfigWrite'];
export type RoleChange = Schemas['RoleChange'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API request failed with status ${status}`);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getHeaders?: () => Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createApiClient({ baseUrl, getHeaders, timeoutMs = 5000, fetchImpl }: ApiClientOptions) {
  const doFetch = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...getHeaders?.(),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await res.text();
      const data: unknown = text ? JSON.parse(text) : null;
      if (!res.ok) throw new ApiError(res.status, data);
      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    health: () => request<HealthResponse>('GET', '/api/health'),
    /** Dependency report for UIs (always HTTP 200). Orchestrators use /api/health/ready. */
    status: () => request<ReadinessResponse>('GET', '/api/v1/status'),
    meta: () => request<MetaResponse>('GET', '/api/v1/meta'),
    academies: () => request<AcademyRead[]>('GET', '/api/v1/academies'),
    me: () => request<MeResponse>('GET', '/api/v1/me'),
    deleteAccount: () => request<null>('DELETE', '/api/v1/me', { confirm: 'DELETE MY ACCOUNT' }),
    opsStatus: () => request<Record<string, unknown>>('GET', '/api/v1/admin/ops'),
    getPreferences: () => request<PreferencesRead>('GET', '/api/v1/me/preferences'),
    updatePreferences: (body: PreferencesUpdate) => request<PreferencesRead>('PUT', '/api/v1/me/preferences', body),
    createJob: (body: JobCreate) => request<JobRead>('POST', '/api/v1/jobs', body),
    getJob: (id: string) => request<JobRead>('GET', `/api/v1/jobs/${encodeURIComponent(id)}`),
    cancelJob: (id: string) => request<JobRead>('POST', `/api/v1/jobs/${encodeURIComponent(id)}/cancel`),
    libraryItems: () => request<LibraryItemRead[]>('GET', '/api/v1/library/items'),
    libraryItem: (id: string) => request<LibraryItemRead>('GET', `/api/v1/library/items/${encodeURIComponent(id)}`),
    createLinkItem: (body: LibraryItemMeta) => request<LibraryItemRead>('POST', '/api/v1/library/items', body),
    updateLibraryItem: (id: string, body: LibraryItemPatch) => request<LibraryItemRead>('PATCH', `/api/v1/library/items/${encodeURIComponent(id)}`, body),
    reanalyze: (id: string) => request<LibraryItemRead>('POST', `/api/v1/library/items/${encodeURIComponent(id)}/reanalyze`),
    deleteLibraryItem: (id: string) => request<null>('DELETE', `/api/v1/library/items/${encodeURIComponent(id)}`),
    mediaUrl: (assetId: string) => request<MediaUrl>('GET', `/api/v1/media/${encodeURIComponent(assetId)}/url`),
    analysis: (id: string) => request<AnalysisRead>('GET', `/api/v1/analyses/${encodeURIComponent(id)}`),
    melody: (id: string) => request<unknown>('GET', `/api/v1/analyses/${encodeURIComponent(id)}/melody`),
    waveform: (id: string) => request<{ bins: number; duration_s: number; min: number[]; max: number[] }>('GET', `/api/v1/analyses/${encodeURIComponent(id)}/waveform`),
    melodyVersions: (id: string) => request<MelodyVersionRead[]>('GET', `/api/v1/analyses/${encodeURIComponent(id)}/versions`),
    createMelodyVersion: (id: string, body: MelodyVersionCreate) => request<MelodyVersionRead>('POST', `/api/v1/analyses/${encodeURIComponent(id)}/versions`, body),
    approveMelodyVersion: (id: string, version: number) => request<MelodyVersionRead>('POST', `/api/v1/analyses/${encodeURIComponent(id)}/versions/${version}/approve`),
    vocalProfiles: () => request<VocalProfileRead[]>('GET', '/api/v1/me/vocal-profiles'),
    createVocalProfile: (body: VocalProfileCreate) => request<VocalProfileRead>('POST', '/api/v1/me/vocal-profiles', body),
    practiceSessions: (query: { library_item_id?: string; exercise_key?: string } = {}) => {
      const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]).toString();
      return request<PracticeSessionRead[]>('GET', `/api/v1/practice/sessions${qs ? `?${qs}` : ''}`);
    },
    createPracticeSession: (body: PracticeSessionCreate) => request<PracticeSessionRead>('POST', '/api/v1/practice/sessions', body),

    // Content workflow (instructors, editors, reviewers).
    publishedContent: (kind?: string) => request<ContentItemRead[]>('GET', `/api/v1/content/published${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`),
    publishedContentDetail: (slug: string) => request<ContentItemDetail>('GET', `/api/v1/content/published/${encodeURIComponent(slug)}`),
    contentItems: (query: { state?: string; kind?: string; mine?: boolean } = {}) => {
      const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => [k, String(v)])).toString();
      return request<ContentItemRead[]>('GET', `/api/v1/content${qs ? `?${qs}` : ''}`);
    },
    contentItem: (id: string) => request<ContentItemDetail>('GET', `/api/v1/content/${encodeURIComponent(id)}`),
    createContent: (body: ContentCreate) => request<ContentItemDetail>('POST', '/api/v1/content', body),
    newContentVersion: (id: string, body: ContentVersionCreate) => request<ContentItemDetail>('POST', `/api/v1/content/${encodeURIComponent(id)}/versions`, body),
    reviewContent: (id: string, body: ContentReviewCreate) => request<ContentItemDetail>('POST', `/api/v1/content/${encodeURIComponent(id)}/reviews`, body),
    transitionContent: (id: string, body: ContentTransition) => request<ContentItemDetail>('POST', `/api/v1/content/${encodeURIComponent(id)}/transition`, body),
    contentHistory: (id: string) => request<Array<{ from: string | null; to: string; actor_id: string | null; note: string | null; at: string }>>('GET', `/api/v1/content/${encodeURIComponent(id)}/history`),
    changeRole: (body: RoleChange) => request<{ roles: string[] }>('POST', '/api/v1/admin/roles', body),

    // Private sharing with an instructor.
    shares: (role: 'learner' | 'instructor') => request<ShareRead[]>('GET', `/api/v1/shares?role=${role}`),
    createShare: (body: ShareCreate) => request<ShareRead>('POST', '/api/v1/shares', body),
    revokeShare: (id: string) => request<ShareRead>('DELETE', `/api/v1/shares/${encodeURIComponent(id)}`),
    shareDetail: (id: string) => request<{ share: ShareRead; annotations: AnnotationRead[]; report: Record<string, unknown> | null; item: Record<string, unknown> | null }>('GET', `/api/v1/shares/${encodeURIComponent(id)}`),
    annotateShare: (id: string, body: AnnotationCreate) => request<AnnotationRead>('POST', `/api/v1/shares/${encodeURIComponent(id)}/annotations`, body),
    shareMediaUrl: (id: string) => request<{ url: string }>('GET', `/api/v1/shares/${encodeURIComponent(id)}/media-url`),
    assignments: (role: 'learner' | 'instructor') => request<AssignmentRead[]>('GET', `/api/v1/assignments?role=${role}`),
    createAssignment: (body: AssignmentCreate) => request<AssignmentRead>('POST', '/api/v1/assignments', body),
    updateAssignment: (id: string, status: 'assigned' | 'done' | 'dismissed') => request<AssignmentRead>('PATCH', `/api/v1/assignments/${encodeURIComponent(id)}`, { status }),

    // My Studio.
    lyricsDocs: (libraryItemId?: string) => request<LyricsRead[]>('GET', `/api/v1/studio/lyrics${libraryItemId ? `?library_item_id=${encodeURIComponent(libraryItemId)}` : ''}`),
    saveLyrics: (id: string, body: LyricsWrite) => request<LyricsRead>('PUT', `/api/v1/studio/lyrics/${encodeURIComponent(id)}`, body),
    deleteLyrics: (id: string) => request<null>('DELETE', `/api/v1/studio/lyrics/${encodeURIComponent(id)}`),
    collections: () => request<CollectionRead[]>('GET', '/api/v1/studio/collections'),
    saveCollection: (id: string, body: CollectionWrite) => request<CollectionRead>('PUT', `/api/v1/studio/collections/${encodeURIComponent(id)}`, body),
    deleteCollection: (id: string) => request<null>('DELETE', `/api/v1/studio/collections/${encodeURIComponent(id)}`),
    learnerState: () => request<StateRead>('GET', '/api/v1/studio/state'),
    saveLearnerState: (data: Record<string, unknown>, baseVersion: number) => request<StateRead>('PUT', '/api/v1/studio/state', { data, base_version: baseVersion }),
    exportData: () => request<Record<string, unknown>>('GET', '/api/v1/studio/export'),

    // Optional AI provider (server-side proxy; keys never reach the browser).
    aiConfig: () => request<AiConfigRead>('GET', '/api/v1/ai/config'),
    saveAiConfig: (body: AiConfigWrite) => request<AiConfigRead>('PUT', '/api/v1/ai/config', body),
    deleteAiConfig: () => request<null>('DELETE', '/api/v1/ai/config'),
    aiModels: () => request<{ models: string[] }>('GET', '/api/v1/ai/models'),
    aiTest: () => request<{ ok: boolean; latency_ms: number; model: string }>('POST', '/api/v1/ai/test'),
    aiComplete: (system: string, user: string) => request<{ text: string; notice: string }>('POST', '/api/v1/ai/complete', { system, user, consent_confirmed: true }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
