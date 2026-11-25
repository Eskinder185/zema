/**
 * Deterministic coaching rules: turn measured findings into explanations and
 * targeted practice. Every item cites its evidence; nothing is produced
 * without a measured finding (or a measured insufficient-evidence reason).
 * This layer never claims to assess vocal health, breathing or resonance.
 */
import type { Finding, ScoreInsufficientReason, VocalScoreResult } from './vocal-score';

export const COACHING_RULES_VERSION = 'zema.coaching-rules@1.0.0';

export type PracticeSuggestion =
  | { type: 'start-note-drill'; phraseIndex: number; start: number }
  | { type: 'repeat-phrase'; phraseIndex: number; speed: number }
  | { type: 'sustain-drill'; phraseIndex: number; start: number; end: number }
  | { type: 'listen-then-sing'; phraseIndex: number }
  | { type: 'check-setup'; reason: ScoreInsufficientReason }
  | { type: 'use-headphones' };

export interface CoachingItem {
  id: string;
  /** i18n key under `coach.` */
  messageKey: string;
  params: Record<string, number | string>;
  phraseIndex: number | null;
  start: number | null;
  end: number | null;
  priority: number;
  confidence: number;
  suggestion: PracticeSuggestion;
  evidence: Record<string, number>;
}

function fromFinding(f: Finding): CoachingItem {
  const base = {
    id: `${f.kind}-${f.phraseIndex}-${f.start.toFixed(2)}`,
    phraseIndex: f.phraseIndex,
    start: f.start,
    end: f.end,
    confidence: f.confidence,
    evidence: f.evidence,
  };
  const phrase = f.phraseIndex + 1;
  switch (f.kind) {
    case 'start-low':
    case 'start-high':
      return {
        ...base,
        messageKey: f.kind === 'start-low' ? 'startLow' : 'startHigh',
        params: { phrase, cents: Math.round(f.magnitude) },
        priority: 80 + Math.min(15, f.magnitude / 20),
        suggestion: { type: 'start-note-drill', phraseIndex: f.phraseIndex, start: f.start },
      };
    case 'flat-contour':
      return {
        ...base,
        messageKey: 'flatContour',
        params: { phrase, refCents: Math.round(f.evidence.refSpanCents ?? 0) },
        priority: 90,
        suggestion: { type: 'listen-then-sing', phraseIndex: f.phraseIndex },
      };
    case 'not-sustained':
      return {
        ...base,
        messageKey: 'notSustained',
        params: { phrase, percent: Math.round((f.evidence.heldFraction ?? 0) * 100) },
        priority: 70,
        suggestion: { type: 'sustain-drill', phraseIndex: f.phraseIndex, start: f.start, end: f.end },
      };
    case 'early':
    case 'late':
      return {
        ...base,
        messageKey: f.kind === 'early' ? 'earlyStart' : 'lateStart',
        params: { phrase, ms: Math.round(f.magnitude) },
        priority: 60 + Math.min(20, f.magnitude / 50),
        suggestion: { type: 'repeat-phrase', phraseIndex: f.phraseIndex, speed: 0.85 },
      };
    case 'flat':
    case 'sharp':
      return {
        ...base,
        messageKey: f.kind === 'flat' ? 'flat' : 'sharp',
        params: { phrase, cents: Math.round(f.magnitude) },
        priority: 65 + Math.min(20, f.magnitude / 10),
        suggestion: { type: 'repeat-phrase', phraseIndex: f.phraseIndex, speed: 0.75 },
      };
    case 'incomplete':
      return {
        ...base,
        messageKey: 'incomplete',
        params: { phrase, percent: Math.round((f.evidence.completion ?? 0) * 100) },
        priority: 75 + 20 * f.magnitude,
        suggestion: { type: 'repeat-phrase', phraseIndex: f.phraseIndex, speed: 0.75 },
      };
    case 'unstable':
      return {
        ...base,
        messageKey: 'unstable',
        params: { phrase, cents: Math.round(f.magnitude) },
        priority: 55,
        suggestion: { type: 'sustain-drill', phraseIndex: f.phraseIndex, start: f.start, end: f.end },
      };
  }
}

export function coachingFromScore(result: VocalScoreResult, max = 3): CoachingItem[] {
  if (result.status === 'insufficient-evidence') {
    return result.reasons.map((reason, i) => ({
      id: `insufficient-${reason}`,
      messageKey: `insufficient.${reason}`,
      params: { coverage: Math.round(result.coverage * 100) },
      phraseIndex: null,
      start: null,
      end: null,
      priority: 100 - i,
      confidence: 1,
      suggestion: reason === 'reference-leakage' ? { type: 'use-headphones' } : { type: 'check-setup', reason },
      evidence: { coverage: result.coverage },
    }));
  }
  // One item per phrase+kind, strongest first, then cap.
  const seen = new Set<string>();
  return result.findings
    .map(fromFinding)
    .filter((c) => {
      const key = `${c.messageKey}-${c.phraseIndex}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.priority * b.confidence - a.priority * a.confidence)
    .slice(0, max);
}

export interface AttemptSummary {
  configHash: string;
  overall: number | null;
  createdAt: string;
}

/**
 * Progress between compatible attempts only (same rubric version, tolerance,
 * reference version and transform → same configHash). Returns null when there
 * is no earlier compatible scored attempt — never an invented baseline.
 */
export function compareCompatible(current: AttemptSummary, history: AttemptSummary[]): { previous: number; current: number; delta: number; attempts: number } | null {
  if (current.overall === null) return null;
  const compatible = history.filter((h) => h.configHash === current.configHash && h.overall !== null && h.createdAt < current.createdAt);
  if (!compatible.length) return null;
  const previous = compatible.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]!.overall!;
  return { previous, current: current.overall, delta: Math.round((current.overall - previous) * 10) / 10, attempts: compatible.length + 1 };
}
