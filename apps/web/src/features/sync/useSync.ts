import { useCallback, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { ApiError } from '@zema/contracts';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';
import { useOnline } from '../../pwa/pwa';
import { mergeSyncState, pickSyncable } from './merge';
import type { SyncPayload } from './merge';
import { flushOutbox, outboxSize } from './outbox';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'expired';

/** Read-only view of the sync runner for other screens (the single runner lives in the app shell). */
export const useSyncInfo = create<{ status: SyncStatus; pending: number }>(() => ({ status: 'idle', pending: 0 }));
export const requestSync = () => window.dispatchEvent(new Event('zema:sync-now'));

/**
 * Keeps the learner profile and buffered practice results in step with the account. Local-first: every screen reads
 * local data, so a failed or missing sync never blocks practice. Also detects data left by a different account on a
 * shared device.
 */
export function useSync() {
  const online = useOnline();
  const subject = useProfile((s) => s.devIdentity?.subject ?? null);
  const owner = useProfile((s) => s.sync.ownerSubject);
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [pending, setPending] = useState(() => outboxSize());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const lastPushed = useRef<string>('');
  const foreignData = !!subject && !!owner && owner !== subject;

  const run = useCallback(async () => {
    const st = useProfile.getState();
    if (!st.devIdentity || busy.current || !navigator.onLine) return;
    if (st.sync.ownerSubject && st.sync.ownerSubject !== st.devIdentity.subject) return;
    busy.current = true;
    setStatus('syncing');
    try {
      await flushOutbox();
      setPending(outboxSize());
      let server = await api.learnerState();
      let local = pickSyncable(useProfile.getState());
      const mine = useProfile.getState().sync;
      let payload: SyncPayload = local;
      if (server.version > mine.version) payload = mine.dirty ? mergeSyncState(local, server.data as SyncPayload) : { ...local, ...(server.data as SyncPayload) };
      if (payload !== local) useProfile.getState().set(payload as never);
      local = pickSyncable(useProfile.getState());
      const serialized = JSON.stringify(local);
      if (server.version === 0 || mine.dirty || serialized !== lastPushed.current) {
        try {
          server = await api.saveLearnerState(local as unknown as Record<string, unknown>, server.version);
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 409) throw e;
          const fresh = await api.learnerState();
          const merged = mergeSyncState(pickSyncable(useProfile.getState()), fresh.data as SyncPayload);
          useProfile.getState().set(merged as never);
          server = await api.saveLearnerState(merged as unknown as Record<string, unknown>, fresh.version);
        }
      }
      lastPushed.current = JSON.stringify(pickSyncable(useProfile.getState()));
      useProfile.getState().set({ sync: { version: server.version, dirty: false, lastSyncedAt: new Date().toISOString(), ownerSubject: st.devIdentity.subject } });
      setStatus('synced');
    } catch (e) {
      // 401: the account session is no longer valid. Practice keeps working locally; the banner explains how to sign in again.
      setStatus(e instanceof ApiError && e.status === 401 ? 'expired' : 'error');
    } finally {
      busy.current = false;
      setPending(outboxSize());
    }
  }, []);

  // Mark local changes and push shortly after they settle.
  useEffect(() => {
    let previous = JSON.stringify(pickSyncable(useProfile.getState()));
    return useProfile.subscribe((state) => {
      const next = JSON.stringify(pickSyncable(state));
      if (next === previous) return;
      previous = next;
      if (!state.devIdentity) return;
      if (!state.sync.dirty) useProfile.getState().set({ sync: { ...state.sync, dirty: true } });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), 1500);
    });
  }, [run]);

  useEffect(() => {
    const onOutbox = () => setPending(outboxSize());
    window.addEventListener('zema:outbox', onOutbox);
    return () => window.removeEventListener('zema:outbox', onOutbox);
  }, []);

  useEffect(() => {
    if (!subject) return;
    if (!online) {
      // Reflect the offline state through a microtask so the effect body itself does not set state synchronously.
      queueMicrotask(() => setStatus('offline'));
      return;
    }
    queueMicrotask(() => void run());
  }, [online, subject, run]);

  const shown: SyncStatus = !subject ? 'idle' : !online ? 'offline' : status;
  useEffect(() => {
    useSyncInfo.setState({ status: shown, pending });
  }, [shown, pending]);
  useEffect(() => {
    const now = () => void run();
    window.addEventListener('zema:sync-now', now);
    return () => window.removeEventListener('zema:sync-now', now);
  }, [run]);
  return { status: shown, pending, online, foreignData, syncNow: run };
}
