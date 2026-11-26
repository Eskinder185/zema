/**
 * Shared instrument event model (kebero, tsenatsil, begena, krar).
 *
 * Content provenance is explicit: everything shipped in ZEMA Phase 3 is a
 * `generic-technique` exercise — original practice material that makes NO
 * claim to be traditional Ethiopian Orthodox repertoire, stroke vocabulary or
 * liturgical practice. `traditional-reviewed` content may only come through the
 * instructor import workflow after review.
 */

export type InstrumentId = 'kebero' | 'tsenatsil' | 'begena' | 'krar';
export type Provenance = 'generic-technique' | 'traditional-reviewed' | 'unverified-draft';

export interface ExpectedEvent {
  id: string;
  /** Seconds from the start of the pattern (already scaled by tempo). */
  time: number;
  /** Event class, e.g. 'left' | 'right' | 'shake' | 'string' | 'strum' | 'mute'. */
  type: string;
  accent?: boolean;
  /** String number (begena/krar). */
  string?: number;
  /** Other event types that are acceptable (instructor-defined). */
  alternatives?: string[];
  /** Flexible traditional timing: tolerance is widened and excluded from timing statistics. */
  flexible?: boolean;
}

export interface DetectedEvent {
  /** Seconds on the same timeline as the expected events (latency compensated). */
  time: number;
  strength: number;
  type?: string;
  typeConfidence?: number;
  pitchHz?: number | null;
  pitchConfidence?: number;
  /** Input source: audio detection or a virtual (tap/click/key) input. */
  source: 'microphone' | 'virtual' | 'midi';
}

export interface RhythmPatternDef {
  id: string;
  instrument: InstrumentId;
  level: 1 | 2 | 3;
  provenance: Provenance;
  bpm: number;
  beatsPerBar: number;
  /** Grid steps per beat (1 = quarter notes, 2 = eighths, 3 = triplets, 4 = sixteenths). */
  grid: number;
  /** Whitespace-separated tokens; see parsePatternSteps. */
  steps: string;
  /** i18n key suffix describing the technique focus. */
  focus: string;
  /** Source registry ids backing any claim made by this pattern (empty for generic exercises). */
  sources?: string[];
  /** Instructor review state; generic exercises are `not-required`. */
  review?: 'not-required' | 'pending' | 'reviewed';
}

/** Token → event type. Upper case = accented. Strings 1-10 and `S` strum / `M` muted strum for strings. */
const TOKEN_TYPE: Record<string, { type: string; accent: boolean }> = {
  l: { type: 'left', accent: false },
  L: { type: 'left', accent: true },
  r: { type: 'right', accent: false },
  R: { type: 'right', accent: true },
  x: { type: 'shake', accent: false },
  X: { type: 'shake', accent: true },
  s: { type: 'strum', accent: false },
  S: { type: 'strum', accent: true },
  m: { type: 'mute', accent: false },
  M: { type: 'mute', accent: true },
};

export interface ParsedStep {
  index: number;
  beat: number;
  type: string;
  accent: boolean;
  string?: number;
}

/** Parses a step string. `.` is a rest. Digits (1–10, optionally prefixed `^` for accent) pluck that string. */
export function parsePatternSteps(steps: string, grid: number): ParsedStep[] {
  const out: ParsedStep[] = [];
  steps.trim().split(/\s+/).forEach((tok, index) => {
    if (tok === '.' || tok === '') return;
    const beat = index / grid;
    const stringMatch = /^(\^?)(\d{1,2})$/.exec(tok);
    if (stringMatch) {
      const n = Number(stringMatch[2]);
      if (n < 1 || n > 10) throw new RangeError(`Invalid string number in token "${tok}"`);
      out.push({ index, beat, type: 'string', accent: stringMatch[1] === '^', string: n });
      return;
    }
    const t = TOKEN_TYPE[tok];
    if (!t) throw new RangeError(`Unknown pattern token "${tok}"`);
    out.push({ index, beat, ...t });
  });
  return out;
}

export function patternSteps(def: RhythmPatternDef): number {
  return def.steps.trim().split(/\s+/).length;
}

/** Duration of one pass in beats. */
export function patternBeats(def: RhythmPatternDef): number {
  return patternSteps(def) / def.grid;
}

export interface BuiltPattern {
  def: RhythmPatternDef;
  bpm: number;
  beatSeconds: number;
  events: ExpectedEvent[];
  /** Seconds for one pass. */
  duration: number;
  /** Metronome beat times (seconds), accenting bar starts at index % beatsPerBar === 0. */
  beats: number[];
}

/** Builds timed expected events at a tempo scale (1 = nominal, 0.5 = half speed). `repeats` loops the pattern. */
export function buildPattern(def: RhythmPatternDef, speed = 1, repeats = 1, bpmOverride?: number): BuiltPattern {
  const bpm = (bpmOverride ?? def.bpm) * speed;
  const beatSeconds = 60 / bpm;
  const parsed = parsePatternSteps(def.steps, def.grid);
  const passBeats = patternBeats(def);
  const events: ExpectedEvent[] = [];
  for (let r = 0; r < repeats; r++) {
    for (const s of parsed) {
      events.push({
        id: `${def.id}:${r}:${s.index}`,
        time: (r * passBeats + s.beat) * beatSeconds,
        type: s.type,
        accent: s.accent,
        string: s.string,
      });
    }
  }
  const total = passBeats * repeats;
  return {
    def,
    bpm,
    beatSeconds,
    events,
    duration: total * beatSeconds,
    beats: Array.from({ length: Math.ceil(total) }, (_, i) => i * beatSeconds),
  };
}

/** Compact human preview of a pattern, e.g. "L l r l". */
export function patternPreview(def: RhythmPatternDef, maxTokens = 12): string {
  const toks = def.steps.trim().split(/\s+/);
  return toks.slice(0, maxTokens).join(' ') + (toks.length > maxTokens ? ' …' : '');
}

/** Validates and normalises a pattern imported from an instructor package. */
export function validatePatternDef(value: unknown): RhythmPatternDef {
  const v = value as Partial<RhythmPatternDef> | null;
  if (!v || typeof v !== 'object') throw new TypeError('Pattern must be an object');
  const instruments: InstrumentId[] = ['kebero', 'tsenatsil', 'begena', 'krar'];
  if (!v.id || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(v.id)) throw new RangeError('Invalid pattern id');
  if (!v.instrument || !instruments.includes(v.instrument)) throw new RangeError('Invalid instrument');
  if (!v.steps || typeof v.steps !== 'string' || v.steps.length > 2000) throw new RangeError('Invalid steps');
  if (!Number.isFinite(v.bpm) || v.bpm! < 20 || v.bpm! > 240) throw new RangeError('bpm must be 20–240');
  if (![1, 2, 3, 4].includes(v.grid as number)) throw new RangeError('grid must be 1–4');
  if (!Number.isInteger(v.beatsPerBar) || v.beatsPerBar! < 1 || v.beatsPerBar! > 12) throw new RangeError('beatsPerBar must be 1–12');
  if (![1, 2, 3].includes(v.level as number)) throw new RangeError('level must be 1–3');
  const parsed = parsePatternSteps(v.steps, v.grid!); // throws on bad tokens
  if (!parsed.length) throw new RangeError('Pattern has no events');
  // Imported content can never claim to be reviewed traditional repertoire.
  return {
    id: v.id,
    instrument: v.instrument,
    level: v.level as 1 | 2 | 3,
    provenance: v.provenance === 'traditional-reviewed' ? 'unverified-draft' : (v.provenance ?? 'unverified-draft'),
    bpm: v.bpm!,
    beatsPerBar: v.beatsPerBar!,
    grid: v.grid!,
    steps: v.steps.trim().replace(/\s+/g, ' '),
    focus: typeof v.focus === 'string' ? v.focus.slice(0, 64) : 'custom',
    sources: Array.isArray(v.sources) ? v.sources.filter((s): s is string => typeof s === 'string').slice(0, 10) : [],
    review: 'pending',
  };
}
