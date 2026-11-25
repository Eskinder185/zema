/**
 * Voice Discovery analysis. Separates OBSERVED range (lowest/highest pitch
 * actually held for ≥ 250 ms with good confidence) from a COMFORTABLE working
 * range (observed range minus a safety margin, anchored on easy notes).
 * Voice-type suggestions are provisional candidates only.
 */
import { hzToMidi } from './pitch';
import { estimateVocalRange } from './vocal-range';
import type { PitchSample, VoiceType } from './vocal-range';

export type AssessmentTask = 'speaking' | 'hum' | 'sustain' | 'descend' | 'ascend' | 'match' | 'melody';

export interface TaskCapture {
  task: AssessmentTask;
  frames: PitchSample[];
  /** For match/melody tasks: the played targets on the same timeline. */
  targets?: Array<{ start: number; end: number; hz: number }>;
}

export interface VoiceAssessment {
  algorithm: { id: 'zema.voice-assessment'; version: '1.0.0' };
  completedTasks: AssessmentTask[];
  speakingMidi: number | null;
  observedLowMidi: number | null;
  observedHighMidi: number | null;
  comfortableLowMidi: number | null;
  comfortableHighMidi: number | null;
  /** Mean standard deviation (cents) of sustained notes. */
  stabilityCents: number | null;
  /** Median absolute pitch-matching error (cents) after settling. */
  matchingErrorCents: number | null;
  /** Median absolute starting-note error (cents) in the first 200 ms. */
  startingErrorCents: number | null;
  /** Share of melodic steps sung in the right direction. */
  directionAgreement: number | null;
  confidence: 'insufficient' | 'low' | 'moderate';
  provisionalVoiceTypes: Array<{ type: VoiceType; fit: number }>;
  notes: string[];
}

const conf = 0.8;
const toMidi = (hz: number) => hzToMidi(hz);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** Held notes: runs of confident frames staying within ±50 cents for ≥ minSeconds. */
export function heldNotes(frames: PitchSample[], minSeconds = 0.25): number[] {
  const v = frames.filter((f) => f.voiced && f.frequencyHz && f.confidence >= conf).map((f) => ({ t: f.time, m: toMidi(f.frequencyHz!) }));
  const out: number[] = [];
  let i = 0;
  while (i < v.length) {
    let j = i;
    const ref = v[i]!.m;
    while (j + 1 < v.length && Math.abs(v[j + 1]!.m - ref) <= 0.5 && v[j + 1]!.t - v[j]!.t < 0.06) j++;
    if (v[j]!.t - v[i]!.t >= minSeconds) out.push(median(v.slice(i, j + 1).map((x) => x.m)));
    i = j + 1;
  }
  return out;
}

function stability(frames: PitchSample[]): number | null {
  const v = frames.filter((f) => f.voiced && f.frequencyHz && f.confidence >= conf).map((f) => 1200 * Math.log2(f.frequencyHz! / 440));
  if (v.length < 30) return null;
  const core = v.slice(Math.floor(v.length * 0.15), Math.ceil(v.length * 0.85));
  const mu = core.reduce((a, b) => a + b, 0) / core.length;
  return Math.sqrt(core.reduce((a, b) => a + (b - mu) ** 2, 0) / core.length);
}

function matching(capture: TaskCapture): { errors: number[]; starts: number[] } {
  const errors: number[] = [];
  const starts: number[] = [];
  const targets = capture.targets ?? [];
  targets.forEach((target, k) => {
    const limit = Math.min(target.end + 1.5, targets[k + 1]?.start ?? Infinity);
    const inTarget = capture.frames.filter((f) => f.time >= target.start && f.time < limit && f.voiced && f.frequencyHz && f.confidence >= conf);
    if (inTarget.length < 10) return;
    const onset = inTarget[0]!.time;
    const cents = (f: PitchSample) => {
      const c = 1200 * Math.log2(f.frequencyHz! / target.hz);
      return c - 1200 * Math.round(c / 1200); // octave-invariant: any octave counts
    };
    const head = inTarget.filter((f) => f.time < onset + 0.2).map(cents);
    const settled = inTarget.filter((f) => f.time >= onset + 0.3).map(cents);
    if (head.length >= 3) starts.push(Math.abs(median(head)));
    if (settled.length >= 5) errors.push(Math.abs(median(settled)));
  });
  return { errors, starts };
}

function direction(capture: TaskCapture): number | null {
  const t = capture.targets ?? [];
  if (t.length < 2) return null;
  const sung = t.map((target) => {
    const f = capture.frames.filter((x) => x.time >= target.start && x.time <= target.end + 0.3 && x.voiced && x.frequencyHz && x.confidence >= conf);
    return f.length >= 5 ? median(f.map((x) => toMidi(x.frequencyHz!))) : null;
  });
  let agree = 0;
  let total = 0;
  for (let i = 1; i < t.length; i++) {
    const a = sung[i - 1];
    const b = sung[i];
    if (a == null || b == null) continue;
    const ref = Math.sign(t[i]!.hz - t[i - 1]!.hz);
    if (ref === 0) continue;
    total++;
    if (Math.sign(b - a) === ref && Math.abs(b - a) >= 0.5) agree++;
  }
  return total ? agree / total : null;
}

export function analyseVoiceAssessment(captures: TaskCapture[]): VoiceAssessment {
  const notes: string[] = [];
  const by = (task: AssessmentTask) => captures.filter((c) => c.task === task);
  const completed = [...new Set(captures.filter((c) => c.frames.some((f) => f.voiced)).map((c) => c.task))];

  const speakingFrames = [...by('speaking'), ...by('hum')].flatMap((c) => c.frames).filter((f) => f.voiced && f.frequencyHz && f.confidence >= conf);
  const speakingMidi = speakingFrames.length >= 20 ? median(speakingFrames.map((f) => toMidi(f.frequencyHz!))) : null;

  const allHeld = captures.flatMap((c) => heldNotes(c.frames));
  const observedLow = allHeld.length ? Math.min(...allHeld) : null;
  const observedHigh = allHeld.length ? Math.max(...allHeld) : null;
  if (!by('descend').length || !by('ascend').length) notes.push('range-tasks-incomplete');

  let comfortableLow: number | null = null;
  let comfortableHigh: number | null = null;
  if (observedLow !== null && observedHigh !== null) {
    const span = observedHigh - observedLow;
    const lowMargin = span >= 10 ? 2 : span >= 5 ? 1 : 0;
    const highMargin = span >= 10 ? 3 : span >= 5 ? 1 : 0;
    comfortableLow = observedLow + lowMargin;
    comfortableHigh = observedHigh - highMargin;
    const anchors = [speakingMidi, ...by('sustain').flatMap((c) => heldNotes(c.frames))].filter((x): x is number => x !== null);
    for (const a of anchors) {
      comfortableLow = Math.min(comfortableLow, a);
      comfortableHigh = Math.max(comfortableHigh, a);
    }
    if (span < 7) notes.push('narrow-observed-range');
  }

  const stabilities = by('sustain').map((c) => stability(c.frames)).filter((x): x is number => x !== null);
  const m = [...by('match'), ...by('melody')].map(matching);
  const matchErrors = m.flatMap((x) => x.errors);
  const startErrors = m.flatMap((x) => x.starts);
  const dirs = by('melody').map(direction).filter((x): x is number => x !== null);

  const allFrames = captures.flatMap((c) => c.frames);
  const hop = 0.0107;
  const range = estimateVocalRange(allFrames, hop);
  const provisional = range.status === 'estimated' ? range.candidates : [];

  let confidence: VoiceAssessment['confidence'] = 'insufficient';
  if (observedLow !== null && observedHigh !== null && observedHigh - observedLow >= 5) {
    confidence = observedHigh - observedLow >= 12 && completed.length >= 5 && matchErrors.length >= 2 ? 'moderate' : 'low';
  }
  if (confidence === 'insufficient') notes.push('insufficient-evidence');

  return {
    algorithm: { id: 'zema.voice-assessment', version: '1.0.0' },
    completedTasks: completed,
    speakingMidi,
    observedLowMidi: observedLow === null ? null : Math.round(observedLow * 10) / 10,
    observedHighMidi: observedHigh === null ? null : Math.round(observedHigh * 10) / 10,
    comfortableLowMidi: comfortableLow === null ? null : Math.round(comfortableLow),
    comfortableHighMidi: comfortableHigh === null ? null : Math.round(comfortableHigh),
    stabilityCents: stabilities.length ? stabilities.reduce((a, b) => a + b, 0) / stabilities.length : null,
    matchingErrorCents: matchErrors.length ? median(matchErrors) : null,
    startingErrorCents: startErrors.length ? median(startErrors) : null,
    directionAgreement: dirs.length ? dirs.reduce((a, b) => a + b, 0) / dirs.length : null,
    confidence,
    provisionalVoiceTypes: confidence === 'insufficient' ? [] : provisional,
    notes,
  };
}
