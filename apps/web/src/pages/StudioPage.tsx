import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { LibraryItemRead } from '@zema/contracts';
import { EXERCISES, getExercise } from '@zema/music-engine';
import type { ExerciseKind } from '@zema/music-engine';
import { Card, CardHeader, StatusBadge, buttonClasses } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile } from '../app/store';
import { ExercisePlayer } from '../features/practice/ExercisePlayer';
import { PageHeader } from '../layout/PageHeader';
import { api } from '../lib/api';
import NotFoundPage from './NotFoundPage';

const KIND_ORDER: ExerciseKind[] = ['breath', 'hum', 'start-note', 'pitch-match', 'sustain', 'stability', 'vowel', 'interval', 'glide', 'phrase-imitation', 'call-response', 'register', 'rhythm', 'ear-training'];

export default function StudioPage() {
  const { t } = useTranslation();
  const route = routeById('studio');
  const signedIn = useProfile((s) => !!s.devIdentity);
  const [items, setItems] = useState<LibraryItemRead[] | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    api.libraryItems().then(setItems).catch(() => setItems([]));
  }, [signedIn]);
  const ready = (items ?? []).filter((i) => i.latest_analysis_id && (i.processing_status === 'ready' || i.processing_status === 'unreliable'));
  return (
    <>
      <PageHeader title={t('nav.studio')} description={t('studio.intro')} status={route.status} />
      <div className="space-y-8">
        <Card aria-labelledby="songs">
          <CardHeader id="songs" title={t('studio.mySongs')} description={t('studio.mySongsHint')} action={<Link to="/imports" className={buttonClasses('secondary', 'sm')}>{t('nav.imports')}</Link>} />
          {!signedIn ? <p className="text-sm text-muted">{t('imports.signInRequired')}</p> : null}
          {signedIn && items && !ready.length ? <p className="text-sm text-muted">{t('studio.noSongs')}</p> : null}
          <ul className="grid gap-3 sm:grid-cols-2">
            {ready.map((i) => (
              <li key={i.id}>
                <Link to={`/studio/song/${i.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-border p-4 hover:border-accent">
                  <span>
                    <span className="block font-medium" lang="am">{i.title_am || i.title_en}</span>
                    {i.title_am && i.title_en ? <span className="block text-sm text-muted">{i.title_en}</span> : null}
                  </span>
                  {i.processing_status === 'unreliable' ? <StatusBadge status="review">{t('imports.status.unreliable')}</StatusBadge> : null}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card aria-labelledby="exercises">
          <CardHeader id="exercises" title={t('studio.exercises')} description={t('studio.exercisesHint')} action={<Link to="/warm-up" className={buttonClasses('primary', 'sm')}>{t('nav.warmUp')}</Link>} />
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...EXERCISES].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.level - b.level).map((e) => (
              <li key={e.id}>
                <Link to={`/studio/exercise/${e.id}`} className="flex h-full flex-col rounded-xl border border-border p-4 hover:border-accent">
                  <span className="font-medium">{t(`exercise.title.${e.id}`)}</span>
                  <span className="mt-1 text-xs text-muted">{t(`exercise.kind.${e.kind}`)} · {t('exercise.level', { level: e.level })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

export function ExercisePage() {
  const { exerciseId = '' } = useParams();
  const { t } = useTranslation();
  let def;
  try {
    def = getExercise(exerciseId);
  } catch {
    return <NotFoundPage />;
  }
  return (
    <>
      <PageHeader title={t(`exercise.title.${def.id}`)} description={t(`exercise.kind.${def.kind}`)} status="available" />
      <ExercisePlayer key={def.id} def={def} />
    </>
  );
}
