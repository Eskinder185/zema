import { Download, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader } from '@zema/ui';
import { useProfile } from '../../app/store';
import { appCacheInfo, clearAppCache, usePwa } from '../../pwa/pwa';
import { clearOutbox } from '../sync/outbox';
import { requestSync, useSyncInfo } from '../sync/useSync';

const mb = (n: number | null) => (n === null ? '?' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`);

function countSamples(): Promise<number> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('zema-samples', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('samples');
      req.onsuccess = () => {
        const db = req.result;
        const c = db.transaction('samples').objectStore('samples').count();
        c.onsuccess = () => {
          db.close();
          resolve(c.result);
        };
        c.onerror = () => resolve(0);
      };
      req.onerror = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

/** What works offline, how much space the app uses, and controls to delete cached files and local data. */
export function OfflineStoragePanel() {
  const { t } = useTranslation();
  const { state: pwa, install } = usePwa();
  const sync = useSyncInfo();
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const profile = useProfile();
  const [info, setInfo] = useState<{ entries: number; usage: number | null; quota: number | null } | null>(null);
  const [samples, setSamples] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void appCacheInfo().then((i) => !cancelled && setInfo(i));
    void countSamples().then((n) => !cancelled && setSamples(n));
    return () => {
      cancelled = true;
    };
  }, [tick]);
  const deleteAll = async () => {
    if (!window.confirm(t('pwa.deleteConfirm'))) return;
    const keep = profile.devIdentity;
    profile.reset();
    profile.set({ devIdentity: keep, sync: { version: 0, dirty: false, lastSyncedAt: null, ownerSubject: keep?.subject ?? null } });
    clearOutbox();
    await new Promise<void>((resolve) => {
      try {
        const r = indexedDB.deleteDatabase('zema-samples');
        r.onsuccess = r.onerror = r.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
    setMessage(t('pwa.deleted'));
    setTick((x) => x + 1);
  };
  return (
    <Card aria-labelledby="offline-title" className="lg:col-span-2">
      <CardHeader id="offline-title" title={t('pwa.title')} description={t('pwa.intro')} />
      <div className="grid gap-5 text-sm md:grid-cols-2">
        <div className="space-y-2">
          <p data-testid="pwa-status">{!pwa.supported ? t('pwa.status.unsupported') : pwa.offlineReady ? t('pwa.status.ready') : t('pwa.status.notReady')}</p>
          {pwa.standalone ? <p className="text-muted">{t('pwa.installed')}</p> : null}
          {pwa.installable ? (
            <Button size="sm" variant="secondary" onClick={() => void install()}>
              <Download aria-hidden="true" className="size-4" />
              {t('pwa.install')}
            </Button>
          ) : null}
          <p className="text-muted" data-testid="pwa-usage">{info && info.usage !== null ? t('pwa.usage', { used: mb(info.usage), quota: mb(info.quota) }) : t('pwa.usageUnknown')}</p>
          {info && info.entries ? <p className="text-muted">{t('pwa.cacheEntries', { n: info.entries })}</p> : null}
          <Button size="sm" variant="ghost" onClick={async () => { await clearAppCache(); setMessage(t('pwa.cacheCleared')); setTick((x) => x + 1); }}>
            <Trash2 aria-hidden="true" className="size-4" />
            {t('pwa.clearCache')}
          </Button>
        </div>
        <div className="space-y-2">
          <p><strong className="font-medium">{t('pwa.worksOffline')}:</strong> <span className="text-muted">{t('pwa.worksOfflineList')}</span></p>
          <p><strong className="font-medium">{t('pwa.needsNetwork')}:</strong> <span className="text-muted">{t('pwa.needsNetworkList')}</span></p>
        </div>
        <div className="space-y-2 md:col-span-2">
          <h3 className="font-medium">{t('pwa.localData')}</h3>
          <p className="text-muted" data-testid="pwa-local">{t('pwa.localSummary', { attempts: profile.attempts.length, lyrics: Object.keys(profile.lyrics).length, patterns: profile.customPatterns.length, profiles: profile.tuningProfiles.length, samples })}</p>
          <p data-testid="sync-status">{t(`pwa.syncStatus.${sync.status}`)} {sync.pending ? t('pwa.pending', { n: sync.pending }) : ''}</p>
          <div className="flex flex-wrap gap-2">
            {signedIn ? (
              <Button size="sm" variant="secondary" onClick={requestSync}>
                {t('pwa.syncNow')}
              </Button>
            ) : null}
            <Button size="sm" variant="danger" onClick={() => void deleteAll()}>
              <Trash2 aria-hidden="true" className="size-4" />
              {t('pwa.deleteAll')}
            </Button>
          </div>
          {message ? <p role="status" className="text-success">{message}</p> : null}
        </div>
      </div>
    </Card>
  );
}
