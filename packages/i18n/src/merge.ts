type Obj = Record<string, unknown>;

/** Deep-merges translation trees (later sources win; arrays are replaced). */
export function mergeTranslations<A extends Obj, B extends Obj>(a: A, b: B): A & B {
  const out: Obj = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k];
    out[k] =
      prev && typeof prev === 'object' && !Array.isArray(prev) && v && typeof v === 'object' && !Array.isArray(v)
        ? mergeTranslations(prev as Obj, v as Obj)
        : v;
  }
  return out as A & B;
}
