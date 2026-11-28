import { ApiError } from '@zema/contracts';
import type { PracticeSessionCreate } from '@zema/contracts';
import { api } from '../../lib/api';

/**
 * Practice results recorded while offline (or when the API is unreachable) wait here and are sent in order after
 * reconnecting. The local attempt history is always written first, so nothing the learner sees depends on this queue.
 */
const KEY = 'zema.outbox';
const MAX = 100;

function read(): PracticeSessionCreate[] {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as PracticeSessionCreate[]) : [];
  } catch {
    return [];
  }
}
function write(list: PracticeSessionCreate[]): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    globalThis.dispatchEvent?.(new Event('zema:outbox'));
  } catch {
    /* storage unavailable: the item is simply not buffered */
  }
}

export const outboxSize = (): number => read().length;
export const clearOutbox = (): void => write([]);

export function enqueueSession(body: PracticeSessionCreate): void {
  write([...read(), body]);
}

/** Sends queued sessions in order. Network/auth/server errors stop the flush; permanent client errors drop the item. */
export async function flushOutbox(): Promise<{ sent: number; remaining: number; dropped: number }> {
  let list = read();
  let sent = 0;
  let dropped = 0;
  while (list.length) {
    try {
      await api.createPracticeSession(list[0]!);
      sent += 1;
    } catch (e) {
      const permanent = e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 403, 408, 429].includes(e.status);
      if (!permanent) break;
      dropped += 1;
    }
    list = list.slice(1);
    write(list);
  }
  return { sent, remaining: list.length, dropped };
}
