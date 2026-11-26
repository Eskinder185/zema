/**
 * Deterministic coaching for instrument practice. Every message cites measured
 * evidence from an `EventScore`; nothing is said about hand direction, wrist
 * angle, finger or string identity beyond what the input actually observed.
 */
import type { EventScore } from './matching';

export type InstrumentSuggestion =
  | { type: 'slow-down'; speed: number }
  | { type: 'pulse-only' }
  | { type: 'isolate-pattern' }
  | { type: 'check-tuning' }
  | { type: 'check-setup' }
  | { type: 'use-timing-only' }
  | { type: 'accent-focus' };

export interface InstrumentCoachItem {
  id: string;
  /** i18n key under `icoach.` */
  messageKey: string;
  params: Record<string, number | string>;
  suggestion: InstrumentSuggestion;
  priority: number;
  confidence: number;
  evidence: Record<string, number>;
  start: number | null;
  end: number | null;
}

export const INSTRUMENT_COACHING_VERSION = 'zema.instrument-coaching@1.0.0';

export function coachInstrument(score: EventScore, max = 3): InstrumentCoachItem[] {
  if (score.status === 'insufficient-evidence') {
    return score.reasons.map((r, i) => ({
      id: `insufficient-${r}`,
      messageKey: `insufficient.${r}`,
      params: { recall: Math.round(score.recall * 100) },
      suggestion: r === 'low-recall' ? { type: 'slow-down', speed: 0.75 } : { type: 'check-setup' },
      priority: 100 - i,
      confidence: 1,
      evidence: { recall: score.recall, precision: score.precision },
      start: null,
      end: null,
    }));
  }
  const items: InstrumentCoachItem[] = [];
  for (const f of score.findings) {
    const base = { id: `${f.kind}-${f.start.toFixed(2)}`, confidence: f.confidence, evidence: f.evidence, start: f.end > 0 ? f.start : null, end: f.end > 0 ? f.end : null };
    switch (f.kind) {
      case 'early':
      case 'late':
        items.push({ ...base, messageKey: f.kind === 'early' ? 'early' : 'late', params: { ms: Math.round(f.magnitude) }, suggestion: { type: 'slow-down', speed: 0.8 }, priority: 80 });
        break;
      case 'missed':
        items.push({ ...base, messageKey: 'missed', params: { missed: Number(f.evidence.missed), expected: Number(f.evidence.expected) }, suggestion: { type: 'isolate-pattern' }, priority: 85 });
        break;
      case 'extra':
        items.push({ ...base, messageKey: 'extra', params: { extra: Number(f.evidence.extra) }, suggestion: { type: 'check-setup' }, priority: 60 });
        break;
      case 'speeding-up':
      case 'slowing-down':
        items.push({ ...base, messageKey: f.kind === 'speeding-up' ? 'speedingUp' : 'slowingDown', params: { percent: Math.round(f.magnitude) }, suggestion: { type: 'pulse-only' }, priority: 70 });
        break;
      case 'accent-flat':
        items.push({ ...base, messageKey: 'accentFlat', params: {}, suggestion: { type: 'accent-focus' }, priority: 50 });
        break;
      case 'wrong-type':
        items.push({ ...base, messageKey: 'wrongType', params: { percent: Math.round(f.magnitude * 100) }, suggestion: { type: 'isolate-pattern' }, priority: 55 });
        break;
      case 'out-of-tune':
        items.push({ ...base, messageKey: 'outOfTune', params: { percent: Math.round(f.magnitude * 100) }, suggestion: { type: 'check-tuning' }, priority: 90 });
        break;
    }
  }
  return items.sort((a, b) => b.priority * b.confidence - a.priority * a.confidence).slice(0, max);
}

export interface InstrumentAttempt {
  configHash: string;
  overall: number | null;
  createdAt: string;
}

/**
 * Competency: "completed" when the learner has at least `needed` scored attempts under the SAME
 * configuration reaching `threshold`. Manual completion remains available in the UI for learners whose
 * microphone cannot be assessed — progress is never blocked by recognition limits.
 */
export function competencyMet(attempts: InstrumentAttempt[], threshold = 70, needed = 1): boolean {
  const byConfig = new Map<string, number>();
  for (const a of attempts) if (a.overall !== null && a.overall >= threshold) byConfig.set(a.configHash, (byConfig.get(a.configHash) ?? 0) + 1);
  return [...byConfig.values()].some((n) => n >= needed);
}
