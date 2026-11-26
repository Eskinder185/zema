import { renderEventsAudio } from '@zema/audio-engine';
import type { PatternVoiceEvent } from '@zema/audio-engine';
import type { BuiltPattern, TuningProfile } from '@zema/music-engine';
import { stringHz } from '@zema/music-engine';

/** IndexedDB store for user/instructor-imported samples (licensed or self-recorded). Nothing ships by default. */
const DB = 'zema-samples';
const STORE = 'samples';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface StoredSample {
  samples: Float32Array;
  sampleRate: number;
  filename: string;
  /** Declared by the importer; ZEMA cannot verify licences. */
  license: string;
  importedAt: string;
}

const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
};

export const sampleKey = (instrument: string, type: string) => `${instrument}:${type}`;
export const putSample = (key: string, v: StoredSample) => tx('readwrite', (s) => s.put(v, key));
export const getSample = (key: string) => tx<StoredSample | undefined>('readonly', (s) => s.get(key));
export const deleteSample = (key: string) => tx('readwrite', (s) => s.delete(key));
export const listSampleKeys = () => tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys());

/** Loads imported samples for an instrument resampled to `sampleRate` (nearest-neighbour is fine for one-shots). */
export async function loadUserSamples(instrument: string, types: string[], sampleRate: number): Promise<Record<string, Float32Array>> {
  const out: Record<string, Float32Array> = {};
  try {
    for (const t of types) {
      const s = await getSample(sampleKey(instrument, t));
      if (!s) continue;
      const ratio = s.sampleRate / sampleRate;
      const n = Math.floor(s.samples.length / ratio);
      out[t] = Float32Array.from({ length: n }, (_, i) => s.samples[Math.floor(i * ratio)] ?? 0);
    }
  } catch {
    /* IndexedDB unavailable: synthetic sounds are used */
  }
  return out;
}

export function voiceEvents(built: BuiltPattern, profile: TuningProfile | null, offset = 0): PatternVoiceEvent[] {
  return built.events.map((e) => ({
    time: e.time + offset,
    type: e.type,
    accent: e.accent,
    hz: e.string && profile ? (stringHz(profile, e.string) ?? undefined) : undefined,
  }));
}

export function renderPatternAudio(
  built: BuiltPattern,
  sampleRate: number,
  profile: TuningProfile | null,
  samples: Record<string, Float32Array> = {},
  offset = 0,
  tail = 1.2,
): Float32Array {
  return renderEventsAudio(voiceEvents(built, profile, offset), sampleRate, offset + built.duration + tail, samples);
}
