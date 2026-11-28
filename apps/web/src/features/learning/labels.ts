import type { TFunction } from 'i18next';
import { getInstrumentExercise, keyRoute } from '@zema/music-engine';
import type { CoachAdvice } from '@zema/music-engine';

/** Human label for an attempt key (`exercise:…`, `inst:…`, `tune:…`, `song:…`). */
export function keyLabel(t: TFunction, key: string, songTitle?: string): string {
  if (key.startsWith('exercise:')) return t(`exercise.title.${key.slice(9)}`);
  if (key.startsWith('inst:')) {
    const id = key.slice(5);
    const def = getInstrumentExercise(id);
    const academy = id.split('-')[0] ?? '';
    return def ? `${t(`nav.${academy}`)} · ${t(`inst.focus.${def.focus}`)}` : id;
  }
  if (key.startsWith('tune:')) return t('plan.tuneCheck', { instrument: t(`nav.${key.slice(5)}`) });
  if (key.startsWith('song:')) return songTitle ?? t('plan.ownSong');
  if (key === 'review') return t('plan.reviewTitle');
  return key;
}

/** Where a piece of coaching advice should take the learner. */
export function adviceRoute(a: CoachAdvice): string {
  switch (a.action.type) {
    case 'exercise':
    case 'listen-first':
    case 'slower-practice':
      return keyRoute(a.action.key);
    case 'tune-check':
      return `/academies/${a.action.academy}?tab=tune`;
    default:
      return '/settings/audio';
  }
}
