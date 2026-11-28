import { Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader } from '@zema/ui';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';
import { useMe } from './useMe';

/** Roles, instructor share code and personal-data export for a signed-in account. */
export function AccountExtras() {
  const { t } = useTranslation();
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const { me, roles } = useMe();
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  if (!signedIn || !me) return null;
  const exportAll = async () => {
    setState('busy');
    try {
      const data = await api.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'zema-export.json';
      a.click();
      URL.revokeObjectURL(url);
      setState('idle');
    } catch {
      setState('error');
    }
  };
  return (
    <Card aria-labelledby="acct-extras">
      <CardHeader id="acct-extras" title={t('account.extrasTitle')} />
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-muted">{t('account.roles')}</dt>
          <dd data-testid="account-roles">{roles.map((r) => t(`content.roleNames.${r}`, { defaultValue: t('account.learnerRole') })).join(', ')}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('account.shareCode')}</dt>
          <dd className="break-all text-xs" data-testid="account-code">{me.id}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted">{t('account.shareCodeNote')}</p>
      <Button className="mt-3" variant="secondary" size="sm" disabled={state === 'busy'} onClick={() => void exportAll()}>
        <Download aria-hidden="true" className="size-4" />
        {t('account.export')}
      </Button>
      <p className="mt-2 text-xs text-muted">{t('account.exportNote')}</p>
      {state === 'error' ? <p role="alert" className="mt-2 text-sm text-danger">{t('account.exportFailed')}</p> : null}
    </Card>
  );
}
