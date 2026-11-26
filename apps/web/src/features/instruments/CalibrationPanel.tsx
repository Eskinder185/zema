import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { analyzeStrikes, estimateNoiseFloor, groupShakeBursts, trainStrikeClassifier } from '@zema/audio-engine';
import type { AudioFrame, CalibrationSample, StrikeClassifier } from '@zema/audio-engine';
import { Button, StatusBadge } from '@zema/ui';
import { usePreferences, useProfile } from '../../app/store';
import { useLiveTracker } from '../audio/useLiveTracker';
import { MicBar } from '../practice/MicBar';

const RECORD_SECONDS = 6;

/**
 * Records strikes from the learner's OWN instrument. Kebero: two labelled sets (left/right head position)
 * to test whether classes are separable; if they are not, evaluation stays timing-only. Tsenatsil: shake detection check.
 */
export function CalibrationPanel({ instrument }: { instrument: 'kebero' | 'tsenatsil' }) {
  const { t } = useTranslation();
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const tracker = useLiveTracker(deviceId);
  const set = useProfile((s) => s.set);
  const stored = useProfile((s) => s.strikeCalibrations[instrument]);
  const labels = instrument === 'kebero' ? ['left', 'right'] : ['shake'];
  const [recording, setRecording] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const samples = useRef<CalibrationSample[]>([]);
  const noise = useRef(0);
  const [verdict, setVerdict] = useState<StrikeClassifier | null>(null);

  const record = async (label: string) => {
    if (!tracker.running) return;
    setRecording(label);
    const blocks: AudioFrame[] = [];
    const off = tracker.subscribeBlocks((f) => blocks.push(f));
    await new Promise((r) => setTimeout(r, RECORD_SECONDS * 1000));
    off();
    setRecording(null);
    if (!blocks.length) return;
    const sr = blocks[0]!.sampleRate;
    const first = blocks[0]!.frameIndex;
    const last = blocks[blocks.length - 1]!;
    const sig = new Float32Array(last.frameIndex + last.samples.length - first);
    for (const b of blocks) sig.set(b.samples, b.frameIndex - first);
    noise.current = Math.max(noise.current, estimateNoiseFloor(sig, sr));
    const strikes = analyzeStrikes(sig, sr, { minInterOnsetSeconds: instrument === 'tsenatsil' ? 0.015 : 0.06 });
    const events = instrument === 'tsenatsil' ? groupShakeBursts(strikes) : strikes;
    samples.current = [...samples.current.filter((s) => s.label !== label), ...strikes.map((s) => ({ label, features: s.features }))];
    setCounts((c) => ({ ...c, [label]: events.length }));
  };

  const finish = () => {
    const clf = instrument === 'kebero' ? trainStrikeClassifier(samples.current) : null;
    setVerdict(clf);
    set({
      strikeCalibrations: {
        ...useProfile.getState().strikeCalibrations,
        [instrument]: { classifier: clf, detected: counts, noiseFloor: noise.current, thresholdMultiplier: noise.current > 0.01 ? 2.2 : 1.5, measuredAt: new Date().toISOString() },
      },
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t(`inst.calib.${instrument}Intro`, { s: RECORD_SECONDS })}</p>
      <MicBar tracker={tracker} />
      <ul className="space-y-2">
        {labels.map((l) => (
          <li key={l} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
            <span className="min-w-32 font-medium">{t(`inst.calib.step.${l}`)}</span>
            <Button size="sm" onClick={() => void record(l)} disabled={!tracker.running || recording !== null}>
              {recording === l ? t('inst.calib.recording') : t('inst.calib.record', { s: RECORD_SECONDS })}
            </Button>
            <span role="status" className="text-sm tabular-nums" data-testid={`calib-count-${l}`}>
              {counts[l] === undefined ? '—' : t('inst.calib.detected', { n: counts[l] })}
            </span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={finish} disabled={recording !== null || labels.some((l) => counts[l] === undefined)}>
        {t('inst.calib.save')}
      </Button>
      {verdict ? (
        <p role="status" className="text-sm">
          {verdict.usable ? t('inst.calib.usable', { sep: verdict.separability.toFixed(1) }) : t(`inst.calib.notUsable.${verdict.reason}`)}
        </p>
      ) : null}
      {stored ? (
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="calib-stored">
          <StatusBadge status={stored.classifier?.usable ? 'available' : 'partial'}>{stored.classifier?.usable ? t('inst.calib.modeClasses') : t('inst.calib.modeTiming')}</StatusBadge>
          {new Date(stored.measuredAt).toLocaleString()}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const c = { ...useProfile.getState().strikeCalibrations };
              delete c[instrument];
              set({ strikeCalibrations: c });
              setVerdict(null);
            }}
          >
            {t('latency.clear')}
          </Button>
        </p>
      ) : null}
      <p className="text-xs text-muted">{t('inst.calib.honesty')}</p>
    </div>
  );
}
