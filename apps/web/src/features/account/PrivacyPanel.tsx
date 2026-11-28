import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader } from '@zema/ui';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';

const OPTIONS = [0, 30, 90, 365] as const;

/** Privacy controls for a signed-in account: retention of imported recordings and full account deletion. */
export function PrivacyPanel() {
  const { t } = useTranslation();
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const [days, setDays] = useState<number>(0);
  const [confirm, setConfirm] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api
      .getPreferences()
      .then((p) => !cancelled && setDays((p as { recording_retention_days?: number | null }).recording_retention_days ?? 0))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  if (!signedIn) return null;
  return (
    <Card aria-labelledby="privacy-title">
      <CardHeader id="privacy-title" title={t('privacy.title')} description={t('privacy.intro')} />
      <div className="space-y-4 text-sm">
        <p>{t('privacy.microphone')}</p>
        <label className="block">
          {t('privacy.retention')}
          <select
            className="field-select mt-1"
            value={days}
            onChange={async (e) => {
              const v = Number(e.target.value);
              setDays(v);
              try {
                await api.updatePreferences({ recording_retention_days: v } as never);
                setState('saved');
              } catch {
                setState('error');
              }
            }}
          >
            {OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o === 0 ? t('privacy.keep') : t('privacy.afterDays', { n: o })}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted">{t('privacy.retentionNote')}</p>
        {state === 'saved' ? <p role="status" className="text-success">{t('privacy.saved')}</p> : null}
        {state === 'error' ? <p role="alert" className="text-danger">{t('privacy.failed')}</p> : null}
        <div className="rounded-lg border border-danger/40 p-3">
          <h3 className="font-medium text-danger">{t('privacy.deleteTitle')}</h3>
          <p className="mt-1 text-xs text-muted">{t('privacy.deleteBody')}</p>
          <label className="mt-2 block">
            {t('privacy.typeToConfirm', { phrase: 'DELETE MY ACCOUNT' })}
            <input className="field-select mt-1 w-full max-w-xs" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          </label>
          <Button
            className="mt-2"
            variant="danger"
            disabled={confirm !== 'DELETE MY ACCOUNT' || state === 'busy'}
            onClick={async () => {
              setState('busy');
              try {
                await api.deleteAccount();
                const st = useProfile.getState();
                st.reset();
                st.set({ devIdentity: null });
                window.location.assign('/');
              } catch {
                setState('error');
              }
            }}
          >
            {t('privacy.deleteButton')}
          </Button>
        </div>
      </div>
    </Card>
  );
}
