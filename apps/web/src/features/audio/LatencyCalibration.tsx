import { Timer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { analyseCalibration, planClicks, renderClick } from '@zema/audio-engine';
import type { AudioFrame } from '@zema/audio-engine';
import { Button } from '@zema/ui';
import { usePreferences } from '../../app/store';
import type { useMicrophone } from './useMicrophone';

type Mic = ReturnType<typeof useMicrophone>;

/** Click-train loopback calibration (speakers → microphone). Headphones prevent detection by design. */
export function LatencyCalibration({ mic }: { mic: Mic }) {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const [state, setState] = useState<'idle' | 'running' | 'failed' | 'done'>('idle');
  const run = async () => {
    const ctx = mic.context;
    if (!ctx) return;
    setState('running');
    const sr = ctx.sampleRate;
    const plan = planClicks(ctx.currentTime + 0.6, 8, 0.5);
    const click = renderClick(sr);
    const buf = ctx.createBuffer(1, click.length, sr);
    buf.copyToChannel(click as Float32Array<ArrayBuffer>, 0);
    for (const time of plan.times) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(time);
    }
    const blocks: AudioFrame[] = [];
    const off = mic.subscribe((frame) => blocks.push({ ...frame, samples: frame.samples.slice() }));
    await new Promise((r) => setTimeout(r, (plan.times[plan.times.length - 1]! - ctx.currentTime + 0.9) * 1000));
    off();
    if (!blocks.length) return setState('failed');
    const first = blocks[0]!.frameIndex;
    const total = blocks[blocks.length - 1]!.frameIndex + blocks[blocks.length - 1]!.samples.length - first;
    const captured = new Float32Array(total);
    for (const b of blocks) captured.set(b.samples, b.frameIndex - first);
    const result = analyseCalibration(captured, sr, first / sr, plan);
    if (!result) return setState('failed');
    prefs.set({ calibratedLatencyMs: Math.round(result.roundTripMs), calibratedDeviceLabel: mic.trackInfo?.label ?? null });
    setState('done');
  };
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">{t('latency.intro')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => void run()} disabled={mic.state !== 'running' || state === 'running'}>
          <Timer aria-hidden="true" className="size-4" />
          {state === 'running' ? t('latency.running') : t('latency.start')}
        </Button>
        {prefs.calibratedLatencyMs != null ? (
          <Button variant="ghost" size="sm" onClick={() => prefs.set({ calibratedLatencyMs: null, calibratedDeviceLabel: null })}>
            {t('latency.clear')}
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite">
        {state === 'failed' ? t('latency.failed') : prefs.calibratedLatencyMs != null ? t('latency.value', { ms: prefs.calibratedLatencyMs, device: prefs.calibratedDeviceLabel ?? '' }) : t('latency.none')}
      </p>
    </div>
  );
}
