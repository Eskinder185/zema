import { LogIn, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeResponse, MetaResponse } from '@zema/contracts';
import { Button, Card, CardHeader, StatusBadge } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile, usePreferences } from '../app/store';
import { api, useApiStatus } from '../lib/api';
import { AccountExtras } from '../features/account/AccountExtras';
import { PageHeader } from '../layout/PageHeader';

function randomSubject(): string {
  return globalThis.crypto?.randomUUID?.() ?? `dev-${Math.random().toString(36).slice(2)}`;
}

export default function AccountPage() {
  const { t } = useTranslation();
  const route = routeById('account');
  const { status } = useApiStatus();
  const devIdentity = useProfile((s) => s.devIdentity);
  const setProfile = useProfile((s) => s.set);
  const prefs = usePreferences();
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const online = status === 'online' || status === 'degraded';

  useEffect(() => {
    if (!online) return;
    void api.meta().then(setMeta).catch(() => setMeta(null));
  }, [online]);

  useEffect(() => {
    if (!online || !devIdentity) return;
    let cancelled = false;
    (async () => {
      try {
        const user = await api.me();
        // Persist local preferences server-side to exercise the database path.
        await api.updatePreferences({
          language: prefs.language,
          theme: prefs.theme,
          reduced_motion: prefs.reducedMotion,
          high_contrast: prefs.highContrast,
          large_text: prefs.largeText,
        });
        if (!cancelled) {
          setMe(user);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [online, devIdentity, prefs.language, prefs.theme, prefs.reducedMotion, prefs.highContrast, prefs.largeText]);

  const devAllowed = meta?.auth.dev_enabled === true;
  const signedIn = online && devIdentity ? me : null;

  return (
    <>
      <PageHeader title={t('account.title')} status={route.status} phase={route.phase} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card aria-labelledby="guest">
          <CardHeader
            id="guest"
            title={signedIn ? t('account.signedInAs', { name: signedIn.display_name ?? signedIn.id }) : t('account.guestTitle')}
            description={t('account.guestBody')}
          />
          {meta ? (
            <p className="text-sm text-muted">
              {t('account.environment')}: <span className="font-mono">{meta.environment}</span> · v{meta.version}
            </p>
          ) : null}
          {!online && status !== 'checking' ? <p className="text-sm text-muted">{t('account.apiUnavailable')}</p> : null}
        </Card>

        <Card aria-labelledby="hosted">
          <CardHeader
            id="hosted"
            title={t('account.hostedAuth')}
            action={<StatusBadge status="planned">{t('common.plannedPhase', { phase: 5 })}</StatusBadge>}
          />
          <p className="text-sm text-muted">{t('account.hostedAuthPending')}</p>
        </Card>

        {devAllowed ? (
          <Card aria-labelledby="dev">
            <CardHeader id="dev" title={t('account.devAuth')} description={t('account.devAuthBody')} />
            {devIdentity ? (
              <Button variant="secondary" onClick={() => setProfile({ devIdentity: null })}>
                <LogOut aria-hidden="true" className="size-4" />
                {t('account.devSignOut')}
              </Button>
            ) : (
              <Button onClick={() => setProfile({ devIdentity: { subject: randomSubject(), displayName: 'Local Developer' } })}>
                <LogIn aria-hidden="true" className="size-4" />
                {t('account.devSignIn')}
              </Button>
            )}
            {error ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            ) : null}
          </Card>
        ) : null}
        <AccountExtras />
      </div>
    </>
  );
}
