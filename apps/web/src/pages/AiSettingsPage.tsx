import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@zema/contracts';
import type { AiConfigRead } from '@zema/contracts';
import { parseModelList, sanitizeModelOutput, validateAiEndpoint } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { api } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

type Mode = 'off' | 'local' | 'server';

export default function AiSettingsPage() {
  const { t } = useTranslation();
  const route = routeById('aiSettings');
  const ai = useProfile((s) => s.ai);
  const consent = useProfile((s) => s.aiConsent);
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const set = useProfile((s) => s.set);
  const [localUrl, setLocalUrl] = useState(ai.localEndpoint ?? 'http://localhost:11434/v1');
  const [serverUrl, setServerUrl] = useState('https://');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState(ai.localModel ?? '');
  const [config, setConfig] = useState<AiConfigRead | null>(null);
  const [step, setStep] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api
      .aiConfig()
      .then((c) => {
        if (cancelled) return;
        setConfig(c);
        if (c.configured) {
          setServerUrl(c.base_url ?? 'https://');
          if (ai.mode === 'server') setModel(c.model ?? '');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, ai.mode]);

  const setMode = (mode: Mode) => {
    set({ ai: { ...ai, mode } });
    setStep(null);
    setModels([]);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setStep(null);
    try {
      await fn();
    } catch (e) {
      const detail = e instanceof ApiError && e.body && typeof (e.body as { detail?: unknown }).detail === 'string' ? (e.body as { detail: string }).detail : '';
      setStep({ kind: 'error', text: detail || t('ai.failed') });
    } finally {
      setBusy(false);
    }
  };

  const localCheck = validateAiEndpoint(localUrl, { allowLocal: true });
  const serverCheck = validateAiEndpoint(serverUrl, { allowLocal: false });

  const discoverLocal = () =>
    run(async () => {
      if (!localCheck.ok) throw new Error('bad');
      const res = await fetch(`${localUrl.replace(/\/$/, '')}/models`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(String(res.status));
      const list = parseModelList(await res.json());
      setModels(list);
      setStep({ kind: list.length ? 'ok' : 'info', text: list.length ? t('ai.found', { n: list.length }) : t('ai.noneFound') });
    });
  const testLocal = () =>
    run(async () => {
      const res = await fetch(`${localUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Reply with the single word OK.' }] }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
      const c = j.choices?.[0]?.message?.content;
      if (typeof c !== 'string') throw new Error('shape');
      sanitizeModelOutput(c);
      setStep({ kind: 'ok', text: t('ai.testOk') });
    });
  const saveLocal = () => {
    set({ ai: { localEndpoint: localUrl, localModel: model || null, mode: 'local' } });
    setStep({ kind: 'ok', text: t('ai.saved') });
  };

  const saveServer = () =>
    run(async () => {
      const saved = await api.saveAiConfig({ kind: 'openai-compatible', base_url: serverUrl, model: model || null, ...(apiKey ? { api_key: apiKey } : {}) });
      setApiKey('');
      setConfig(saved);
      set({ ai: { ...ai, mode: 'server' } });
      setStep({ kind: 'ok', text: t('ai.saved') });
    });
  const discoverServer = () =>
    run(async () => {
      if (!config?.configured) await api.saveAiConfig({ kind: 'openai-compatible', base_url: serverUrl, model: null, ...(apiKey ? { api_key: apiKey } : {}) }).then(setConfig);
      const list = (await api.aiModels()).models;
      setModels(list);
      setStep({ kind: list.length ? 'ok' : 'info', text: list.length ? t('ai.found', { n: list.length }) : t('ai.noneFound') });
    });
  const testServer = () =>
    run(async () => {
      await api.saveAiConfig({ kind: 'openai-compatible', base_url: serverUrl, model: model || null });
      const r = await api.aiTest();
      setStep({ kind: 'ok', text: t('ai.testOkMs', { ms: r.latency_ms }) });
    });

  return (
    <>
      <PageHeader title={t('nav.aiSettings')} description={t('ai.intro')} status={route.status} />
      <div className="space-y-6">
        <Card aria-labelledby="ai-mode">
          <CardHeader id="ai-mode" title={t('ai.modeTitle')} action={<StatusBadge status={ai.mode === 'off' ? 'available' : 'partial'}>{t(`ai.modes.${ai.mode}`)}</StatusBadge>} />
          <fieldset className="space-y-2 text-sm">
            <legend className="sr-only">{t('ai.modeTitle')}</legend>
            {(['off', 'local', 'server'] as const).map((m) => (
              <div key={m} className="flex items-start gap-2">
                <input id={`ai-mode-${m}`} aria-describedby={`ai-mode-note-${m}`} type="radio" name="ai-mode" checked={ai.mode === m} onChange={() => setMode(m)} disabled={m === 'server' && !signedIn} />
                <div>
                  <label htmlFor={`ai-mode-${m}`} className="font-medium">
                    {t(`ai.modes.${m}`)}
                  </label>
                  <p id={`ai-mode-note-${m}`} className="text-xs text-muted">
                    {t(`ai.modeNotes.${m}`)}
                  </p>
                </div>
              </div>
            ))}
          </fieldset>
          <p className="mt-3 text-sm" data-testid="ai-works-without">{t('ai.worksWithout')}</p>
        </Card>

        {ai.mode === 'local' ? (
          <Card aria-labelledby="ai-local">
            <CardHeader id="ai-local" title={t('ai.localTitle')} description={t('ai.localNote')} />
            <ol className="space-y-4 text-sm">
              <li>
                <label>
                  1. {t('ai.endpoint')}
                  <input className="field-select mt-1 w-full max-w-lg" value={localUrl} onChange={(e) => setLocalUrl(e.target.value)} inputMode="url" autoComplete="off" />
                </label>
                {!localCheck.ok ? <p role="alert" className="text-xs text-danger">{t(`ai.endpointErrors.${localCheck.reason ?? 'invalid-url'}`)}</p> : null}
              </li>
              <li>
                2. <Button size="sm" variant="secondary" disabled={busy || !localCheck.ok} onClick={() => void discoverLocal()}>{t('ai.discover')}</Button>
              </li>
              <li>
                <label htmlFor="ai-model-1">
                  3. {t('ai.model')}
                </label>
                {models.length ? (
                    <select id="ai-model-1" className="field-select mt-1 block" value={model} onChange={(e) => setModel(e.target.value)}>
                      <option value="">{t('ai.chooseModel')}</option>
                      {models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input id="ai-model-1" className="field-select mt-1" value={model} onChange={(e) => setModel(e.target.value)} placeholder={t('ai.typeModel')} />
                  )}
              
              </li>
              <li className="flex flex-wrap gap-2">
                4. <Button size="sm" variant="secondary" disabled={busy || !localCheck.ok || !model} onClick={() => void testLocal()}>{t('ai.test')}</Button>
                5. <Button size="sm" disabled={!localCheck.ok || !model} onClick={saveLocal}>{t('ai.save')}</Button>
              </li>
            </ol>
          </Card>
        ) : null}

        {ai.mode === 'server' ? (
          <Card aria-labelledby="ai-server">
            <CardHeader id="ai-server" title={t('ai.serverTitle')} description={t('ai.serverNote')} />
            <ol className="space-y-4 text-sm">
              <li>
                <label>
                  1. {t('ai.endpoint')}
                  <input className="field-select mt-1 w-full max-w-lg" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} inputMode="url" autoComplete="off" />
                </label>
                {!serverCheck.ok ? <p role="alert" className="text-xs text-danger">{t(`ai.endpointErrors.${serverCheck.reason ?? 'invalid-url'}`)}</p> : null}
              </li>
              <li>
                <label>
                  2. {t('ai.apiKey')}
                  <input type="password" className="field-select mt-1 w-full max-w-lg" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" placeholder={config?.has_key ? t('ai.keyStored', { hint: config.key_hint ?? '••••' }) : ''} />
                </label>
                <span className="block text-xs text-muted">{t('ai.keyNote')}</span>
              </li>
              <li>
                3. <Button size="sm" variant="secondary" disabled={busy || !serverCheck.ok} onClick={() => void discoverServer()}>{t('ai.discover')}</Button>
              </li>
              <li>
                <label htmlFor="ai-model-2">
                  4. {t('ai.model')}
                </label>
                {models.length ? (
                    <select id="ai-model-2" className="field-select mt-1 block" value={model} onChange={(e) => setModel(e.target.value)}>
                      <option value="">{t('ai.chooseModel')}</option>
                      {models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input id="ai-model-2" className="field-select mt-1" value={model} onChange={(e) => setModel(e.target.value)} placeholder={t('ai.typeModel')} />
                  )}
              
              </li>
              <li className="flex flex-wrap gap-2">
                5. <Button size="sm" variant="secondary" disabled={busy || !serverCheck.ok || !model} onClick={() => void testServer()}>{t('ai.test')}</Button>
                6. <Button size="sm" disabled={busy || !serverCheck.ok || !model} onClick={() => void saveServer()}>{t('ai.save')}</Button>
                {config?.configured ? (
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void run(async () => { await api.deleteAiConfig(); setConfig({ configured: false, has_key: false }); setModels([]); setStep({ kind: 'ok', text: t('ai.removed') }); })}>
                    {t('ai.remove')}
                  </Button>
                ) : null}
              </li>
            </ol>
          </Card>
        ) : null}

        {step ? (
          <p role={step.kind === 'error' ? 'alert' : 'status'} className={step.kind === 'error' ? 'text-sm text-danger' : step.kind === 'ok' ? 'text-sm text-success' : 'text-sm text-muted'} data-testid="ai-step-status">
            {step.text}
          </p>
        ) : null}

        <Card aria-labelledby="ai-consent">
          <CardHeader id="ai-consent" title={t('ai.consentTitle')} description={t('ai.consentNote')} />
          <ul className="space-y-3 text-sm">
            <li className="flex items-start gap-2">
              <input id="ai-consent-findings" aria-describedby="ai-consent-findings-note" type="checkbox" checked={consent.shareMeasuredFindings} onChange={(e) => set({ aiConsent: { ...consent, shareMeasuredFindings: e.target.checked } })} />
              <div>
                <label htmlFor="ai-consent-findings" className="font-medium">
                  {t('ai.consent.findings')}
                </label>
                <p id="ai-consent-findings-note" className="text-xs text-muted">
                  {t('ai.consent.findingsNote')}
                </p>
              </div>
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted">{t('ai.neverSent')}</p>
        </Card>
      </div>
    </>
  );
}
