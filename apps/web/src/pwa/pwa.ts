import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installEvent: BeforeInstallPromptEvent | null = null;

/** Registers the worker in production builds only. Failure is harmless: the app simply works online. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event('zema:installable'));
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export interface PwaState {
  supported: boolean;
  /** A worker is controlling the page: the app shell loads offline. */
  offlineReady: boolean;
  updateReady: boolean;
  installable: boolean;
  standalone: boolean;
}

export function usePwa() {
  const supported = 'serviceWorker' in navigator && import.meta.env.PROD;
  const [state, setState] = useState<PwaState>({ supported, offlineReady: false, updateReady: false, installable: installEvent !== null, standalone: window.matchMedia('(display-mode: standalone)').matches });
  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    const refresh = async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (cancelled) return;
      setState((s) => ({ ...s, offlineReady: !!reg?.active && !!navigator.serviceWorker.controller, updateReady: !!reg?.waiting }));
      reg?.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', () => void refresh());
      });
    };
    void refresh();
    const onChange = () => void refresh();
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    const installable = () => setState((s) => ({ ...s, installable: true }));
    window.addEventListener('zema:installable', installable);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      window.removeEventListener('zema:installable', installable);
    };
  }, [supported]);
  const applyUpdate = useCallback(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    reg?.waiting?.postMessage('skip-waiting');
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  }, []);
  const install = useCallback(async () => {
    if (!installEvent) return false;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    installEvent = null;
    setState((s) => ({ ...s, installable: false }));
    return choice.outcome === 'accepted';
  }, []);
  return { state, applyUpdate, install };
}

/** Removes the worker's cached app files (nothing user-owned lives there). */
export async function clearAppCache(): Promise<void> {
  if ('caches' in globalThis) for (const k of await caches.keys()) if (k.startsWith('zema-')) await caches.delete(k);
  const reg = await navigator.serviceWorker?.getRegistration();
  await reg?.unregister();
}

export async function appCacheInfo(): Promise<{ entries: number; usage: number | null; quota: number | null }> {
  let entries = 0;
  if ('caches' in globalThis) for (const k of await caches.keys()) if (k.startsWith('zema-app-')) entries += (await (await caches.open(k)).keys()).length;
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  return { entries, usage: est?.usage ?? null, quota: est?.quota ?? null };
}
