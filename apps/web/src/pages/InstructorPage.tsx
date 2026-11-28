import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CURRICULUM } from '@zema/music-engine';
import type { AnnotationRead, AssignmentRead, ShareRead } from '@zema/contracts';
import { ApiError } from '@zema/contracts';
import { Button, Card, CardHeader, StatusBadge } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { hasAnyRole, useMe } from '../features/account/useMe';
import { keyLabel } from '../features/learning/labels';
import { api, apiUrl } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

const LESSON_KEYS = [...new Set(CURRICULUM.flatMap((c) => c.exerciseKeys))].filter((k) => !k.startsWith('tune:'));

function Gate({ children }: { children: (id: string) => React.ReactNode }) {
  const { t } = useTranslation();
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const { me, loaded, roles } = useMe();
  if (!signedIn)
    return (
      <Card aria-labelledby="gate-title">
        <h2 id="gate-title" className="font-display text-lg font-semibold">{t('instructor.needAccount')}</h2>
        <p className="mt-2 text-sm text-muted">{t('instructor.needAccountBody')}</p>
        <Link to="/account" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-accent bg-accent-soft px-4 text-sm font-medium">{t('nav.account')}</Link>
      </Card>
    );
  if (!loaded) return <p className="text-muted">{t('common.loading')}</p>;
  if (!me || !hasAnyRole(roles, 'instructor'))
    return (
      <Card aria-labelledby="gate-title">
        <h2 id="gate-title" className="font-display text-lg font-semibold" data-testid="not-instructor">{t('instructor.notInstructor')}</h2>
        <p className="mt-2 text-sm text-muted">{t('instructor.notInstructorBody')}</p>
      </Card>
    );
  return <>{children(me.id)}</>;
}

export default function InstructorPage() {
  const { t } = useTranslation();
  const route = routeById('instructor');
  const [shares, setShares] = useState<ShareRead[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRead[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ learner: '', lesson: LESSON_KEYS[0] ?? '', note: '', due: '' });
  const [tick, setTick] = useState(0);
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const reload = useCallback(async () => setTick((x) => x + 1), []);
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    Promise.all([api.shares('instructor'), api.assignments('instructor')])
      .then(([s, a]) => {
        if (cancelled) return;
        setShares(s);
        setAssignments(a);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tick, signedIn]);
  return (
    <>
      <PageHeader title={t('nav.instructor')} description={t('instructor.intro')} status={route.status} />
      <Gate>
        {(id) => (
          <InstructorBody id={id} shares={shares} assignments={assignments} form={form} setForm={setForm} message={message} setMessage={setMessage} reload={reload} />
        )}
      </Gate>
    </>
  );
}

function InstructorBody({ id, shares, assignments, form, setForm, message, setMessage, reload }: { id: string; shares: ShareRead[]; assignments: AssignmentRead[]; form: { learner: string; lesson: string; note: string; due: string }; setForm: (f: { learner: string; lesson: string; note: string; due: string }) => void; message: string | null; setMessage: (m: string | null) => void; reload: () => Promise<void> }) {
  const { t } = useTranslation();
  const learners = [...new Map(shares.map((s) => [s.learner_id, s.learner_name ?? s.learner_id.slice(0, 8)])).entries()];
  return (
    <div className="space-y-6">
      <Card aria-labelledby="code-title">
        <CardHeader id="code-title" title={t('instructor.codeTitle')} description={t('instructor.codeNote')} />
        <code className="block break-all rounded-lg bg-surface-2 px-3 py-2 text-sm" data-testid="share-code">{id}</code>
        <Button className="mt-2" size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(id)}>{t('instructor.copy')}</Button>
      </Card>
      <Card aria-labelledby="inbox-title">
        <CardHeader id="inbox-title" title={t('instructor.inbox')} description={t('instructor.inboxNote')} />
        {shares.length ? (
          <ul className="space-y-2 text-sm" data-testid="shares-received">
            {shares.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2">
                <span>
                  {s.learner_name ?? t('instructor.aLearner')} · {t(`instructor.targets.${s.target_type}`)} · {new Date(s.created_at).toLocaleDateString()}
                  {s.note ? <span className="block text-xs text-muted">“{s.note}”</span> : null}
                </span>
                <Link to={`/instructor/share/${s.id}`} className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface px-3 font-medium hover:border-accent">{t('instructor.open')}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t('instructor.noShares')}</p>
        )}
      </Card>
      <Card aria-labelledby="assign-title">
        <CardHeader id="assign-title" title={t('instructor.assignTitle')} description={t('instructor.assignNote')} />
        <form
          className="flex flex-wrap items-end gap-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            setMessage(null);
            try {
              await api.createAssignment({ learner_id: form.learner, lesson_key: form.lesson, note: form.note || null, due_on: form.due || null });
              setMessage(t('instructor.assigned'));
              await reload();
            } catch (err) {
              setMessage(err instanceof ApiError && err.status === 403 ? t('instructor.assignForbidden') : t('instructor.assignFailed'));
            }
          }}
        >
          <label>
            {t('instructor.learner')}
            <select className="field-select mt-1" required value={form.learner} onChange={(e) => setForm({ ...form, learner: e.target.value })}>
              <option value="">{t('instructor.chooseLearner')}</option>
              {learners.map(([lid, name]) => (
                <option key={lid} value={lid}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            {t('instructor.lesson')}
            <select className="field-select mt-1 max-w-64" value={form.lesson} onChange={(e) => setForm({ ...form, lesson: e.target.value })}>
              {LESSON_KEYS.map((k) => (
                <option key={k} value={k}>{keyLabel(t, k)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('instructor.noteLabel')}
            <input className="field-select mt-1 w-56" maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <label>
            {t('instructor.due')}
            <input type="date" className="field-select mt-1" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
          </label>
          <Button type="submit" variant="secondary">{t('instructor.assign')}</Button>
        </form>
        {message ? <p role="status" className="mt-2 text-sm">{message}</p> : null}
        {assignments.length ? (
          <ul className="mt-3 space-y-1 text-sm">
            {assignments.map((a) => (
              <li key={a.id}>
                {keyLabel(t, a.lesson_key)} · <StatusBadge status={a.status === 'done' ? 'available' : 'partial'}>{t(`instructor.assignStatus.${a.status}`)}</StatusBadge>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </div>
  );
}

export function ShareDetailPage() {
  const { shareId = '' } = useParams();
  const { t } = useTranslation();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.shareDetail>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [audio, setAudio] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState('');
  const player = useRef<HTMLAudioElement>(null);
  const me = useMe();
  const load = useCallback(() => api.shareDetail(shareId).then(setData).catch(() => setFailed(true)), [shareId]);
  useEffect(() => {
    let cancelled = false;
    api
      .shareDetail(shareId)
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true));
    api
      .shareMediaUrl(shareId)
      .then((m) => !cancelled && setAudio(apiUrl(m.url)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [shareId]);
  if (failed) return <p role="alert" className="text-danger" data-testid="share-gone">{t('instructor.shareGone')}</p>;
  if (!data) return <p className="text-muted">{t('common.loading')}</p>;
  const report = data.report as null | { started_at: string; exercise_key: string | null; academy: string | null; metrics: Array<{ status: string; overall: number | null; coverage: number; reasons: string[] }>; findings: Array<{ kind: string; start_s: number; end_s: number; magnitude: number }> };
  const mine = (n: AnnotationRead) => n.author_id === me.me?.id;
  return (
    <>
      <PageHeader title={t('instructor.shareTitle')} description={t('instructor.shareNote')} actions={<Link to="/instructor" className="text-sm underline underline-offset-4">{t('instructor.back')}</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {report ? (
            <Card aria-labelledby="rep-title" data-testid="shared-report">
              <CardHeader id="rep-title" title={t('instructor.report')} />
              <p className="text-sm text-muted">{report.exercise_key ?? '—'} · {new Date(report.started_at).toLocaleString()}</p>
              {report.metrics.map((m, i) => (
                <p key={i} className="mt-1 text-sm">{m.status === 'scored' ? t('instructor.score', { n: Math.round(m.overall ?? 0) }) : t('instructor.insufficient')}</p>
              ))}
              {report.findings.length ? (
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {report.findings.map((f, i) => (
                    <li key={i}>{t(`progress.findings.${f.kind}`, { defaultValue: f.kind })} · {f.start_s.toFixed(1)}s</li>
                  ))}
                </ul>
              ) : null}
            </Card>
          ) : null}
          {data.item ? (
            <Card aria-labelledby="rec-title">
              <CardHeader id="rec-title" title={t('instructor.recording')} description={String(data.item.title_en ?? data.item.title_am ?? '')} />
              {audio ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption -- a learner's shared recording; comments are added below
                <audio ref={player} controls src={audio} className="w-full" aria-label={t('instructor.recording')} />
              ) : (
                <p className="text-sm text-muted">{t('instructor.noRecordingAudio')}</p>
              )}
            </Card>
          ) : null}
        </div>
        <Card aria-labelledby="notes-title">
          <CardHeader id="notes-title" title={t('instructor.annotations')} />
          <ul className="space-y-2 text-sm" data-testid="annotations">
            {data.annotations.map((n) => (
              <li key={n.id} className="rounded-lg bg-surface-2 px-3 py-2">
                {n.at_s !== null ? <button type="button" className="mr-2 underline" onClick={() => player.current && (player.current.currentTime = n.at_s!)}>{n.at_s.toFixed(1)}s</button> : null}
                {n.text}
                <span className="block text-xs text-muted">{mine(n) ? t('instructor.you') : t('instructor.otherParty')} · {new Date(n.created_at).toLocaleString()}</span>
              </li>
            ))}
            {!data.annotations.length ? <li className="text-muted">{t('instructor.noAnnotations')}</li> : null}
          </ul>
          <form
            className="mt-4 space-y-2 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.annotateShare(shareId, { text, at_s: at === '' ? null : Number(at), lang: 'en' });
                setText('');
                setAt('');
                await load();
              } catch {
                setFailed(true);
              }
            }}
          >
            <label className="block">
              {t('instructor.comment')}
              <textarea className="field-select mt-1 w-full" required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <label className="block">
              {t('instructor.atTime')}
              <input type="number" min={0} step={0.1} className="field-select mt-1 w-28" value={at} onChange={(e) => setAt(e.target.value)} />
            </label>
            <Button type="submit" variant="secondary">{t('instructor.addComment')}</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
