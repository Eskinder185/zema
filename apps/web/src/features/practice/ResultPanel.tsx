import { Headphones, Play, Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CoachingItem, VocalScoreResult } from '@zema/music-engine';
import { Button, StatusBadge } from '@zema/ui';
import { usePreferences } from '../../app/store';

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const DIMENSIONS = ['pitchAccuracy', 'startNote', 'direction', 'stability', 'timing', 'completion'] as const;

export interface Comparison {
  previous: number;
  current: number;
  delta: number;
  attempts: number;
}

export function ResultPanel({
  score,
  coaching,
  comparison,
  recordingUrl,
  showNumber = true,
  onListen,
  onPractice,
  timeOffset = 0,
}: {
  score: VocalScoreResult;
  coaching: CoachingItem[];
  comparison: Comparison | null;
  recordingUrl: string | null;
  showNumber?: boolean;
  onListen?: (item: CoachingItem) => void;
  onPractice?: (item: CoachingItem) => void;
  timeOffset?: number;
}) {
  const { t } = useTranslation();
  const advanced = usePreferences((s) => s.detailMode === 'advanced');
  const insufficient = score.status === 'insufficient-evidence';
  return (
    <section aria-labelledby="result-title" className="space-y-4 rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="result-title" className="font-display text-xl font-semibold">
          {insufficient ? t('practice.result.insufficientTitle') : t('practice.result.title')}
        </h3>
        <StatusBadge status={insufficient ? 'review' : 'available'}>
          {score.algorithm.id}@{score.algorithm.version} · {t(`practice.profile.${score.profile}`)}
        </StatusBadge>
      </div>
      {!insufficient && showNumber && score.overall !== null ? (
        <p className="text-4xl font-semibold tabular-nums" aria-label={t('practice.result.scoreAria', { score: score.overall })}>
          {score.overall}
          <span className="text-lg text-muted">/100</span>
        </p>
      ) : null}
      {insufficient ? <p className="text-sm text-muted">{t('practice.result.insufficientBody', { coverage: Math.round(score.coverage * 100) })}</p> : null}
      {comparison ? (
        <p className="text-sm" data-testid="comparison">
          {t('practice.result.comparison', { previous: comparison.previous, current: comparison.current, delta: comparison.delta > 0 ? `+${comparison.delta}` : comparison.delta })}
        </p>
      ) : null}
      {!insufficient ? (
        <dl className="grid gap-2 sm:grid-cols-3">
          {DIMENSIONS.map((d) => {
            const v = score.dimensions[d];
            return (
              <div key={d} className="rounded-lg bg-surface-2 px-3 py-2">
                <dt className="text-xs text-muted">{t(`practice.dim.${d}`)}</dt>
                <dd className="font-medium tabular-nums">{v == null ? t('practice.dim.notMeasured') : `${Math.round(v * 100)}%`}</dd>
              </div>
            );
          })}
          {advanced ? (
            <div className="rounded-lg bg-surface-2 px-3 py-2 sm:col-span-3 text-xs text-muted tabular-nums">
              {t('practice.dim.advanced', {
                cents: score.dimensions.medianAbsCents?.toFixed(1) ?? '—',
                ms: score.dimensions.meanOnsetErrorMs?.toFixed(0) ?? '—',
                coverage: Math.round(score.coverage * 100),
              })}
            </div>
          ) : null}
        </dl>
      ) : null}
      {coaching.length ? (
        <div>
          <h4 className="mb-2 text-sm font-semibold">{t('practice.result.coachingTitle')}</h4>
          <ul className="space-y-2">
            {coaching.map((c) => (
              <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                <p>
                  {c.start !== null ? <span className="mr-2 font-mono text-xs text-muted">{fmtTime(Math.max(0, c.start - timeOffset))}</span> : null}
                  {t(`coach.${c.messageKey}`, c.params)}
                </p>
                <p className="mt-1 text-xs text-muted">{t(`coach.suggest.${c.suggestion.type}`)}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {onListen && c.start !== null ? (
                    <Button size="sm" variant="ghost" onClick={() => onListen(c)}>
                      <Headphones aria-hidden="true" className="size-4" />
                      {t('practice.result.listenHere')}
                    </Button>
                  ) : null}
                  {onPractice && c.phraseIndex !== null ? (
                    <Button size="sm" variant="secondary" onClick={() => onPractice(c)}>
                      <Repeat aria-hidden="true" className="size-4" />
                      {t('practice.result.practiceThis')}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : !insufficient ? (
        <p className="text-sm text-muted">{t('practice.result.noIssues')}</p>
      ) : null}
      {recordingUrl ? (
        <div>
          <p className="mb-1 flex items-center gap-2 text-sm font-medium">
            <Play aria-hidden="true" className="size-4" />
            {t('practice.result.yourTake')}
          </p>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- learner's own take */}
          <audio controls src={recordingUrl} className="w-full" aria-label={t('practice.result.yourTake')} />
        </div>
      ) : null}
    </section>
  );
}
