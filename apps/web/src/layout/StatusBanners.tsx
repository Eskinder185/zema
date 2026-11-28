import { CloudOff, KeyRound, RefreshCw, UserX } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@zema/ui';
import { useProfile } from '../app/store';
import { useSync } from '../features/sync/useSync';
import { usePwa } from '../pwa/pwa';

/** Offline / update / shared-device notices. They explain what still works; none of them blocks practice. */
export function StatusBanners() {
  const { t } = useTranslation();
  const { online, pending, foreignData, status } = useSync();
  const { state: pwa, applyUpdate } = usePwa();
  const subject = useProfile((s) => s.devIdentity?.subject ?? null);
  const set = useProfile((s) => s.set);
  const reset = useProfile((s) => s.reset);
  return (
    <div className="space-y-px">
      {!online ? (
        <div role="status" className="flex items-start gap-2 border-b border-warning/40 bg-warning-soft px-4 py-2 text-sm text-warning lg:px-10" data-testid="offline-banner">
          <CloudOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>
            {t('pwa.offlineBanner')}
            {pending ? ` ${t('pwa.pending', { n: pending })}` : ''}
          </p>
        </div>
      ) : null}
      {online && subject && pending > 0 && status !== 'syncing' ? (
        <div role="status" className="border-b border-border bg-surface-2 px-4 py-1.5 text-xs text-muted lg:px-10" data-testid="pending-banner">
          {t('pwa.pending', { n: pending })}
        </div>
      ) : null}
      {online && subject && status === 'expired' ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-warning/40 bg-warning-soft px-4 py-2 text-sm text-warning lg:px-10" data-testid="session-expired-banner">
          <KeyRound aria-hidden="true" className="size-4" />
          <span>{t('pwa.sessionExpired')}</span>
          <Link to="/account" className="font-medium underline underline-offset-4">
            {t('pwa.signInAgain')}
          </Link>
        </div>
      ) : null}
      {pwa.updateReady ? (
        <div role="status" className="flex flex-wrap items-center gap-3 border-b border-border bg-accent-soft px-4 py-2 text-sm lg:px-10">
          <RefreshCw aria-hidden="true" className="size-4" />
          <span>{t('pwa.updateReady')}</span>
          <Button size="sm" variant="secondary" onClick={() => void applyUpdate()}>
            {t('pwa.updateNow')}
          </Button>
        </div>
      ) : null}
      {foreignData ? (
        <div role="alertdialog" aria-labelledby="foreign-title" className="border-b border-danger/40 bg-danger-soft px-4 py-3 text-sm lg:px-10" data-testid="foreign-data-banner">
          <p id="foreign-title" className="flex items-center gap-2 font-medium">
            <UserX aria-hidden="true" className="size-4" />
            {t('pwa.foreignTitle')}
          </p>
          <p className="mt-1">{t('pwa.foreignBody')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                // Remove the other account's learner data from this device, keep display preferences, adopt the current account.
                const prefs = useProfile.getState().devIdentity;
                reset();
                set({ devIdentity: prefs, sync: { version: 0, dirty: false, lastSyncedAt: null, ownerSubject: prefs?.subject ?? null } });
              }}
            >
              {t('pwa.foreignRemove')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => set({ devIdentity: null })}>
              {t('pwa.foreignSignOut')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
