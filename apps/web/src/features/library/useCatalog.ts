import { useEffect, useMemo, useState } from 'react';
import type { LibraryItemRead } from '@zema/contracts';
import { buildSearchIndex, search } from '@zema/music-engine';
import type { SearchDoc } from '@zema/music-engine';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';

export interface CatalogEntry {
  /** `item:<uuid>` for personal imports, `content:<uuid>` for instructor-approved published content. */
  ref: string;
  id: string;
  source: 'mine' | 'approved';
  titleAm: string | null;
  titleEn: string | null;
  performer: string | null;
  difficulty: number | null;
  durationS: number | null;
  themes: string[];
  lyrics: string;
  /** Only set when a reviewer approved the religious context; otherwise it is never displayed as fact. */
  reviewedContext: string | null;
  rights: string | null;
  slug?: string;
  createdAt: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const stringList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function fromItem(i: LibraryItemRead): CatalogEntry {
  const lyr = (i.lyrics ?? {}) as Record<string, unknown>;
  return {
    ref: `item:${i.id}`,
    id: i.id,
    source: 'mine',
    titleAm: i.title_am ?? null,
    titleEn: i.title_en ?? null,
    performer: i.performer ?? null,
    difficulty: i.difficulty ?? null,
    durationS: i.duration_s ?? null,
    themes: i.category ? [i.category] : [],
    lyrics: Object.values(lyr).map(text).join('\n'),
    reviewedContext: null,
    rights: i.rights_status ?? null,
    createdAt: i.created_at,
  };
}

/** The learner's imports plus published (reviewed) content, loaded best-effort; offline shows what is cached/empty. */
export function useCatalog(): { entries: CatalogEntry[]; loaded: boolean; publishedCount: number } {
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const [state, setState] = useState<{ entries: CatalogEntry[]; loaded: boolean; publishedCount: number }>({ entries: [], loaded: false, publishedCount: 0 });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mine = signedIn ? await api.libraryItems().catch(() => []) : [];
      const pub = await api.publishedContent('mezmur').catch(() => []);
      const approved: CatalogEntry[] = [];
      for (const p of pub) {
        try {
          const d = await api.publishedContentDetail(p.slug).catch(() => null);
          const v = d?.versions.find((x) => x.version === p.published_version) ?? d?.versions[0];
          const body = (v?.body ?? {}) as Record<string, unknown>;
          const title = (p.title ?? {}) as Record<string, string | null>;
          const rights = (v?.rights ?? {}) as Record<string, unknown>;
          approved.push({
            ref: `content:${p.id}`,
            id: p.id,
            source: 'approved',
            titleAm: title.am ?? null,
            titleEn: title.en ?? null,
            performer: text(body.performer) || null,
            difficulty: typeof body.difficulty === 'number' ? body.difficulty : null,
            durationS: typeof body.duration_s === 'number' ? body.duration_s : null,
            themes: stringList(body.themes),
            lyrics: typeof body.lyrics === 'string' ? body.lyrics : Object.values((body.lyrics ?? {}) as Record<string, unknown>).map(text).join('\n'),
            reviewedContext: text(body.reviewed_context) || null,
            rights: text(rights.license) || null,
            slug: p.slug,
            createdAt: p.created_at,
          });
        } catch {
          /* skip entries that cannot be read */
        }
      }
      if (!cancelled) setState({ entries: [...mine.map(fromItem), ...approved], loaded: true, publishedCount: pub.length });
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  return state;
}

export function useSearch(entries: CatalogEntry[], query: string): CatalogEntry[] {
  const index = useMemo(() => {
    const docs: SearchDoc[] = entries.map((e) => ({
      id: e.ref,
      fields: {
        title: [e.titleAm, e.titleEn].filter((x): x is string => !!x),
        performer: e.performer ? [e.performer] : [],
        lyrics: e.lyrics ? [e.lyrics] : [],
        themes: e.themes,
      },
    }));
    return buildSearchIndex(docs);
  }, [entries]);
  return useMemo(() => {
    if (!query.trim()) return entries;
    const order = new Map(search(index, query, 200).map((h, i) => [h.id, i]));
    return entries.filter((e) => order.has(e.ref)).sort((a, b) => order.get(a.ref)! - order.get(b.ref)!);
  }, [entries, index, query]);
}
