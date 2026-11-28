import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AnnotationRead, AssignmentRead, ShareRead } from '@zema/contracts';
import { keyRoute } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { keyLabel } from '../features/learning/labels';
import { api } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

export default function FeedbackPage() {
  const { t } = useTranslation();
  const route = routeById('feedback');
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const [shares, setShares] = useState<ShareRead[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRead[]>([]);
  const [notes, setNotes] = useState<Record<string, AnnotationRead[]>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    (async () => {
      const [s, a] = await Promise.all([api.shares('learner'), api.assignments('learner')]);
      const map: Record<string, AnnotationRead[]> = {};
      for (const sh of s.filter((x) => x.status === 'active')) map[sh.id] = (await api.shareDetail(sh.id).catch(() => null))?.annotations ?? [];
      if (!cancelled) {
        setShares(s);
        setAssignments(a);
        setNotes(map);
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, tick]);
  return (
    <>
      <PageHeader title={t('nav.feedback')} description={t('feedback.intro')} status={route.status} />
      {!signedIn ? (
        <Card aria-labelledby="fb-gate">
          <h2 id="fb-gate" className="font-display text-lg font-semibold">{t('feedback.needAccount')}</h2>
          <p className="mt-2 text-sm text-muted">{t('feedback.needAccountBody')}</p>
          <Link to="/account" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-accent bg-accent-soft px-4 text-sm font-medium">{t('nav.account')}</Link>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card aria-labelledby="assigned-title">
            <CardHeader id="assigned-title" title={t('feedback.assigned')} description={t('feedback.assignedNote')} />
            {assignments.length ? (
              <ul className="space-y-2 text-sm" data-testid="assignments">
                {assignments.map((a) => (
                  <li key={a.id} className="rounded-lg bg-surface-2 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link to={keyRoute(a.lesson_key)} className="font-medium underline underline-offset-4">{keyLabel(t, a.lesson_key)}</Link>
                      <StatusBadge status={a.status === 'done' ? 'available' : 'partial'}>{t(`instructor.assignStatus.${a.status}`)}</StatusBadge>
                    </div>
                    {a.note ? <p className="text-xs text-muted">“{a.note}”</p> : null}
                    {a.status === 'assigned' ? (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="secondary" onClick={async () => { await api.updateAssignment(a.id, 'done'); setTick((x) => x + 1); }}>{t('feedback.markDone')}</Button>
                        <Button size="sm" variant="ghost" onClick={async () => { await api.updateAssignment(a.id, 'dismissed'); setTick((x) => x + 1); }}>{t('feedback.dismiss')}</Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('feedback.noAssignments')}</p>
            )}
          </Card>
          <Card aria-labelledby="shared-title">
            <CardHeader id="shared-title" title={t('feedback.shared')} description={t('feedback.sharedNote')} />
            {shares.length ? (
              <ul className="space-y-3 text-sm" data-testid="my-shares">
                {shares.map((s) => (
                  <li key={s.id} className="rounded-lg bg-surface-2 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{t('feedback.sharedWith', { name: s.instructor_name ?? t('share.anInstructor'), what: t(`instructor.targets.${s.target_type}`) })}</span>
                      <StatusBadge status={s.status === 'active' ? 'partial' : 'planned'}>{t(`feedback.status.${s.status}`)}</StatusBadge>
                    </div>
                    {(notes[s.id] ?? []).map((n) => (
                      <p key={n.id} className="mt-1 text-xs">
                        {n.at_s !== null ? `${n.at_s.toFixed(1)}s · ` : ''}{n.text}
                      </p>
                    ))}
                    {s.status === 'active' ? (
                      <Button className="mt-2" size="sm" variant="danger" onClick={async () => { await api.revokeShare(s.id); setTick((x) => x + 1); }}>{t('share.revoke')}</Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('feedback.noShares')}</p>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
