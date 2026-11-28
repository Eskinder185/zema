import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ContentItemDetail, ContentItemRead } from '@zema/contracts';
import { ApiError } from '@zema/contracts';
import { parseLessonPackage, validateLyrics, validatePatternDef, validateTuningProfile } from '@zema/music-engine';
import type { LyricsDoc } from '@zema/music-engine';
import { Button, Card, CardHeader, StatusBadge, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { hasAnyRole, useMe } from '../features/account/useMe';
import { api } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

const KINDS = ['rhythm-pattern', 'tuning-profile', 'lyrics', 'lesson-package', 'course', 'exercise', 'mezmur', 'demonstration'] as const;
type Kind = (typeof KINDS)[number];
const STATES = ['draft', 'processing', 'needs-technical-review', 'needs-content-review', 'approved', 'published', 'archived', 'rejected'] as const;
const LICENSES = ['owned', 'licensed', 'permission-granted', 'public-domain', 'cc-by', 'cc-by-sa'] as const;

const TEMPLATES: Record<Kind, unknown> = {
  'rhythm-pattern': { id: 'my-pattern', instrument: 'kebero', level: 1, bpm: 80, beatsPerBar: 4, grid: 1, steps: 'L . R .', focus: 'pulse' },
  'tuning-profile': { instrument: 'krar', name: 'My tuning', tonicHz: 196, strings: [{ string: 1, cents: 0, toleranceCents: 15 }] },
  lyrics: { schema: 'zema.lyrics/1', id: 'x', language: 'am', lines: [{ id: 'l1', start: null, end: null, text: '', original: '' }], source: { description: 'entered by the author' }, review: { status: 'unreviewed', history: [] } },
  'lesson-package': { schema: 'zema.lesson-package/1', id: 'my-lesson', title: 'My lesson', description: 'What it teaches', academy: 'kebero', level: 'foundations', version: 1, author: 'me', license: { holder: 'me', statement: 'Original material' }, items: [{ type: 'note', text: 'Play slowly.' }] },
  course: { objective: '', lessons: [] },
  exercise: { objective: '', instructions: '', evaluation: 'listen-only' },
  mezmur: { performer: '', difficulty: 1, themes: [], lyrics: '', reviewed_context: '' },
  demonstration: { description: '' },
};

/** Client-side validation mirrors the importers so authors get immediate, specific errors. The server and DB re-check. */
function validateBody(kind: Kind, body: unknown): string | null {
  try {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Body must be a JSON object';
    if (JSON.stringify(body).length > 400_000) return 'Body is too large';
    if (kind === 'rhythm-pattern') validatePatternDef(body);
    else if (kind === 'tuning-profile') validateTuningProfile(body);
    else if (kind === 'lyrics') {
      const errors = validateLyrics(body as LyricsDoc);
      if (errors.length) return errors[0]!;
    } else if (kind === 'lesson-package') parseLessonPackage(body);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const detail = (e: unknown, fallback: string) => (e instanceof ApiError && e.body && typeof (e.body as { detail?: unknown }).detail === 'string' ? (e.body as { detail: string }).detail : fallback);

export default function ContentPage() {
  const { t } = useTranslation();
  const route = routeById('content');
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const { me, loaded, roles } = useMe();
  const allowed = hasAnyRole(roles, 'instructor', 'content-editor', 'reviewer');
  const [items, setItems] = useState<ContentItemRead[]>([]);
  const [filter, setFilter] = useState<string>('');
  const [mine, setMine] = useState(false);
  const [selected, setSelected] = useState<ContentItemDetail | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(async () => setTick((x) => x + 1), []);
  useEffect(() => {
    if (!signedIn || !allowed) return;
    let cancelled = false;
    api
      .contentItems({ state: filter || undefined, mine })
      .then((list) => !cancelled && setItems(list))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, allowed, filter, mine, tick]);

  if (!signedIn || (loaded && !allowed))
    return (
      <>
        <PageHeader title={t('nav.content')} description={t('content.intro')} status={route.status} />
        <Card aria-labelledby="cm-gate">
          <h2 id="cm-gate" className="font-display text-lg font-semibold" data-testid="content-gate">{signedIn ? t('content.noRole') : t('content.needAccount')}</h2>
          <p className="mt-2 text-sm text-muted">{signedIn ? t('content.noRoleBody') : t('content.needAccountBody')}</p>
        </Card>
      </>
    );
  if (!loaded) return <p className="text-muted">{t('common.loading')}</p>;

  const open = async (id: string) => {
    try {
      setSelected(await api.contentItem(id));
      setMessage(null);
    } catch (e) {
      setMessage({ kind: 'error', text: detail(e, t('content.failed')) });
    }
  };

  return (
    <>
      <PageHeader title={t('nav.content')} description={t('content.intro')} status={route.status} />
      {message ? <p role={message.kind === 'error' ? 'alert' : 'status'} className={cn('mb-4 text-sm', message.kind === 'error' ? 'text-danger' : 'text-success')} data-testid="content-message">{message.text}</p> : null}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-6">
          <Create onCreated={async (d) => { await reload(); setSelected(d); setMessage({ kind: 'ok', text: t('content.created') }); }} onError={(text) => setMessage({ kind: 'error', text })} />
          <Card aria-labelledby="items-title">
            <CardHeader id="items-title" title={t('content.items')} />
            <div className="mb-3 flex flex-wrap gap-3 text-sm">
              <label>
                {t('content.state')}
                <select className="field-select mt-1" value={filter} onChange={(e) => setFilter(e.target.value)}>
                  <option value="">{t('library.any')}</option>
                  {STATES.map((s) => (
                    <option key={s} value={s}>{t(`content.states.${s}`)}</option>
                  ))}
                </select>
              </label>
              <label className="inline-flex items-end gap-2 pb-2">
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                {t('content.mineOnly')}
              </label>
            </div>
            {items.length ? (
              <ul className="space-y-1 text-sm" data-testid="content-list">
                {items.map((i) => (
                  <li key={i.id}>
                    <button type="button" onClick={() => void open(i.id)} className={cn('flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left hover:bg-surface-2', selected?.id === i.id && 'bg-accent-soft')}>
                      <span className="min-w-0 truncate">{(i.title as { en?: string; am?: string } | null)?.en ?? (i.title as { am?: string } | null)?.am ?? i.slug} <span className="text-xs text-muted">· {t(`content.kinds.${i.kind}`)}</span></span>
                      <StatusBadge status={i.state === 'published' ? 'available' : i.state === 'rejected' || i.state === 'archived' ? 'planned' : 'review'}>{t(`content.states.${i.state}`)}</StatusBadge>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('content.empty')}</p>
            )}
          </Card>
          {roles.includes('admin') ? <Roles onDone={(text, kind) => setMessage({ kind, text })} /> : null}
        </div>
        {selected ? <Detail key={`${selected.id}-${selected.current_version}-${selected.state}`} item={selected} meId={me?.id ?? ''} roles={roles} onChange={async (d) => { setSelected(d); await reload(); }} onError={(text) => setMessage({ kind: 'error', text })} /> : (
          <Card aria-labelledby="sel-empty"><h2 id="sel-empty" className="font-display text-lg font-semibold">{t('content.selectTitle')}</h2><p className="mt-2 text-sm text-muted">{t('content.selectBody')}</p></Card>
        )}
      </div>
    </>
  );
}

function Create({ onCreated, onError }: { onCreated: (d: ContentItemDetail) => void; onError: (t: string) => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>('rhythm-pattern');
  const [slug, setSlug] = useState('');
  const [en, setEn] = useState('');
  const [am, setAm] = useState('');
  const [body, setBody] = useState(JSON.stringify(TEMPLATES['rhythm-pattern'], null, 2));
  const [holder, setHolder] = useState('');
  const [license, setLicense] = useState<(typeof LICENSES)[number]>('owned');
  const [statement, setStatement] = useState('');
  const [evidence, setEvidence] = useState('');
  const [hasAudio, setHasAudio] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Card aria-labelledby="create-title">
      <CardHeader id="create-title" title={t('content.create')} description={t('content.createNote')} />
      <form
        className="space-y-3 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          let parsed: unknown;
          try {
            parsed = JSON.parse(body);
          } catch {
            setProblem(t('content.badJson'));
            return;
          }
          const err = validateBody(kind, parsed);
          if (err) {
            setProblem(err);
            return;
          }
          setProblem(null);
          try {
            onCreated(await api.createContent({ kind, slug, title: { en: en || null, am: am || null }, body: parsed as Record<string, unknown>, rights: { holder, license, statement, evidence: evidence || null }, sources: [], has_audio: hasAudio }));
          } catch (x) {
            onError(detail(x, t('content.failed')));
          }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('content.kind')}
            <select className="field-select mt-1 w-full" value={kind} onChange={(e) => { const k = e.target.value as Kind; setKind(k); setBody(JSON.stringify(TEMPLATES[k], null, 2)); }}>
              {KINDS.map((k) => (
                <option key={k} value={k}>{t(`content.kinds.${k}`)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('content.slug')}
            <input className="field-select mt-1 w-full" required pattern="[a-z0-9][a-z0-9\-]{2,120}" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </label>
          <label>
            {t('content.titleEn')}
            <input className="field-select mt-1 w-full" value={en} maxLength={300} onChange={(e) => setEn(e.target.value)} />
          </label>
          <label>
            {t('content.titleAm')}
            <input className="field-select mt-1 w-full" lang="am" value={am} maxLength={300} onChange={(e) => setAm(e.target.value)} />
          </label>
        </div>
        <label className="block">
          {t('content.body')}
          <textarea className="field-select mt-1 min-h-40 w-full font-mono text-xs" value={body} onChange={(e) => setBody(e.target.value)} spellCheck={false} aria-describedby="body-help" />
        </label>
        <p id="body-help" className="text-xs text-muted">{t('content.bodyHelp')}</p>
        <fieldset className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-medium">{t('content.rights')}</legend>
          <label>
            {t('content.holder')}
            <input className="field-select mt-1 w-full" required value={holder} onChange={(e) => setHolder(e.target.value)} />
          </label>
          <label>
            {t('content.license')}
            <select className="field-select mt-1 w-full" value={license} onChange={(e) => setLicense(e.target.value as (typeof LICENSES)[number])}>
              {LICENSES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            {t('content.statement')}
            <input className="field-select mt-1 w-full" required value={statement} onChange={(e) => setStatement(e.target.value)} />
          </label>
          <label className="sm:col-span-2">
            {t('content.evidence')}
            <input className="field-select mt-1 w-full" value={evidence} onChange={(e) => setEvidence(e.target.value)} />
          </label>
          <label className="inline-flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" checked={hasAudio} onChange={(e) => setHasAudio(e.target.checked)} />
            {t('content.hasAudio')}
          </label>
        </fieldset>
        {problem ? <p role="alert" className="text-xs text-danger" data-testid="content-problem">{problem}</p> : null}
        <Button type="submit">{t('content.createDraft')}</Button>
      </form>
    </Card>
  );
}

function Detail({ item, meId, roles, onChange, onError }: { item: ContentItemDetail; meId: string; roles: string[]; onChange: (d: ContentItemDetail) => void; onError: (t: string) => void }) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const [publishAt, setPublishAt] = useState('');
  const [rType, setRType] = useState<'technical' | 'content' | 'rights' | 'audio-quality'>(item.state === 'needs-technical-review' ? 'technical' : 'content');
  const [decision, setDecision] = useState<'approve' | 'reject' | 'request-changes'>('approve');
  const latest = item.versions.at(-1);
  const [body, setBody] = useState(() => JSON.stringify(latest?.body ?? {}, null, 2));
  const canReview = hasAnyRole(roles, 'reviewer') && item.owner_id !== meId && (item.state === 'needs-technical-review' || item.state === 'needs-content-review');
  const guard = async (fn: () => Promise<ContentItemDetail>) => {
    try {
      onChange(await fn());
    } catch (e) {
      onError(detail(e, t('content.failed')));
    }
  };
  const types = item.state === 'needs-technical-review' ? (['technical'] as const) : (['content', 'rights', 'audio-quality'] as const);
  return (
    <Card aria-labelledby="detail-title" data-testid="content-detail">
      <CardHeader id="detail-title" title={(item.title as { en?: string; am?: string } | null)?.en ?? item.slug} action={<StatusBadge status={item.state === 'published' ? 'available' : 'review'}>{t(`content.states.${item.state}`)}</StatusBadge>} description={`${t(`content.kinds.${item.kind}`)} · v${item.current_version}${item.published_version ? ` · ${t('content.publishedVersion', { v: item.published_version })}` : ''}`} />
      <p className="mb-3 text-xs text-muted">{t('content.neverAuto')}</p>
      <section aria-labelledby="actions-title" className="mb-4">
        <h3 id="actions-title" className="mb-2 text-sm font-medium">{t('content.actions')}</h3>
        {item.allowed_transitions.length ? (
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label>
              {t('content.note')}
              <input className="field-select mt-1 w-56" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </label>
            {item.allowed_transitions.includes('published') ? (
              <label>
                {t('content.publishAt')}
                <input type="datetime-local" className="field-select mt-1" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} />
              </label>
            ) : null}
            {item.allowed_transitions.map((to) => (
              <Button key={to} size="sm" variant={to === 'rejected' ? 'danger' : 'secondary'} onClick={() => void guard(() => api.transitionContent(item.id, { to: to as 'draft', note: note || null, publish_at: to === 'published' && publishAt ? new Date(publishAt).toISOString() : null }))}>
                {t(`content.moveTo.${to}`)}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t('content.noActions')}</p>
        )}
      </section>
      {canReview ? (
        <section aria-labelledby="review-title" className="mb-4 rounded-lg border border-border p-3">
          <h3 id="review-title" className="mb-2 text-sm font-medium">{t('content.addReview')}</h3>
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label>
              {t('content.reviewType')}
              <select className="field-select mt-1" value={types.includes(rType as never) ? rType : types[0]} onChange={(e) => setRType(e.target.value as typeof rType)}>
                {types.map((x) => (
                  <option key={x} value={x}>{t(`content.reviewTypes.${x}`)}</option>
                ))}
              </select>
            </label>
            <label>
              {t('content.decision')}
              <select className="field-select mt-1" value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)}>
                {(['approve', 'request-changes', 'reject'] as const).map((x) => (
                  <option key={x} value={x}>{t(`content.decisions.${x}`)}</option>
                ))}
              </select>
            </label>
            <label>
              {t('content.note')}
              <input className="field-select mt-1 w-56" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </label>
            <Button size="sm" onClick={() => void guard(() => api.reviewContent(item.id, { review_type: types.includes(rType as never) ? rType : types[0]!, decision, note: note || null }))}>{t('content.submitReview')}</Button>
          </div>
        </section>
      ) : null}
      <section aria-labelledby="reviews-title" className="mb-4">
        <h3 id="reviews-title" className="mb-2 text-sm font-medium">{t('content.reviews')}</h3>
        {item.reviews.length ? (
          <ul className="space-y-1 text-sm" data-testid="content-reviews">
            {item.reviews.map((r, i) => (
              <li key={i}>v{r.version} · {t(`content.reviewTypes.${r.review_type}`)}: <strong>{t(`content.decisions.${r.decision}`)}</strong>{r.note ? ` — ${r.note}` : ''}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t('content.noReviews')}</p>
        )}
      </section>
      {item.state === 'draft' && latest ? (
        <section aria-labelledby="edit-title" className="mb-4">
          <h3 id="edit-title" className="mb-2 text-sm font-medium">{t('content.editNewVersion')}</h3>
          <textarea className="field-select min-h-32 w-full font-mono text-xs" value={body} onChange={(e) => setBody(e.target.value)} aria-label={t('content.body')} spellCheck={false} />
          <Button className="mt-2" size="sm" variant="secondary" onClick={() => {
            let parsed: unknown;
            try { parsed = JSON.parse(body); } catch { onError(t('content.badJson')); return; }
            const err = validateBody(item.kind as Kind, parsed);
            if (err) { onError(err); return; }
            void guard(() => api.newContentVersion(item.id, { title: latest.title as { en?: string | null; am?: string | null }, body: parsed as Record<string, unknown>, rights: latest.rights as never, sources: latest.sources as string[], has_audio: latest.has_audio }));
          }}>{t('content.saveVersion')}</Button>
        </section>
      ) : null}
      <section aria-labelledby="versions-title">
        <h3 id="versions-title" className="mb-2 text-sm font-medium">{t('content.versions')}</h3>
        <ul className="space-y-1 text-xs text-muted">
          {item.versions.map((v) => (
            <li key={v.version}>v{v.version} · {new Date(v.created_at).toLocaleString()} · {(v.rights as { holder?: string }).holder}</li>
          ))}
        </ul>
      </section>
    </Card>
  );
}

function Roles({ onDone }: { onDone: (text: string, kind: 'ok' | 'error') => void }) {
  const { t } = useTranslation();
  const [user, setUser] = useState('');
  const [role, setRole] = useState<'instructor' | 'content-editor' | 'reviewer' | 'admin'>('instructor');
  const [action, setAction] = useState<'grant' | 'revoke'>('grant');
  return (
    <Card aria-labelledby="roles-title">
      <CardHeader id="roles-title" title={t('content.roles')} description={t('content.rolesNote')} />
      <form
        className="flex flex-wrap items-end gap-3 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await api.changeRole({ user_id: user.trim(), role, action });
            onDone(t('content.rolesNow', { roles: r.roles.join(', ') }), 'ok');
          } catch (x) {
            onDone(detail(x, t('content.failed')), 'error');
          }
        }}
      >
        <label>
          {t('content.userId')}
          <input className="field-select mt-1 w-72" required value={user} onChange={(e) => setUser(e.target.value)} />
        </label>
        <label>
          {t('content.role')}
          <select className="field-select mt-1" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            {(['instructor', 'content-editor', 'reviewer', 'admin'] as const).map((r) => (
              <option key={r} value={r}>{t(`content.roleNames.${r}`)}</option>
            ))}
          </select>
        </label>
        <label>
          {t('content.action')}
          <select className="field-select mt-1" value={action} onChange={(e) => setAction(e.target.value as typeof action)}>
            <option value="grant">{t('content.grant')}</option>
            <option value="revoke">{t('content.revoke')}</option>
          </select>
        </label>
        <Button type="submit" variant="secondary">{t('content.apply')}</Button>
      </form>
    </Card>
  );
}
