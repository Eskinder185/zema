/**
 * Library search with Ethiopic-aware normalisation. Normalisation is applied to COPIES used for matching;
 * the stored original text is never modified.
 */

const ETHIOPIC_PUNCT = /[፠-፨]/g;
const COMBINING = /[̀-ͯ]/g;
const APOSTROPHES = /[‘’ʼʻ`'ʾʿ]/g;

/** Fold Ethiopic homophone series (ሐ ኀ → ሀ, ሠ → ሰ, ዐ → አ, ፀ → ጸ) so alternate spellings find each other. */
function foldEthiopicChar(cp: number): number {
  if (cp >= 0x1210 && cp <= 0x1217) return cp - 0x10; // ሐ → ሀ
  if (cp >= 0x1280 && cp <= 0x1287) return cp - 0x80; // ኀ → ሀ
  if (cp >= 0x1220 && cp <= 0x1227) return cp + 0x10; // ሠ → ሰ
  if (cp >= 0x12d0 && cp <= 0x12d7) return cp - 0x30; // ዐ → አ
  if (cp >= 0x1340 && cp <= 0x1347) return cp - 0x8; // ፀ → ጸ
  return cp;
}

export function normalizeForSearch(text: string): string {
  const nfc = text.normalize('NFKC');
  let out = '';
  for (const ch of nfc) out += String.fromCodePoint(foldEthiopicChar(ch.codePointAt(0)!));
  return out
    .replace(ETHIOPIC_PUNCT, ' ')
    .normalize('NFD')
    .replace(COMBINING, '')
    .replace(APOSTROPHES, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Latin transliteration folding (e.g. "Qedus" / "kedus"): collapse common alternations. */
export function foldTransliteration(text: string): string {
  return normalizeForSearch(text)
    .replace(/q/g, 'k')
    .replace(/ts|tz/g, 'c')
    .replace(/(.)\1+/g, '$1')
    .replace(/[ey]/g, 'e')
    .replace(/w/g, 'u');
}

export const tokens = (text: string): string[] => normalizeForSearch(text).split(' ').filter(Boolean);

/** Damerau–Levenshtein distance with an early exit above `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, (prev2[j - 2] ?? Infinity) + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2.length = 0;
    prev2.push(...prev);
    prev = cur;
  }
  return prev[b.length]!;
}

export type SearchField = 'title' | 'alt' | 'performer' | 'lyrics' | 'themes' | 'geez' | 'translit' | 'description';
export const FIELD_WEIGHT: Record<SearchField, number> = { title: 10, alt: 8, geez: 7, translit: 7, performer: 5, themes: 4, description: 2, lyrics: 3 };

export interface SearchDoc {
  id: string;
  fields: Partial<Record<SearchField, string[]>>;
}
export interface IndexedDoc {
  id: string;
  fields: Array<{ field: SearchField; tokens: string[]; folded: string[] }>;
}
export interface SearchHit {
  id: string;
  score: number;
  matched: SearchField[];
}

export function buildSearchIndex(docs: SearchDoc[]): IndexedDoc[] {
  return docs.map((d) => ({
    id: d.id,
    fields: (Object.entries(d.fields) as Array<[SearchField, string[]]>).map(([field, values]) => {
      const t = values.flatMap(tokens);
      return { field, tokens: t, folded: t.map(foldTransliteration) };
    }),
  }));
}

function tokenScore(q: string, qFold: string, t: string, f: string): number {
  if (t === q) return 1;
  if (t.startsWith(q)) return 0.85;
  if (q.length >= 3 && t.includes(q)) return 0.6;
  if (qFold === f) return 0.8;
  if (qFold.length >= 3 && f.startsWith(qFold)) return 0.7;
  const tol = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (tol && editDistance(q, t, tol) <= tol) return 0.5;
  return 0;
}

/** Every query token must match some field token (AND semantics); score weights field importance and match quality. */
export function search(index: IndexedDoc[], query: string, limit = 50): SearchHit[] {
  const qTokens = tokens(query);
  if (!qTokens.length) return [];
  const hits: SearchHit[] = [];
  for (const d of index) {
    let total = 0;
    const matched = new Set<SearchField>();
    let ok = true;
    for (const q of qTokens) {
      const qf = foldTransliteration(q);
      let best = 0;
      let bestField: SearchField | null = null;
      for (const f of d.fields)
        for (let i = 0; i < f.tokens.length; i++) {
          const s = tokenScore(q, qf, f.tokens[i]!, f.folded[i]!) * FIELD_WEIGHT[f.field];
          if (s > best) {
            best = s;
            bestField = f.field;
          }
        }
      if (!bestField) {
        ok = false;
        break;
      }
      matched.add(bestField);
      total += best;
    }
    if (ok) hits.push({ id: d.id, score: Math.round(total * 100) / 100, matched: [...matched] });
  }
  return hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
}
