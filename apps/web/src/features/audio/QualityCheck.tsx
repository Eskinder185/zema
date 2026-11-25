import { CheckCircle2, CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assessMicrophoneQuality, computeBlockLevel } from '@zema/audio-engine';
import type { BlockLevel, MicQualityReport } from '@zema/audio-engine';
import { Button, cn } from '@zema/ui';
import { useProfile } from '../../app/store';
import type { useMicrophone } from './useMicrophone';

type Mic = ReturnType<typeof useMicrophone>;
type Phase = 'idle' | 'silence' | 'voice' | 'done';

/** Phase durations on the audio clock (seconds). The first 0.3 s of each phase is discarded. */
const QUALITY_PHASES = { silence: 3, voice: 4, settle: 0.3 } as const;

export function QualityCheck({ mic, onComplete }: { mic: Mic; onComplete?: (r: MicQualityReport) => void }) {
  const { t } = useTranslation();
  const setProfile = useProfile((s) => s.set);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<MicQualityReport | null>(null);
  const run = useRef<{ start: number; silence: BlockLevel[]; voice: BlockLevel[] } | null>(null);
  const running = mic.state === 'running';
  // If the microphone stops mid-check the run is abandoned (derived, not stored).
  const measuring = phase === 'silence' || phase === 'voice';
  const effectivePhase: Phase = measuring && !running ? 'idle' : phase;

  useEffect(() => {
    if (effectivePhase !== 'silence' && effectivePhase !== 'voice') return;
    const unsubscribe = mic.subscribe((frame) => {
      const r = run.current;
      if (!r) return;
      const t0 = frame.frameIndex / frame.sampleRate;
      if (r.start < 0) r.start = t0;
      const elapsed = t0 - r.start;
      const { silence, voice, settle } = QUALITY_PHASES;
      const level = computeBlockLevel(frame.samples);
      if (elapsed < silence) {
        if (elapsed >= settle) r.silence.push(level);
        setProgress(elapsed / (silence + voice));
      } else if (elapsed < silence + voice) {
        setPhase('voice');
        if (elapsed - silence >= settle) r.voice.push(level);
        setProgress(elapsed / (silence + voice));
      } else {
        run.current = null;
        const result = assessMicrophoneQuality(r.silence, r.voice);
        setReport(result);
        setPhase('done');
        setProgress(1);
        setProfile({
          micCheck: {
            verdict: result.verdict,
            noiseFloorDbfs: result.noiseFloorDbfs,
            voiceLevelDbfs: result.voiceLevelDbfs,
            snrDb: result.snrDb,
            issues: result.issues,
            deviceLabel: mic.trackInfo?.label ?? '',
            checkedAt: new Date().toISOString(),
          },
        });
        onComplete?.(result);
      }
    });
    return unsubscribe;
  }, [effectivePhase, mic, setProfile, onComplete]);

  const begin = () => {
    run.current = { start: -1, silence: [], voice: [] };
    setReport(null);
    setProgress(0);
    setPhase('silence');
  };

  const active = effectivePhase === 'silence' || effectivePhase === 'voice';
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('audio.quality.intro')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={begin} disabled={!running || active}>
          {t('audio.quality.start')}
        </Button>
        {!running ? <span className="text-sm text-muted">{t('audio.quality.requiresMic')}</span> : null}
      </div>

      {active ? (
        <div aria-live="assertive" className="space-y-2">
          <p className="text-lg font-semibold">{effectivePhase === 'silence' ? t('audio.quality.silencePhase') : t('audio.quality.voicePhase')}</p>
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            aria-label={t('audio.quality.title')}
          >
            <div className="h-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
      ) : null}

      {report ? <QualityReportView report={report} /> : null}
    </div>
  );
}

export function QualityReportView({ report }: { report: Pick<MicQualityReport, 'verdict' | 'noiseFloorDbfs' | 'voiceLevelDbfs' | 'snrDb' | 'issues'> }) {
  const { t } = useTranslation();
  const good = report.verdict === 'good';
  return (
    <div
      role="status"
      className={cn(
        'rounded-xl border p-4',
        good ? 'border-success/30 bg-success-soft' : report.verdict === 'acceptable' ? 'border-accent/40 bg-accent-soft' : 'border-danger/30 bg-danger-soft',
      )}
    >
      <p className="flex items-center gap-2 font-semibold">
        {good ? <CheckCircle2 aria-hidden="true" className="size-5 text-success" /> : <CircleAlert aria-hidden="true" className="size-5 text-warning" />}
        {t('audio.quality.result')}: {t(`audio.quality.verdict.${report.verdict}`)}
      </p>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-muted">{t('audio.quality.noiseFloor')}</dt>
          <dd className="font-medium tabular-nums">{report.noiseFloorDbfs.toFixed(1)} dBFS</dd>
        </div>
        <div>
          <dt className="text-muted">{t('audio.quality.voiceLevel')}</dt>
          <dd className="font-medium tabular-nums">{report.voiceLevelDbfs.toFixed(1)} dBFS</dd>
        </div>
        <div>
          <dt className="text-muted">{t('audio.quality.snr')}</dt>
          <dd className="font-medium tabular-nums">{report.snrDb.toFixed(1)} dB</dd>
        </div>
      </dl>
      {report.issues.length ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          {report.issues.map((i) => (
            <li key={i}>{t(`audio.quality.issues.${i}`)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
