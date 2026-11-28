import { Heart } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { suggestTransposition } from '@zema/music-engine';
import { Button, Card, CardHeader } from '@zema/ui';
import { useProfile } from '../../app/store';
import { ShareControl } from '../sharing/ShareControl';

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const note = (midi: number) => `${NAMES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`;

/** Detail-page extras: required range, suggested personal key, favourites, lyrics, previous attempts, private sharing. */
export function SongExtras({ itemId, range }: { itemId: string; range: { low_midi: number; high_midi: number } | null | undefined }) {
  const { t, i18n } = useTranslation();
  const attempts = useProfile((s) => s.attempts).filter((a) => a.key === `song:${itemId}`);
  const favorites = useProfile((s) => s.favorites);
  const vocal = useProfile((s) => s.vocalRange);
  const set = useProfile((s) => s.set);
  const fav = favorites.includes(`item:${itemId}`);
  const comfortable = vocal?.comfortableLowMidi != null && vocal.comfortableHighMidi != null ? { lowMidi: vocal.comfortableLowMidi, highMidi: vocal.comfortableHighMidi } : null;
  let suggestion: { semitones: number; fits: boolean } | null = null;
  if (range) {
    // Approximate melody range as a flat contour of its extremes (the engine only needs low/high).
    const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
    suggestion = suggestTransposition({ hz: [hz(range.low_midi), hz(range.high_midi)] }, comfortable);
  }
  const date = (iso: string) => new Date(iso).toLocaleString(i18n.language === 'am' ? 'am-ET' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <Card aria-labelledby="extras-title">
        <CardHeader id="extras-title" title={t('song.extrasTitle')} />
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('song.requiredRange')}</dt>
            <dd data-testid="song-range">{range ? `${note(range.low_midi)} – ${note(range.high_midi)}` : t('song.rangeUnknown')}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('song.suggestedKey')}</dt>
            <dd data-testid="song-key">
              {suggestion ? (suggestion.semitones === 0 ? t('song.keyAsIs') : t('song.keyShift', { n: `${suggestion.semitones > 0 ? '+' : ''}${suggestion.semitones}` })) + (suggestion.fits ? '' : ` · ${t('song.keyNoFit')}`) : comfortable ? t('song.keyUnknown') : t('song.keyNeedRange')}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted">{t('song.keyNote')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" aria-pressed={fav} onClick={() => set({ favorites: fav ? favorites.filter((f) => f !== `item:${itemId}`) : [...favorites, `item:${itemId}`] })}>
            <Heart aria-hidden="true" className={fav ? 'size-4 fill-current' : 'size-4'} />
            {fav ? t('song.unfavorite') : t('song.favorite')}
          </Button>
          <Link to={`/imports/${itemId}/lyrics`} className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface-2 px-3 text-sm font-medium hover:border-accent">
            {t('song.lyricsEditor')}
          </Link>
        </div>
      </Card>
      <Card aria-labelledby="attempts-title">
        <CardHeader id="attempts-title" title={t('song.attempts')} />
        {attempts.length ? (
          <ul className="space-y-1 text-sm" data-testid="song-attempts">
            {attempts.slice(0, 8).map((a) => (
              <li key={a.createdAt} className="flex justify-between gap-3">
                <span>{date(a.createdAt)}</span>
                <span className="tabular-nums">{a.overall === null ? t('song.notScored') : Math.round(a.overall)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t('song.noAttempts')}</p>
        )}
      </Card>
      <ShareControl targetType="library_item" targetId={itemId} />
    </>
  );
}
