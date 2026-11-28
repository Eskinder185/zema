import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, StatusBadge } from '@zema/ui';
import { useProfile } from '../../app/store';
import { AuthError, authConfigured, signIn, signOut, signUp } from './supabase';

/** Email + password sign-in for hosted accounts (Supabase). Shown as "not configured" when the build has no project. */
export function HostedAuthCard() {
  const { t } = useTranslation();
  const identity = useProfile((s) => s.devIdentity);
  const hostedUser = identity?.provider === 'supabase' ? identity : null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!authConfigured())
    return (
      <Card aria-labelledby="hosted">
        <CardHeader id="hosted" title={t('account.hostedAuth')} action={<StatusBadge status="partial">{t('auth.notConfiguredBadge')}</StatusBadge>} />
        <p className="text-sm text-muted">{t('account.hostedAuthPending')}</p>
      </Card>
    );
  return (
    <Card aria-labelledby="hosted">
      <CardHeader id="hosted" title={t('account.hostedAuth')} />
      {hostedUser ? (
        <div className="space-y-3 text-sm">
          <p>{t('auth.signedInAs', { name: hostedUser.displayName })}</p>
          <Button variant="secondary" onClick={() => void signOut()}>
            {t('account.devSignOut')}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage(null);
            try {
              if (mode === 'in') await signIn(email, password);
              else setMessage({ kind: 'ok', text: (await signUp(email, password)) ? t('auth.signedUp') : t('auth.confirmEmail') });
              setPassword('');
            } catch (err) {
              setMessage({ kind: 'error', text: err instanceof AuthError && err.status === 400 ? t('auth.badCredentials') : t('auth.failed') });
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block">
            {t('auth.email')}
            <input type="email" className="field-select mt-1 w-full" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            {t('auth.password')}
            <input type="password" className="field-select mt-1 w-full" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy}>
              {mode === 'in' ? t('auth.signIn') : t('auth.signUp')}
            </Button>
            <button type="button" className="text-sm underline underline-offset-4" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
              {mode === 'in' ? t('auth.createAccount') : t('auth.haveAccount')}
            </button>
          </div>
          {message ? (
            <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'text-danger' : 'text-success'}>
              {message.text}
            </p>
          ) : null}
          <p className="text-xs text-muted">{t('auth.note')}</p>
        </form>
      )}
    </Card>
  );
}
