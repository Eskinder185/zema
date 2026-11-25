export const DEFAULT_A4_HZ = 440;
const NOTE_NAMES_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;

export function hzToMidi(hz: number, a4 = DEFAULT_A4_HZ): number {
  if (!(hz > 0)) throw new RangeError(`Frequency must be positive, got ${hz}`);
  return 69 + 12 * Math.log2(hz / a4);
}

export function midiToHz(midi: number, a4 = DEFAULT_A4_HZ): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

/** Signed distance from `referenceHz` to `hz` in cents. */
export function centsBetween(hz: number, referenceHz: number): number {
  if (!(hz > 0) || !(referenceHz > 0)) throw new RangeError('Frequencies must be positive');
  return 1200 * Math.log2(hz / referenceHz);
}

/** Folds a cents deviation into [-600, 600) — used for octave-invariant comparison. */
export function foldCents(cents: number): number {
  return ((((cents + 600) % 1200) + 1200) % 1200) - 600;
}

export interface NoteInfo {
  midi: number;
  name: string;
  octave: number;
  /** Scientific pitch label, e.g. "A4". */
  label: string;
}

export function midiToNote(midi: number): NoteInfo {
  const m = Math.round(midi);
  const name = NOTE_NAMES_SHARP[((m % 12) + 12) % 12]!;
  const octave = Math.floor(m / 12) - 1;
  return { midi: m, name, octave, label: `${name}${octave}` };
}

export interface NearestNote extends NoteInfo {
  /** Deviation from the nearest equal-tempered note, in cents (−50..+50). */
  cents: number;
  frequencyHz: number;
}

export function nearestNote(hz: number, a4 = DEFAULT_A4_HZ): NearestNote {
  const midiFloat = hzToMidi(hz, a4);
  const note = midiToNote(midiFloat);
  return { ...note, cents: (midiFloat - note.midi) * 100, frequencyHz: hz };
}
