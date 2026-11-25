import { Mic, MicOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { midiToNote, hzToMidi } from '@zema/music-engine';
import { Button, LevelMeter } from '@zema/ui';
import type { LiveTracker } from '../audio/useLiveTracker';
import { usePreferences } from '../../app/store';

/** Compact microphone control used on every practice screen (start/stop, meter, quality). */
export function MicBar({ tracker }: { tracker: LiveTracker }) {
  const { t } = useTranslation();
  const advanced = usePreferences((s) => s.detailMode === 'advanced');
  const headphones = usePreferences((s) => s.headphones);
  const f = tracker.frame;
  const clipping = f?.clipped;
  const quiet = f && f.voiced === false && f.rmsDbfs < -55;
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        {tracker.running ? (
          <Button variant="secondary" size="sm" onClick={() => void tracker.stop()}>
            <MicOff aria-hidden="true" className="size-4" />
            {t('audio.stopMic')}
          </Button>
        ) : (
          <Button size="sm" onClick={() => void tracker.start()} disabled={tracker.state === 'requesting'}>
            <Mic aria-hidden="true" className="size-4" />
            {t('audio.startMic')}
          </Button>
        )}
        <span className="text-sm font-medium" role="status">
          {t(`audio.state.${tracker.state}`)}
        </span>
        {tracker.running ? (
          <span className="text-sm tabular-nums text-muted">
            {f?.hz ? `${midiToNote(hzToMidi(f.hz)).label}${advanced ? ` · ${f.hz.toFixed(1)} Hz` : ''}` : t('audio.noPitch')}
          </span>
        ) : null}
        {!headphones ? <span className="text-xs text-muted">{t('practice.headphoneTip')}</span> : null}
      </div>
      <LevelMeter read={tracker.readMeter} active={tracker.running} label={t('audio.level')} />
      {clipping ? <p className="text-xs text-danger">{t('audio.quality.issues.clipping')}</p> : null}
      {quiet ? <p className="text-xs text-muted">{t('practice.quietHint')}</p> : null}
      {tracker.error ? (
        <p role="alert" className="text-sm text-danger">
          {t(`audio.errors.${tracker.error.code}`)}
        </p>
      ) : null}
    </div>
  );
}
