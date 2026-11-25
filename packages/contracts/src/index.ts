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
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
