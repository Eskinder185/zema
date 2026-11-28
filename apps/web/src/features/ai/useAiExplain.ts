import { useState } from 'react';
import { buildExplainPrompt, sanitizeModelOutput, validateAiEndpoint } from '@zema/music-engine';
import type { CoachAdvice } from '@zema/music-engine';
import { useTranslation } from 'react-i18next';
import { usePreferences, useProfile } from '../../app/store';
import { api } from '../../lib/api';

export type ExplainState = { status: 'idle' } | { status: 'loading' } | { status: 'done'; text: string } | { status: 'unavailable'; reason: string };

/**
 * Optional AI wording for measured advice. Deterministic advice is always shown; this only adds a plain-language
 * paraphrase when the learner has enabled a provider and consented. Failure never affects anything else.
 */
export function useAiExplain() {
  const { i18n } = useTranslation();
  const ai = useProfile((s) => s.ai);
  const consent = useProfile((s) => s.aiConsent);
  const level = usePreferences((s) => s.detailMode);
  const [state, setState] = useState<ExplainState>({ status: 'idle' });
  const available = ai.mode !== 'off' && consent.shareMeasuredFindings;
  const explain = async (advice: CoachAdvice[]) => {
    if (!available) return;
    setState({ status: 'loading' });
    try {
      const prompt = buildExplainPrompt(advice, consent, { language: i18n.language === 'am' ? 'am' : 'en', level });
      let raw: string;
      if (ai.mode === 'server') raw = (await api.aiComplete(prompt.system, prompt.user)).text;
      else {
        const endpoint = ai.localEndpoint;
        if (!endpoint || !validateAiEndpoint(endpoint, { allowLocal: true }).ok || !ai.localModel) throw new Error('not-configured');
        const res = await fetch(`${endpoint.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: ai.localModel, max_tokens: 300, temperature: 0.2, messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }] }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) throw new Error(`http-${res.status}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
        const content = json.choices?.[0]?.message?.content;
        if (typeof content !== 'string') throw new Error('shape');
        raw = content;
      }
      setState({ status: 'done', text: sanitizeModelOutput(raw).text });
    } catch (e) {
      setState({ status: 'unavailable', reason: e instanceof Error ? e.message : 'error' });
    }
  };
  return { available, state, explain, reset: () => setState({ status: 'idle' }) };
}
