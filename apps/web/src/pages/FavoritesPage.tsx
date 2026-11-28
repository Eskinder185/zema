import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import type { LocalCollection } from '../app/store';
import { keyLabel } from '../features/learning/labels';
import { useCatalog } from '../features/library/useCatalog';
import { api } from '../lib/api';
import { PageHeader } from '../layout/PageHeader';

export default function FavoritesPage() {
  const { t, i18n } = useTranslation();
  const route = routeById('favorites');
  const { entries } = useCatalog();
  const favorites = useProfile((s) => s.favorites);
  const collections = useProfile((s) => s.collections);
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const set = useProfile((s) => s.set);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<LocalCollection['kind']>('collection');
  const title = (ref: string) => {
    const e = entries.find((x) => x.ref === ref);
    return e ? ((i18n.language === 'am' ? (e.titleAm ?? e.titleEn) : (e.titleEn ?? e.titleAm)) ?? t('library.untitled')) : ref.startsWith('exercise:') ? keyLabel(t, ref) : t('library.unavailable');
  };
  const push = (c: LocalCollection) => {
    if (signedIn) void api.saveCollection(c.id, { name: c.name, kind: c.kind, items: c.items }).catch(() => undefined);
  };
  const update = (next: LocalCollection[], changed?: LocalCollection) => {
    set({ collections: next });
    if (changed) push(changed);
  };
  return (
    <>
      <PageHeader title={t('nav.favorites')} description={t('favorites.intro')} status={route.status} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card aria-labelledby="fav-title">
          <CardHeader id="fav-title" title={t('favorites.favorites')} />
          {favorites.length ? (
            <ul className="space-y-1 text-sm" data-testid="favorites-list">
              {favorites.map((f) => (
                <li key={f} className="flex items-center justify-between gap-2">
                  {f.startsWith('item:') ? (
                    <Link to={`/imports/${f.slice(5)}`} className="underline underline-offset-4">
                      {title(f)}
                    </Link>
                  ) : (
                    <span>{title(f)}</span>
                  )}
                  <Button size="sm" variant="ghost" aria-label={t('favorites.remove', { title: title(f) })} onClick={() => set({ favorites: favorites.filter((x) => x !== f) })}>
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t('favorites.none')}</p>
          )}
        </Card>
        <Card aria-labelledby="col-title">
          <CardHeader id="col-title" title={t('favorites.collections')} description={t('favorites.collectionsNote')} />
          <form
            className="mb-4 flex flex-wrap items-end gap-3 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const c: LocalCollection = { id: crypto.randomUUID(), name: name.trim(), kind, items: [] };
              update([...collections, c], c);
              setName('');
            }}
          >
            <label>
              {t('favorites.name')}
              <input className="field-select mt-1 w-48" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label>
              {t('favorites.kind')}
              <select className="field-select mt-1" value={kind} onChange={(e) => setKind(e.target.value as LocalCollection['kind'])}>
                <option value="collection">{t('favorites.kinds.collection')}</option>
                <option value="playlist">{t('favorites.kinds.playlist')}</option>
              </select>
            </label>
            <Button type="submit" variant="secondary">
              {t('favorites.create')}
            </Button>
          </form>
          <ul className="space-y-3" data-testid="collections">
            {collections.map((c) => (
              <li key={c.id} className="rounded-lg bg-surface-2 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <strong>{c.name}</strong>
                  <span className="text-xs text-muted">{t(`favorites.kinds.${c.kind}`)} · {t('favorites.itemCount', { n: c.items.length })}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('favorites.deleteCollection', { name: c.name })}
                    onClick={() => {
                      if (!window.confirm(t('favorites.deleteConfirm', { name: c.name }))) return;
                      update(collections.filter((x) => x.id !== c.id));
                      if (signedIn) void api.deleteCollection(c.id).catch(() => undefined);
                    }}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </div>
                {c.items.length ? (
                  <ol className="mt-2 list-decimal space-y-1 pl-5">
                    {c.items.map((it) => (
                      <li key={`${it.type}:${it.id}`} className="flex items-center justify-between gap-2">
                        <span>{title(it.type === 'library_item' ? `item:${it.id}` : it.id)}</span>
                        <button type="button" className="text-xs underline" onClick={() => update(collections.map((x) => (x.id === c.id ? { ...x, items: x.items.filter((i) => i !== it) } : x)), { ...c, items: c.items.filter((i) => i !== it) })}>
                          {t('favorites.removeItem')}
                        </button>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1 text-xs text-muted">{t('favorites.emptyCollection')}</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
