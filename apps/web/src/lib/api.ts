import { useEffect, useState } from 'react';
import { createApiClient } from '@zema/contracts';
import type { HealthResponse } from '@zema/contracts';
import { useProfile } from '../app/store';

/**
 * API base URL. Empty in development (Vite proxies /api to FastAPI). For a
 * separately hosted API (e.g. Cloudflare Pages + hosted FastAPI) set
 * VITE_API_BASE_URL at build time.
 */
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? '';

export function authHeaders(): Record<string, string> {
  const dev = useProfile.getState().devIdentity;
  return dev ? { 'X-Zema-Dev-User': dev.subject, 'X-Zema-Dev-Name': dev.displayName } : {};
}

export const api = createApiClient({ baseUrl: API_BASE_URL, getHeaders: authHeaders });

/** Absolute URL for API-relative paths (signed media URLs). */
export const apiUrl = (path: string) => `${API_BASE_URL}${path}`;

export type ApiStatus = 'checking' | 'online' | 'degraded' | 'offline';

/** Polls liveness + readiness. Offline is a normal state: the app works locally. */
export function useApiStatus(intervalMs = 30000): { status: ApiStatus; health: HealthResponse | null } {
  const [state, setState] = useState<{ status: ApiStatus; health: HealthResponse | null }>({ status: 'checking', health: null });
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const health = await api.health();
        let status: ApiStatus = 'online';
        try {
          const ready = await api.status();
          if (ready.status !== 'ok') status = 'degraded';
        } catch {
          status = 'degraded';
        }
        if (!cancelled) setState({ status, health });
      } catch {
        if (!cancelled) setState({ status: 'offline', health: null });
      }
    };
    void check();
    const id = setInterval(check, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [intervalMs]);
  return state;
}
