import type { ProfileState } from '../../app/store';

/** The parts of the learner profile that follow the account across devices. Attempts travel as practice sessions. */
export const SYNC_KEYS = ['learner', 'learningGoals', 'manualDone', 'manualMarks', 'favorites', 'collections', 'planState', 'tuningProfiles', 'customPatterns'] as const;
export type SyncKey = (typeof SYNC_KEYS)[number];
export type SyncPayload = Partial<Pick<ProfileState, SyncKey>>;

export function pickSyncable(state: ProfileState): SyncPayload {
  const out: Record<string, unknown> = {};
  for (const k of SYNC_KEYS) out[k] = state[k];
  return out as SyncPayload;
}

const byKey = <T,>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string, prefer: 'a' | 'b' = 'a'): T[] => {
  const m = new Map<string, T>();
  for (const x of prefer === 'a' ? [...(b ?? []), ...(a ?? [])] : [...(a ?? []), ...(b ?? [])]) m.set(key(x), x);
  return [...m.values()];
};

/**
 * Three-way-free merge used when both this device and the server changed: lists are united (this device wins on
 * identical keys, except tuning profiles where the higher version wins) and single-value settings stay as the
 * learner just set them here. Nothing is deleted by a merge.
 */
export function mergeSyncState(local: SyncPayload, server: SyncPayload): SyncPayload {
  const tuning = new Map<string, NonNullable<SyncPayload['tuningProfiles']>[number]>();
  for (const p of [...(server.tuningProfiles ?? []), ...(local.tuningProfiles ?? [])]) {
    const cur = tuning.get(p.id);
    if (!cur || p.version >= cur.version) tuning.set(p.id, p);
  }
  return {
    learner: local.learner ?? server.learner,
    planState: local.planState ?? server.planState ?? null,
    learningGoals: byKey(local.learningGoals, server.learningGoals, (g) => g.id),
    manualDone: [...new Set([...(server.manualDone ?? []), ...(local.manualDone ?? [])])],
    manualMarks: byKey(local.manualMarks, server.manualMarks, (m) => m.key),
    favorites: [...new Set([...(server.favorites ?? []), ...(local.favorites ?? [])])],
    collections: byKey(local.collections, server.collections, (c) => c.id),
    tuningProfiles: [...tuning.values()],
    customPatterns: byKey(local.customPatterns, server.customPatterns, (p) => p.id),
  };
}
