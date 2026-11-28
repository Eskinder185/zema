import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, StatusBadge } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { hasAnyRole, useMe } from '../features/account/useMe';
import { api } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

interface Ops {
  time: string;
  alerts: string[];
  thresholds: Record<string, number>;
  api: { uptime_s: number; requests: number; server_errors: number; error_rate: number; auth_failures: number; rate_limited: number; latency_p95_ms: number | null; top_routes: Array<{ route: string; count: number; mean_ms: number }> };
  database: { ok: boolean; latency_ms: number };
  queue: { by_status: Record<string, number>; oldest_queued_s: number; failed_24h: number };
  workers: Array<{ worker: string; seen_s_ago: number; info: Record<string, unknown> }>;
  storage: { ok: boolean; backend: string };
  accounts: number;
}

/** Administrator-only operational status. It contains counts, ages and timings — never personal content. */
export default function OperationsPage() {
  const { t } = useTranslation();
  const route = routeById('operations');
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const { loaded, roles } = useMe();
  const admin = hasAnyRole(roles, 'admin') && roles.includes('admin');
  const [ops, setOps] = useState<Ops | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!signedIn || !admin) return;
    let cancelled = false;
    const load = () =>
      api
        .opsStatus()
        .then((o) => !cancelled && (setOps(o as unknown as Ops), setFailed(false)))
        .catch(() => !cancelled && setFailed(true));
    void load();
    const id = setInterval(load, 15_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [signedIn, admin]);
  if (!signedIn || (loaded && !admin))
    return (
      <>
        <PageHeader title={t('nav.operations')} description={t('ops.intro')} status={route.status} />
        <Card aria-labelledby="ops-gate">
          <h2 id="ops-gate" className="font-display text-lg font-semibold" data-testid="ops-gate">{t('ops.adminOnly')}</h2>
        </Card>
      </>
    );
  return (
    <>
      <PageHeader title={t('nav.operations')} description={t('ops.intro')} status={route.status} />
      {failed ? <p role="alert" className="mb-4 text-sm text-danger">{t('ops.failed')}</p> : null}
      {ops ? (
        <div className="space-y-6">
          <Card aria-labelledby="ops-alerts">
            <CardHeader id="ops-alerts" title={t('ops.alerts')} action={<StatusBadge status={ops.alerts.length ? 'review' : 'available'}>{ops.alerts.length ? t('ops.attention') : t('ops.healthy')}</StatusBadge>} />
            {ops.alerts.length ? (
              <ul className="space-y-2 text-sm" data-testid="ops-alerts">
                {ops.alerts.map((a) => (
                  <li key={a}>
                    <strong>{t(`ops.alert.${a}.title`)}</strong> — {t(`ops.alert.${a}.action`)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('ops.noAlerts')}</p>
            )}
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card aria-labelledby="ops-api">
              <CardHeader id="ops-api" title={t('ops.api')} />
              <dl className="grid grid-cols-2 gap-2 text-sm" data-testid="ops-api">
                <dt className="text-muted">{t('ops.requests')}</dt><dd>{ops.api.requests}</dd>
                <dt className="text-muted">{t('ops.errorRate')}</dt><dd>{(ops.api.error_rate * 100).toFixed(1)}%</dd>
                <dt className="text-muted">{t('ops.p95')}</dt><dd>{ops.api.latency_p95_ms ?? '—'} ms</dd>
                <dt className="text-muted">{t('ops.authFailures')}</dt><dd>{ops.api.auth_failures}</dd>
                <dt className="text-muted">{t('ops.rateLimited')}</dt><dd>{ops.api.rate_limited}</dd>
                <dt className="text-muted">{t('ops.database')}</dt><dd>{ops.database.ok ? `${ops.database.latency_ms} ms` : t('ops.down')}</dd>
                <dt className="text-muted">{t('ops.storage')}</dt><dd>{ops.storage.ok ? ops.storage.backend : t('ops.down')}</dd>
              </dl>
            </Card>
            <Card aria-labelledby="ops-queue">
              <CardHeader id="ops-queue" title={t('ops.queue')} />
              <dl className="grid grid-cols-2 gap-2 text-sm" data-testid="ops-queue">
                {Object.entries(ops.queue.by_status).map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>
                ))}
                <dt className="text-muted">{t('ops.oldest')}</dt><dd>{ops.queue.oldest_queued_s}s</dd>
                <dt className="text-muted">{t('ops.failed24')}</dt><dd>{ops.queue.failed_24h}</dd>
              </dl>
              <h3 className="mt-3 text-sm font-medium">{t('ops.workers')}</h3>
              {ops.workers.length ? (
                <ul className="text-sm" data-testid="ops-workers">
                  {ops.workers.map((w) => (
                    <li key={w.worker}>{w.worker} · {t('ops.seen', { s: w.seen_s_ago })}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t('ops.noWorkers')}</p>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <p className="text-muted">{t('common.loading')}</p>
      )}
    </>
  );
}
