/**
 * Timed, multilingual lyrics model with review history. Original source text is preserved: edits append to
 * `history` and never overwrite `original`. Nothing here "corrects" religious text automatically.
 */
export const LYRICS_SCHEMA = 'zema.lyrics/1';
export const MAX_LINES = 2000;
export const MAX_LINE_CHARS = 2000;

export type SectionKind = 'verse' | 'chorus' | 'refrain' | 'intro' | 'other';
export interface TimedLyricLine {
  id: string;
  /** Seconds, or null when not yet aligned. */
  start: number | null;
  end: number | null;
  /** Current text (may differ from `original` after a reviewed edit). */
  text: string;
  /** Text exactly as first entered/imported. Never modified. */
  original: string;
  section?: { kind: SectionKind; index?: number; /** Marks this line as a repetition of the line with this id. */ repeatOf?: string };
  /** Parallel translations / transliteration keyed by BCP-47-ish tag (am, gez, en, am-Latn, …). */
  translations?: Record<string, string>;
}
export interface HistoryEntry {
  at: string;
  by: string;
  action: 'import' | 'create' | 'edit-text' | 'retime' | 'translate' | 'review' | 'asr-suggestion-applied';
  lineId?: string;
  before?: string;
  after?: string;
  note?: string;
}
export interface LyricsDoc {
  schema: typeof LYRICS_SCHEMA;
  id: string;
  /** Language/script of the main text, e.g. am, gez, en. */
  language: string;
  lines: TimedLyricLine[];
  source: { description: string; rights?: string };
  review: { status: 'unreviewed' | 'in-review' | 'reviewed'; history: HistoryEntry[] };
}

/** Control characters (except tab/newline/CR) and bidirectional overrides are never accepted in text. */
export function isUnsafeCodePoint(c: number): boolean {
  return (
    c <= 0x08 ||
    c === 0x0b ||
    c === 0x0c ||
    (c >= 0x0e && c <= 0x1f) ||
    c === 0x7f ||
    (c >= 0x202a && c <= 0x202e) ||
    (c >= 0x2066 && c <= 0x2069) ||
    c === 0x200e ||
    c === 0x200f
  );
}
export const hasUnsafeChars = (s: string): boolean => [...s].some((ch) => isUnsafeCodePoint(ch.codePointAt(0)!));
export const stripUnsafeChars = (s: string): string => [...s].filter((ch) => !isUnsafeCodePoint(ch.codePointAt(0)!)).join('');

export function sanitizeText(s: string): string {
  if (hasUnsafeChars(s)) throw new Error('Text contains control or bidirectional override characters');
  return s.normalize('NFC');
}

export function newLyrics(id: string, language: string, texts: string[], by: string, source = 'entered by the user'): LyricsDoc {
  const at = new Date().toISOString();
  const lines = texts.slice(0, MAX_LINES).map((t, i): TimedLyricLine => ({ id: `l${i + 1}`, start: null, end: null, text: sanitizeText(t), original: sanitizeText(t) }));
  return { schema: LYRICS_SCHEMA, id, language, lines, source: { description: source }, review: { status: 'unreviewed', history: [{ at, by, action: 'create', note: `${lines.length} lines` }] } };
}

export function validateLyrics(doc: LyricsDoc, durationSec?: number): string[] {
  const errors: string[] = [];
  if (doc.schema !== LYRICS_SCHEMA) errors.push('unknown schema');
  if (doc.lines.length > MAX_LINES) errors.push('too many lines');
  const ids = new Set<string>();
  let last = -Infinity;
  for (const l of doc.lines) {
    if (ids.has(l.id)) errors.push(`duplicate line id ${l.id}`);
    ids.add(l.id);
    if (l.text.length > MAX_LINE_CHARS) errors.push(`${l.id}: line too long`);
    try {
      sanitizeText(l.text);
    } catch {
      errors.push(`${l.id}: unsafe characters`);
    }
    if (l.start !== null) {
      if (!Number.isFinite(l.start) || l.start < 0) errors.push(`${l.id}: invalid start`);
      if (durationSec !== undefined && l.start > durationSec) errors.push(`${l.id}: start beyond the recording`);
      if (l.start < last) errors.push(`${l.id}: start earlier than the previous aligned line`);
      if (l.end !== null && l.end < l.start) errors.push(`${l.id}: end before start`);
      last = l.start;
    }
    if (l.section?.repeatOf && !doc.lines.some((x) => x.id === l.section!.repeatOf)) errors.push(`${l.id}: repeatOf refers to a missing line`);
  }
  return errors;
}

const clone = (d: LyricsDoc): LyricsDoc => structuredClone(d);
const log = (d: LyricsDoc, e: Omit<HistoryEntry, 'at'>): void => {
  d.review.history.push({ at: new Date().toISOString(), ...e });
};

/** Edits go through here so history is always kept; returns a new document (undo = keep the old one). */
export function editLineText(doc: LyricsDoc, lineId: string, text: string, by: string, note?: string): LyricsDoc {
  const d = clone(doc);
  const l = d.lines.find((x) => x.id === lineId);
  if (!l) throw new Error('Unknown line');
  const next = sanitizeText(text);
  if (next === l.text) return d;
  log(d, { action: 'edit-text', lineId, before: l.text, after: next, note, by });
  l.text = next;
  d.review.status = 'unreviewed';
  return d;
}

export function setTranslation(doc: LyricsDoc, lineId: string, lang: string, text: string, by: string): LyricsDoc {
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) throw new Error('Invalid language tag');
  const d = clone(doc);
  const l = d.lines.find((x) => x.id === lineId);
  if (!l) throw new Error('Unknown line');
  l.translations = { ...l.translations, [lang]: sanitizeText(text) };
  log(d, { action: 'translate', lineId, after: l.translations[lang], by, note: lang });
  return d;
}

export function setLineTime(doc: LyricsDoc, lineId: string, start: number | null, end: number | null, by: string): LyricsDoc {
  const d = clone(doc);
  const l = d.lines.find((x) => x.id === lineId);
  if (!l) throw new Error('Unknown line');
  log(d, { action: 'retime', lineId, before: `${l.start}-${l.end}`, after: `${start}-${end}`, by });
  l.start = start;
  l.end = end;
  return d;
}

/** Shift every aligned line from `fromIndex` onward by `deltaSec` (clamped at 0). */
export function shiftTimestamps(doc: LyricsDoc, deltaSec: number, fromIndex: number, by: string): LyricsDoc {
  const d = clone(doc);
  d.lines.forEach((l, i) => {
    if (i < fromIndex) return;
    if (l.start !== null) l.start = Math.max(0, Math.round((l.start + deltaSec) * 1000) / 1000);
    if (l.end !== null) l.end = Math.max(0, Math.round((l.end + deltaSec) * 1000) / 1000);
  });
  log(d, { action: 'retime', note: `shift ${deltaSec}s from line ${fromIndex + 1}`, by });
  return d;
}

/** Fill missing end times from the next line's start (display only). */
export function withEnds(lines: TimedLyricLine[], durationSec: number): TimedLyricLine[] {
  return lines.map((l, i) => {
    if (l.start === null || l.end !== null) return l;
    const next = lines.slice(i + 1).find((x) => x.start !== null);
    return { ...l, end: next?.start ?? durationSec };
  });
}

/** Index of the line active at time `t`, or -1 (before the first aligned line / in a gap). */
export function activeLineIndex(lines: TimedLyricLine[], t: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.start === null) continue;
    if (l.start <= t) idx = i;
    else break;
  }
  if (idx >= 0) {
    const l = lines[idx]!;
    if (l.end !== null && t >= l.end) return -1;
  }
  return idx;
}

/**
 * Chorus handling: a line may repeat another via `section.repeatOf`; when a repeat has no text of its own it
 * displays the referenced line's text while keeping its own timing. Returns display lines.
 */
export function resolveRepeats(lines: TimedLyricLine[]): TimedLyricLine[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  return lines.map((l) => {
    const ref = l.section?.repeatOf ? byId.get(l.section.repeatOf) : undefined;
    return ref && !l.text.trim() ? { ...l, text: ref.text, translations: { ...ref.translations, ...l.translations } } : l;
  });
}

/** Group lines into sections for verse organisation. */
export function groupSections(lines: TimedLyricLine[]): Array<{ kind: SectionKind; index: number | null; lines: TimedLyricLine[] }> {
  const out: Array<{ kind: SectionKind; index: number | null; lines: TimedLyricLine[] }> = [];
  for (const l of lines) {
    const kind = l.section?.kind ?? 'other';
    const index = l.section?.index ?? null;
    const last = out.at(-1);
    if (last && last.kind === kind && last.index === index) last.lines.push(l);
    else out.push({ kind, index, lines: [l] });
  }
  return out;
}

// ---- Timed-text formats -------------------------------------------------------------------------------------

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
function stamp(sec: number, sep: ',' | '.', hours: boolean): string {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${hours || h ? pad(h) + ':' : ''}${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

export function toLrc(doc: LyricsDoc): string {
  return doc.lines
    .filter((l) => l.start !== null)
    .map((l) => {
      const m = Math.floor(l.start! / 60);
      const s = l.start! - m * 60;
      return `[${pad(m)}:${s.toFixed(2).padStart(5, '0')}]${l.text}`;
    })
    .join('\n');
}
export function toSrt(doc: LyricsDoc, durationSec = 0): string {
  const lines = withEnds(doc.lines, durationSec).filter((l) => l.start !== null);
  return lines.map((l, i) => `${i + 1}\n${stamp(l.start!, ',', true)} --> ${stamp(l.end ?? l.start! + 3, ',', true)}\n${l.text}\n`).join('\n');
}
export function toVtt(doc: LyricsDoc, durationSec = 0): string {
  const lines = withEnds(doc.lines, durationSec).filter((l) => l.start !== null);
  return `WEBVTT\n\n${lines.map((l, i) => `${i + 1}\n${stamp(l.start!, '.', true)} --> ${stamp(l.end ?? l.start! + 3, '.', true)}\n${l.text}\n`).join('\n')}`;
}

function toDoc(id: string, language: string, rows: Array<{ start: number; end: number | null; text: string }>, by: string, format: string): LyricsDoc {
  if (rows.length > MAX_LINES) throw new Error('Too many lines');
  const doc = newLyrics(id, language, rows.map((r) => r.text), by, `imported from ${format}`);
  doc.lines.forEach((l, i) => {
    l.start = rows[i]!.start;
    l.end = rows[i]!.end;
  });
  doc.review.history[0] = { ...doc.review.history[0]!, action: 'import', note: `${rows.length} lines from ${format}` };
  return doc;
}

export function parseLrc(id: string, language: string, src: string, by = 'import'): LyricsDoc {
  const rows: Array<{ start: number; end: number | null; text: string }> = [];
  for (const raw of src.split(/\r?\n/)) {
    const m = /^\s*\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\](.*)$/.exec(raw);
    if (!m) continue; // metadata tags ([ar:...]) and blanks are ignored, never executed
    const frac = m[3] ? Number(`0.${m[3]}`) : 0;
    rows.push({ start: Number(m[1]) * 60 + Number(m[2]) + frac, end: null, text: m[4]!.trim() });
  }
  rows.sort((a, b) => a.start - b.start);
  return toDoc(id, language, rows, by, 'LRC');
}

const TIME = /(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})/;
function parseCues(src: string): Array<{ start: number; end: number | null; text: string }> {
  const rows: Array<{ start: number; end: number | null; text: string }> = [];
  const blocks = src.replace(/\r/g, '').split(/\n{2,}/);
  const toSec = (m: RegExpExecArray) => Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  for (const b of blocks) {
    const lines = b.split('\n').filter((x) => x.length);
    const i = lines.findIndex((x) => x.includes('-->'));
    if (i < 0) continue;
    const [a, c] = lines[i]!.split('-->');
    const ma = TIME.exec(a ?? '');
    const mc = TIME.exec(c ?? '');
    if (!ma) continue;
    rows.push({ start: toSec(ma), end: mc ? toSec(mc) : null, text: lines.slice(i + 1).join(' ').replace(/<[^>]*>/g, '').trim() });
  }
  return rows;
}
export const parseSrt = (id: string, language: string, src: string, by = 'import') => toDoc(id, language, parseCues(src), by, 'SRT');
export const parseVtt = (id: string, language: string, src: string, by = 'import') => toDoc(id, language, parseCues(src.replace(/^WEBVTT[^\n]*\n/, '')), by, 'WebVTT');

/** Rough auto-alignment SUGGESTION: spread unaligned lines evenly. Always labelled a suggestion; never applied silently. */
export function suggestEvenAlignment(lines: TimedLyricLine[], durationSec: number): Array<{ id: string; start: number }> {
  const n = lines.length;
  return lines.map((l, i) => ({ id: l.id, start: Math.round(((i * durationSec) / Math.max(1, n)) * 100) / 100 }));
}

export function applySuggestions(doc: LyricsDoc, suggestions: Array<{ id: string; start: number }>, by: string): LyricsDoc {
  const d = clone(doc);
  for (const s of suggestions) {
    const l = d.lines.find((x) => x.id === s.id);
    if (l) {
      l.start = s.start;
      l.end = null;
    }
  }
  log(d, { action: 'asr-suggestion-applied', by, note: `${suggestions.length} suggested timestamps accepted by the user (text unchanged)` });
  return d;
}

export function markReviewed(doc: LyricsDoc, by: string, note?: string): LyricsDoc {
  const d = clone(doc);
  d.review.status = 'reviewed';
  log(d, { action: 'review', by, note });
  return d;
}

/** Inserts a new empty-timed line after `afterIndex` (-1 = at the start). Logged in the history. */
export function insertLine(doc: LyricsDoc, afterIndex: number, text: string, by: string): LyricsDoc {
  const d = clone(doc);
  if (d.lines.length >= MAX_LINES) throw new Error('Too many lines');
  const used = new Set(d.lines.map((l) => l.id));
  let n = d.lines.length + 1;
  while (used.has(`l${n}`)) n += 1;
  const safe = sanitizeText(text);
  d.lines.splice(afterIndex + 1, 0, { id: `l${n}`, start: null, end: null, text: safe, original: safe });
  log(d, { action: 'edit-text', lineId: `l${n}`, after: safe, by, note: 'line added' });
  return d;
}

/** Removes a line (and any repetition markers that referred to it). The removal is kept in the history with its text. */
export function removeLine(doc: LyricsDoc, lineId: string, by: string): LyricsDoc {
  const d = clone(doc);
  const l = d.lines.find((x) => x.id === lineId);
  if (!l) throw new Error('Unknown line');
  log(d, { action: 'edit-text', lineId, before: l.text, by, note: 'line removed' });
  d.lines = d.lines.filter((x) => x.id !== lineId).map((x) => (x.section?.repeatOf === lineId ? { ...x, section: { ...x.section, repeatOf: undefined } } : x));
  return d;
}

export function setSection(doc: LyricsDoc, lineId: string, section: TimedLyricLine['section'], by: string): LyricsDoc {
  const d = clone(doc);
  const l = d.lines.find((x) => x.id === lineId);
  if (!l) throw new Error('Unknown line');
  l.section = section;
  log(d, { action: 'edit-text', lineId, by, note: 'section changed' });
  return d;
}
