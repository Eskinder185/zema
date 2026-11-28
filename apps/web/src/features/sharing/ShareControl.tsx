import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShareRead } from '@zema/contracts';
import { ApiError } from '@zema/contracts';
import { Button, Card, CardHeader } from '@zema/ui';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';

/** Explicit, revocable sharing of ONE practice report or recording with ONE instructor. Never public. */
export function ShareControl({ targetType, targetId }: { targetType: 'practice_session' | 'library_item'; targetId: string }) {
  const { t } = useTranslation();
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const [shares, setShares] = useState<ShareRead[]>([]);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const load = useCallback(async () => {
    try {
      setShares((await api.shares('learner')).filter((s) => s.target_id === targetId && s.target_type === targetType));
    } catch {
      /* offline: nothing to show */
    }
  }, [targetId, targetType]);
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api
      .shares('learner')
      .then((list) => !cancelled && setShares(list.filter((s) => s.target_id === targetId && s.target_type === targetType)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, targetId, targetType]);
  if (!signedIn) return null;
  const active = shares.filter((s) => s.status === 'active');
  return (
    <Card aria-labelledby={`share-${targetId}`}>
      <CardHeader id={`share-${targetId}`} title={t('share.title')} description={t('share.note')} />
      <form
        className="flex flex-wrap items-end gap-3 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          setMessage(null);
          try {
            await api.createShare({ instructor: code.trim(), target_type: targetType, target_id: targetId, note: note || null });
            setCode('');
            setNote('');
            setMessage({ kind: 'ok', text: t('share.created') });
            await load();
          } catch (err) {
            setMessage({ kind: 'error', text: err instanceof ApiError && err.status === 404 ? t('share.notFound') : err instanceof ApiError && err.status === 409 ? t('share.already') : t('share.failed') });
          }
        }}
      >
        <label>
          {t('share.code')}
          <input className="field-select mt-1 w-72" required minLength={3} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
        </label>
        <label>
          {t('share.message')}
          <input className="field-select mt-1 w-64" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button type="submit" variant="secondary">
          {t('share.send')}
        </Button>
      </form>
      {message ? (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'mt-2 text-sm text-danger' : 'mt-2 text-sm text-success'}>
          {message.text}
        </p>
      ) : null}
      {active.length ? (
        <ul className="mt-3 space-y-2 text-sm">
          {active.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2" data-testid="active-share">
              <span>{t('share.sharedWith', { name: s.instructor_name ?? t('share.anInstructor') })}</span>
              <Button size="sm" variant="danger" onClick={async () => { await api.revokeShare(s.id); await load(); }}>
                {t('share.revoke')}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-muted">{t('share.none')}</p>
      )}
    </Card>
  );
}
