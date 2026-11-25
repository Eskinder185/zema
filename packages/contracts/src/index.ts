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
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
