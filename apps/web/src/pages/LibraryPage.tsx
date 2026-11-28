import { Heart } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Card, StatusBadge } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { useCatalog, useSearch } from '../features/library/useCatalog';
import type { CatalogEntry } from '../features/library/useCatalog';
import { PageHeader } from '../layout/PageHeader';

export default function LibraryPage() {
  const { t, i18n } = useTranslation();
  const route = routeById('library');
  const { entries, loaded, publishedCount } = useCatalog();
  const favorites = useProfile((s) => s.favorites);
  const collections = useProfile((s) => s.collections);
  const attempts = useProfile((s) => s.attempts);
  const set = useProfile((s) => s.set);
  const [q, setQ] = useState('');
  const [source, setSource] = useState<'all' | 'mine' | 'approved'>('all');
  const [difficulty, setDifficulty] = useState('');
  const [maxMinutes, setMaxMinutes] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [collection, setCollection] = useState('');
  const [sort, setSort] = useState<'relevance' | 'title' | 'recent' | 'difficulty'>('relevance');
  const found = useSearch(entries, q);
  const lastPlayed = (e: CatalogEntry) => attempts.find((a) => a.key === `song:${e.id}`)?.createdAt ?? '';
  const inCollection = collections.find((c) => c.id === collection);
  let list = found.filter(
    (e) =>
      (source === 'all' || e.source === source) &&
      (!difficulty || e.difficulty === Number(difficulty)) &&
      (!maxMinutes || (e.durationS !== null && e.durationS <= Number(maxMinutes) * 60)) &&
      (!favOnly || favorites.includes(e.ref)) &&
      (!inCollection || inCollection.items.some((i) => i.type === 'library_item' && `item:${i.id}` === e.ref)),
  );
  const title = (e: CatalogEntry) => (i18n.language === 'am' ? (e.titleAm ?? e.titleEn) : (e.titleEn ?? e.titleAm)) ?? t('library.untitled');
  if (sort === 'title') list = [...list].sort((a, b) => title(a).localeCompare(title(b), i18n.language));
  if (sort === 'recent') list = [...list].sort((a, b) => lastPlayed(b).localeCompare(lastPlayed(a)));
  if (sort === 'difficulty') list = [...list].sort((a, b) => (a.difficulty ?? 9) - (b.difficulty ?? 9));
  const recent = entries.filter((e) => lastPlayed(e)).sort((a, b) => lastPlayed(b).localeCompare(lastPlayed(a))).slice(0, 4);
  const toggleFav = (e: CatalogEntry) => set({ favorites: favorites.includes(e.ref) ? favorites.filter((f) => f !== e.ref) : [...favorites, e.ref] });
  const addToCollection = (e: CatalogEntry, cid: string) => {
    if (e.source !== 'mine' || !cid) return;
    set({ collections: collections.map((c) => (c.id === cid && !c.items.some((i) => i.id === e.id) ? { ...c, items: [...c.items, { type: 'library_item' as const, id: e.id }] } : c)) });
  };
  return (
    <>
      <PageHeader title={t('nav.library')} description={t('library.intro')} status={route.status} />
      <div className="space-y-6">
        <form role="search" aria-label={t('library.searchLabel')} className="grid gap-3 rounded-xl border border-border bg-surface p-4 md:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => e.preventDefault()}>
          <label className="text-sm md:col-span-3 lg:col-span-2">
            {t('library.search')}
            <input type="search" className="field-select mt-1 w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('library.searchHint')} lang={i18n.language} />
          </label>
          <label className="text-sm">
            {t('library.source')}
            <select className="field-select mt-1" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
              <option value="all">{t('library.sourceAll')}</option>
              <option value="mine">{t('library.sourceMine')}</option>
              <option value="approved">{t('library.sourceApproved')}</option>
            </select>
          </label>
          <label className="text-sm">
            {t('library.difficulty')}
            <select className="field-select mt-1" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">{t('library.any')}</option>
              {[1, 2, 3, 4, 5].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t('library.maxMinutes')}
            <input type="number" min={1} className="field-select mt-1 w-24" value={maxMinutes} onChange={(e) => setMaxMinutes(e.target.value)} />
          </label>
          <label className="text-sm">
            {t('library.sort')}
            <select className="field-select mt-1" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              {(['relevance', 'title', 'recent', 'difficulty'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`library.sorts.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} />
            {t('library.favoritesOnly')}
          </label>
          <label className="text-sm md:col-span-2">
            {t('library.collection')}
            <select className="field-select mt-1" value={collection} onChange={(e) => setCollection(e.target.value)}>
              <option value="">{t('library.any')}</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </form>
        {recent.length ? (
          <section aria-labelledby="recent-title">
            <h2 id="recent-title" className="mb-2 font-display text-lg font-semibold">
              {t('library.recent')}
            </h2>
            <ul className="flex flex-wrap gap-2 text-sm">
              {recent.map((e) => (
                <li key={e.ref}>
                  <Link to={e.source === 'mine' ? `/imports/${e.id}` : '/library'} className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface px-3 hover:border-accent">
                    {title(e)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p role="status" className="text-sm text-muted" data-testid="library-count">
          {t('library.count', { n: list.length })}
        </p>
        {loaded && !entries.length ? (
          <Card aria-labelledby="lib-empty">
            <h2 id="lib-empty" className="font-display text-lg font-semibold">
              {t('library.emptyTitle')}
            </h2>
            <p className="mt-2 text-sm text-muted">{t('library.emptyBody', { published: publishedCount })}</p>
            <Link to="/imports" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-accent bg-accent-soft px-4 text-sm font-medium">
              {t('nav.imports')}
            </Link>
          </Card>
        ) : null}
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => (
            <li key={e.ref}>
              <Card className="h-full" data-testid="library-entry" aria-labelledby={`le-${e.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 id={`le-${e.id}`} className="font-display text-lg font-semibold">
                      {e.source === 'mine' ? (
                        <Link to={`/imports/${e.id}`} className="underline-offset-4 hover:underline">
                          {title(e)}
                        </Link>
                      ) : (
                        title(e)
                      )}
                    </h2>
                    {e.titleAm && e.titleEn ? <p className="text-sm text-muted" lang={i18n.language === 'am' ? 'en' : 'am'}>{i18n.language === 'am' ? e.titleEn : e.titleAm}</p> : null}
                  </div>
                  <button type="button" aria-pressed={favorites.includes(e.ref)} aria-label={t('library.favorite', { title: title(e) })} onClick={() => toggleFav(e)} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-surface-2">
                    <Heart aria-hidden="true" className={favorites.includes(e.ref) ? 'size-5 fill-current text-accent-strong' : 'size-5 text-muted'} />
                  </button>
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <StatusBadge status={e.source === 'approved' ? 'available' : 'review'}>{e.source === 'approved' ? t('library.badgeApproved') : t('library.badgeMine')}</StatusBadge>
                  {e.performer ? <span>{e.performer}</span> : null}
                  {e.difficulty ? <span>{t('library.difficultyLine', { d: e.difficulty })}</span> : null}
                  {e.durationS ? <span>{t('library.durationLine', { m: Math.max(1, Math.round(e.durationS / 60)) })}</span> : null}
                  {e.rights ? <span>{t('library.rights', { r: e.rights })}</span> : null}
                </p>
                {e.reviewedContext ? <p className="mt-2 text-sm">{t('library.reviewedContext')}: {e.reviewedContext}</p> : e.source === 'approved' ? <p className="mt-2 text-xs text-muted">{t('library.noReviewedContext')}</p> : <p className="mt-2 text-xs text-muted">{t('library.mineNote')}</p>}
                {e.source === 'mine' && collections.length ? (
                  <label className="mt-2 block text-xs">
                    <span className="sr-only">{t('library.addToCollection')}</span>
                    <select className="field-select" value="" aria-label={`${t('library.addToCollection')}: ${title(e)}`} onChange={(ev) => addToCollection(e, ev.target.value)}>
                      <option value="">{t('library.addToCollection')}</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
        {loaded && entries.length > 0 && !list.length ? <p className="text-sm text-muted">{t('library.noMatches')}</p> : null}
      </div>
    </>
  );
}
