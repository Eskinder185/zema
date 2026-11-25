import { useCallback, useEffect, useState } from 'react';
import type { AnalysisRead, LibraryItemRead, MelodyVersionRead } from '@zema/contracts';
import { applyMelodyOps } from '@zema/music-engine';
import type { MelodyOp, ReferenceMelody } from '@zema/music-engine';
import { api, apiUrl } from '../../lib/api';

export interface LoadedItem {
  item: LibraryItemRead;
  analysis: AnalysisRead | null;
  base: ReferenceMelody | null;
  versions: MelodyVersionRead[];
  /** Version in effect: latest approved, else latest draft, else none (base). */
  activeVersion: MelodyVersionRead | null;
  melody: ReferenceMelody | null;
}

/** Loads an import, its latest analysis, the base melody and the effective edited melody. */
export function useLibraryItem(id: string | undefined) {
  const [data, setData] = useState<LoadedItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!id) return;
    try {
      const item = await api.libraryItem(id);
      let analysis: AnalysisRead | null = null;
      let base: ReferenceMelody | null = null;
      let versions: MelodyVersionRead[] = [];
      if (item.latest_analysis_id) {
        [analysis, base, versions] = await Promise.all([
          api.analysis(item.latest_analysis_id),
          api.melody(item.latest_analysis_id) as Promise<ReferenceMelody>,
          api.melodyVersions(item.latest_analysis_id),
        ]);
      }
      const approved = [...versions].reverse().find((v) => v.status === 'approved') ?? null;
      const activeVersion = approved ?? versions[versions.length - 1] ?? null;
      const melody = base ? applyMelodyOps(base, (activeVersion?.operations ?? []) as unknown as MelodyOp[]) : null;
      setData({ item, analysis, base, versions, activeVersion, melody });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, reload: load };
}

/** Fetches and decodes an asset into an AudioBuffer (signed URL → fetch → decodeAudioData). */
export async function loadAudioBuffer(ctx: BaseAudioContext, assetId: string): Promise<AudioBuffer> {
  const { url } = await api.mediaUrl(assetId);
  const res = await fetch(apiUrl(url));
  if (!res.ok) throw new Error(`Media request failed (${res.status})`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}
