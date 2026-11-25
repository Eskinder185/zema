/**
 * Reference melody model (schema `zema.reference-melody/1`).
 *
 * A melody is a CONTINUOUS contour (Hz per frame, null = silence) plus
 * annotations. It is never quantised to equal temperament. Edits are stored as
 * an ordered list of operations applied non-destructively on top of the
 * automatically extracted base contour, so every version is reproducible.
 */

export const MELODY_SCHEMA = 'zema.reference-melody/1';

export type RegionKind = 'phrase' | 'ornament' | 'flexible-timing' | 'silence';

export interface MelodyRegion {
  id: string;
  kind: RegionKind;
  start: number;
  end: number;
  /** Optional per-region pitch tolerance override (cents). */
  toleranceCents?: number;
  label?: string;
}

export interface LyricLine {
  id: string;
  start: number;
  end: number;
  /** BCP-47-ish language key: am, gez, en, am-Latn (transliteration), … */
  text: Record<string, string>;
}

export interface ReferenceMelody {
  schema: typeof MELODY_SCHEMA;
  /** Seconds between contour frames. */
  hop: number;
  /** Contour in Hz (null = unvoiced/silence). Index i ↔ time i × hop. */
  hz: Array<number | null>;
  /** Per-frame confidence 0..1 from the extractor (1 for authored melodies). */
  confidence: number[];
  regions: MelodyRegion[];
  lyrics: LyricLine[];
  /** Provenance. */
  source: { kind: 'extracted' | 'authored' | 'synthesized'; algorithm?: string; analysisId?: string };
}

export type MelodyOp =
  | { op: 'shift-cents'; start: number; end: number; cents: number }
  | { op: 'octave'; start: number; end: number; octaves: number }
  | { op: 'silence'; start: number; end: number }
  | { op: 'set-flat'; start: number; end: number; hz: number }
  | { op: 'restore'; start: number; end: number }
  | { op: 'add-region'; region: MelodyRegion }
  | { op: 'update-region'; id: string; patch: Partial<Omit<MelodyRegion, 'id'>> }
  | { op: 'remove-region'; id: string }
  | { op: 'set-lyric'; line: LyricLine }
  | { op: 'remove-lyric'; id: string };

const idx = (m: Pick<ReferenceMelody, 'hop' | 'hz'>, t: number) => Math.max(0, Math.min(m.hz.length, Math.round(t / m.hop)));

export function melodyDuration(m: Pick<ReferenceMelody, 'hop' | 'hz'>): number {
  return m.hz.length * m.hop;
}

/** Applies operations in order to a copy of `base`. `base` is never mutated. */
export function applyMelodyOps(base: ReferenceMelody, ops: MelodyOp[]): ReferenceMelody {
  const m: ReferenceMelody = {
    ...base,
    hz: base.hz.slice(),
    confidence: base.confidence.slice(),
    regions: base.regions.map((r) => ({ ...r })),
    lyrics: base.lyrics.map((l) => ({ ...l, text: { ...l.text } })),
  };
  for (const o of ops) {
    switch (o.op) {
      case 'shift-cents':
      case 'octave': {
        const factor = o.op === 'octave' ? 2 ** o.octaves : 2 ** (o.cents / 1200);
        for (let i = idx(m, o.start); i < idx(m, o.end); i++) if (m.hz[i] != null) m.hz[i] = m.hz[i]! * factor;
        break;
      }
      case 'silence':
        for (let i = idx(m, o.start); i < idx(m, o.end); i++) m.hz[i] = null;
        break;
      case 'set-flat':
        for (let i = idx(m, o.start); i < idx(m, o.end); i++) {
          m.hz[i] = o.hz;
          m.confidence[i] = 1;
        }
        break;
      case 'restore':
        for (let i = idx(m, o.start); i < idx(m, o.end); i++) {
          m.hz[i] = base.hz[i] ?? null;
          m.confidence[i] = base.confidence[i] ?? 0;
        }
        break;
      case 'add-region':
        m.regions = [...m.regions.filter((r) => r.id !== o.region.id), { ...o.region }].sort((a, b) => a.start - b.start);
        break;
      case 'update-region':
        m.regions = m.regions.map((r) => (r.id === o.id ? { ...r, ...o.patch } : r)).sort((a, b) => a.start - b.start);
        break;
      case 'remove-region':
        m.regions = m.regions.filter((r) => r.id !== o.id);
        break;
      case 'set-lyric':
        m.lyrics = [...m.lyrics.filter((l) => l.id !== o.line.id), { ...o.line, text: { ...o.line.text } }].sort((a, b) => a.start - b.start);
        break;
      case 'remove-lyric':
        m.lyrics = m.lyrics.filter((l) => l.id !== o.id);
        break;
    }
  }
  return m;
}

/** Undo/redo history over an operation list (the editor's state model). */
export class EditHistory {
  private done: MelodyOp[];
  private undone: MelodyOp[] = [];
  constructor(initial: MelodyOp[] = []) {
    this.done = [...initial];
  }
  get ops(): MelodyOp[] {
    return [...this.done];
  }
  get canUndo(): boolean {
    return this.done.length > 0;
  }
  get canRedo(): boolean {
    return this.undone.length > 0;
  }
  push(op: MelodyOp): void {
    this.done.push(op);
    this.undone = [];
  }
  undo(): MelodyOp | undefined {
    const op = this.done.pop();
    if (op) this.undone.push(op);
    return op;
  }
  redo(): MelodyOp | undefined {
    const op = this.undone.pop();
    if (op) this.done.push(op);
    return op;
  }
}

export interface MelodyTransform {
  /** Pitch transposition in semitones (may be fractional). */
  semitones: number;
  /** Playback speed factor (1 = original; 0.75 = slower). Times scale by 1/speed. */
  speed: number;
}

/**
 * The single transformation used for audio rendering, visual targets and
 * scoring: hz × 2^(s/12), time ÷ speed.
 */
export function transformMelody(m: ReferenceMelody, t: MelodyTransform): ReferenceMelody {
  const f = 2 ** (t.semitones / 12);
  const k = 1 / t.speed;
  return {
    ...m,
    hop: m.hop * k,
    hz: m.hz.map((v) => (v == null ? null : v * f)),
    regions: m.regions.map((r) => ({ ...r, start: r.start * k, end: r.end * k })),
    lyrics: m.lyrics.map((l) => ({ ...l, start: l.start * k, end: l.end * k })),
  };
}

export function hzAt(m: Pick<ReferenceMelody, 'hop' | 'hz'>, t: number): number | null {
  const i = Math.floor(t / m.hop);
  return i >= 0 && i < m.hz.length ? m.hz[i]! : null;
}

/** Phrases: explicit phrase regions, else voiced runs separated by ≥ minGap seconds of silence. */
export function phrasesOf(m: ReferenceMelody, minGap = 0.3, minLength = 0.25): Array<{ start: number; end: number }> {
  const explicit = m.regions.filter((r) => r.kind === 'phrase');
  if (explicit.length) return explicit.map((r) => ({ start: r.start, end: r.end }));
  const out: Array<{ start: number; end: number }> = [];
  let start = -1;
  let lastVoiced = -1;
  for (let i = 0; i < m.hz.length; i++) {
    if (m.hz[i] != null) {
      if (start < 0) start = i;
      else if ((i - lastVoiced) * m.hop >= minGap) {
        if ((lastVoiced - start + 1) * m.hop >= minLength) out.push({ start: start * m.hop, end: (lastVoiced + 1) * m.hop });
        start = i;
      }
      lastVoiced = i;
    }
  }
  if (start >= 0 && (lastVoiced - start + 1) * m.hop >= minLength) out.push({ start: start * m.hop, end: (lastVoiced + 1) * m.hop });
  return out;
}

/** Builds a melody from a note list (authored exercises and synthesized guides). */
export function melodyFromNotes(
  notes: Array<{ start: number; duration: number; hz: number | null }>,
  hop = 0.01,
  kind: ReferenceMelody['source']['kind'] = 'authored',
): ReferenceMelody {
  const end = notes.reduce((mx, n) => Math.max(mx, n.start + n.duration), 0);
  const len = Math.ceil(end / hop);
  const hz: Array<number | null> = new Array(len).fill(null);
  for (const n of notes) {
    for (let i = Math.round(n.start / hop); i < Math.round((n.start + n.duration) / hop) && i < len; i++) hz[i] = n.hz;
  }
  return { schema: MELODY_SCHEMA, hop, hz, confidence: hz.map((v) => (v == null ? 0 : 1)), regions: [], lyrics: [], source: { kind } };
}

/** Median pitch (Hz) of the voiced frames — used for range adaptation. */
export function melodyRange(m: Pick<ReferenceMelody, 'hz'>): { lowHz: number; highHz: number; medianHz: number } | null {
  const v = m.hz.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const p = (q: number) => v[Math.min(v.length - 1, Math.floor(q * v.length))]!;
  return { lowHz: p(0.05), highHz: p(0.95), medianHz: p(0.5) };
}

/**
 * Suggests a transposition (whole semitones) that places the melody's robust
 * range inside the learner's comfortable range, minimising the shift.
 * Returns null when no comfortable range is known or the melody is wider than it.
 */
export function suggestTransposition(
  m: Pick<ReferenceMelody, 'hz'>,
  comfortable: { lowMidi: number; highMidi: number } | null,
  maxShift = 12,
): { semitones: number; fits: boolean } | null {
  const r = melodyRange(m);
  if (!r || !comfortable) return null;
  const lo = 69 + 12 * Math.log2(r.lowHz / 440);
  const hi = 69 + 12 * Math.log2(r.highHz / 440);
  let best: { semitones: number; fits: boolean; cost: number } | null = null;
  for (let s = -maxShift; s <= maxShift; s++) {
    const overflow = Math.max(0, comfortable.lowMidi - (lo + s)) + Math.max(0, hi + s - comfortable.highMidi);
    const cost = overflow * 100 + Math.abs(s);
    if (!best || cost < best.cost) best = { semitones: s, fits: overflow === 0, cost };
  }
  return best ? { semitones: best.semitones, fits: best.fits } : null;
}

/** Shifts a melody later in time by `offset` seconds (prepends silence). */
export function shiftMelody(m: ReferenceMelody, offset: number): ReferenceMelody {
  const pad = Math.max(0, Math.round(offset / m.hop));
  return {
    ...m,
    hz: [...new Array<null>(pad).fill(null), ...m.hz],
    confidence: [...new Array<number>(pad).fill(0), ...m.confidence],
    regions: m.regions.map((r) => ({ ...r, start: r.start + pad * m.hop, end: r.end + pad * m.hop })),
    lyrics: m.lyrics.map((l) => ({ ...l, start: l.start + pad * m.hop, end: l.end + pad * m.hop })),
  };
}
