import { useProfile } from '../../app/store';

/**
 * Minimal Supabase (GoTrue) email + password client over its public REST API. The anon key is public by design; no service
 * key ever reaches the browser. The session lives in sessionStorage (survives reloads in the tab, cleared when the tab closes)
 * — refresh tokens in script-readable storage are an XSS exposure, which the Content-Security-Policy mitigates.
 *
 * NOT VERIFIED against a live Supabase project (none was available); covered by unit tests with a mocked fetch only.
 */
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const ANON = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
const KEY = 'zema.auth';

export const authConfigured = (): boolean => Boolean(URL_ && ANON);

interface Session {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds. */
  expiresAt: number;
  userId: string;
  email: string | null;
}

let session: Session | null = load();
let timer: ReturnType<typeof setTimeout> | null = null;

function load(): Session | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
function save(s: Session | null): void {
  session = s;
  try {
    if (s) globalThis.sessionStorage?.setItem(KEY, JSON.stringify(s));
    else globalThis.sessionStorage?.removeItem(KEY);
  } catch {
    /* storage unavailable: the session lasts for this page only */
  }
  if (timer) clearTimeout(timer);
  if (s) timer = setTimeout(() => void refreshSession(), Math.max(5_000, (s.expiresAt - 60) * 1000 - Date.now()));
}

export const currentAccessToken = (): string | null => (session && session.expiresAt * 1000 > Date.now() ? session.accessToken : null);

async function call(path: string, body: unknown, token?: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${URL_}/auth/v1${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) throw new AuthError(res.status, String(json.error_description ?? json.msg ?? json.message ?? 'Authentication failed'));
  return json;
}

export class AuthError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function adopt(json: Record<string, unknown>): Session {
  const user = (json.user ?? {}) as { id?: string; email?: string };
  if (typeof json.access_token !== 'string' || typeof json.refresh_token !== 'string' || !user.id) throw new AuthError(0, 'Unexpected response from the authentication service');
  const s: Session = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: typeof json.expires_at === 'number' ? json.expires_at : Math.floor(Date.now() / 1000) + Number(json.expires_in ?? 3600),
    userId: user.id,
    email: user.email ?? null,
  };
  save(s);
  // Existing screens treat "signed in" as having an identity; the provider decides which credential the API client sends.
  useProfile.getState().set({ devIdentity: { subject: s.userId, displayName: s.email ?? 'ZEMA account', provider: 'supabase' } });
  return s;
}

export async function signIn(email: string, password: string): Promise<void> {
  adopt(await call('/token?grant_type=password', { email, password }));
}

/** Returns true when the account is active immediately; false when e-mail confirmation is required first. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const json = await call('/signup', { email, password });
  if (typeof json.access_token === 'string') {
    adopt(json);
    return true;
  }
  return false;
}

export async function refreshSession(): Promise<boolean> {
  if (!session) return false;
  try {
    adopt(await call('/token?grant_type=refresh_token', { refresh_token: session.refreshToken }));
    return true;
  } catch (e) {
    if (e instanceof AuthError && e.status >= 400 && e.status < 500) signOutLocal(); // refresh token rejected: session over
    return false;
  }
}

export async function signOut(): Promise<void> {
  const token = session?.accessToken;
  signOutLocal();
  if (token && authConfigured()) await call('/logout', {}, token).catch(() => undefined); // best effort; local state is already cleared
}

function signOutLocal(): void {
  save(null);
  const st = useProfile.getState();
  if (st.devIdentity?.provider === 'supabase') st.set({ devIdentity: null });
}

/** Re-checks the session when the tab becomes visible again (timers are throttled in background tabs). */
export function watchSession(): void {
  if (typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session && session.expiresAt * 1000 - Date.now() < 60_000) void refreshSession();
  });
  if (session && session.expiresAt * 1000 - Date.now() < 60_000) void refreshSession();
}
