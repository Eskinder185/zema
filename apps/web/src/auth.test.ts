import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://proj.supabase.test';
const login = (over: Record<string, unknown> = {}) => ({ access_token: 'access-1', refresh_token: 'refresh-1', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-1', email: 'a@example.org' }, ...over });
const ok = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', BASE);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
  return { auth: await import('./features/auth/supabase'), api: await import('./lib/api'), store: (await import('./app/store')).useProfile };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('hosted authentication client (mocked service; not verified against a live project)', () => {
  it('signs in, sends the Bearer token (never the dev header) and stores the session only for this tab', async () => {
    const fetchMock = vi.fn(() => ok(login()));
    vi.stubGlobal('fetch', fetchMock);
    const { auth, api, store } = await load();
    await auth.signIn('a@example.org', 'correct-horse');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/v1/token?grant_type=password`);
    expect((init.headers as Record<string, string>).apikey).toBe('anon-key');
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@example.org', password: 'correct-horse' });
    expect(api.authHeaders()).toEqual({ Authorization: 'Bearer access-1' });
    expect(store.getState().devIdentity).toMatchObject({ subject: 'user-1', provider: 'supabase' });
    expect(sessionStorage.getItem('zema.auth')).toContain('refresh-1');
    expect(localStorage.getItem('zema.auth')).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain('correct-horse'); // passwords are never stored
  });

  it('maps rejected credentials to an error without changing state', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok({ error_description: 'Invalid login credentials' }, 400)));
    const { auth, store } = await load();
    await expect(auth.signIn('a@example.org', 'wrong-password')).rejects.toMatchObject({ status: 400 });
    expect(store.getState().devIdentity).toBeNull();
    expect(auth.currentAccessToken()).toBeNull();
  });

  it('sign-up reports when e-mail confirmation is required', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok({ user: { id: 'u2' } })));
    const { auth, store } = await load();
    expect(await auth.signUp('b@example.org', 'long-enough-1')).toBe(false);
    expect(store.getState().devIdentity).toBeNull();
  });

  it('refreshes an expiring session and ends it when the refresh token is rejected', async () => {
    const fetchMock = vi.fn().mockImplementationOnce(() => ok(login({ expires_at: Math.floor(Date.now() / 1000) + 5 }))).mockImplementationOnce(() => ok(login({ access_token: 'access-2', refresh_token: 'refresh-2' }))).mockImplementationOnce(() => ok({ error: 'invalid_grant' }, 400));
    vi.stubGlobal('fetch', fetchMock);
    const { auth, store } = await load();
    await auth.signIn('a@example.org', 'correct-horse');
    expect(await auth.refreshSession()).toBe(true);
    expect(auth.currentAccessToken()).toBe('access-2');
    expect((JSON.parse(String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body)) as { refresh_token: string }).refresh_token).toBe('refresh-1');
    expect(await auth.refreshSession()).toBe(false);
    expect(auth.currentAccessToken()).toBeNull();
    expect(store.getState().devIdentity).toBeNull();
  });

  it('sign-out clears the local session even if the service cannot be reached', async () => {
    const fetchMock = vi.fn().mockImplementationOnce(() => ok(login())).mockImplementationOnce(() => Promise.reject(new TypeError('network')));
    vi.stubGlobal('fetch', fetchMock);
    const { auth, store } = await load();
    await auth.signIn('a@example.org', 'correct-horse');
    await auth.signOut();
    expect(auth.currentAccessToken()).toBeNull();
    expect(sessionStorage.getItem('zema.auth')).toBeNull();
    expect(store.getState().devIdentity).toBeNull();
  });

  it('is reported as not configured without environment variables', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const auth = await import('./features/auth/supabase');
    expect(auth.authConfigured()).toBe(false);
  });
});
