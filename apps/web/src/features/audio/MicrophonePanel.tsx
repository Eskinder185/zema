import { AlertTriangle, Mic, MicOff, RefreshCw } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { estimateReportedLatency } from '@zema/audio-engine';
import { Button, LevelMeter, SpectrumView, WaveformView, cn } from '@zema/ui';
import { usePreferences } from '../../app/store';
import { useAudioInputs } from './useMicrophone';
import type { useMicrophone } from './useMicrophone';

type Mic = ReturnType<typeof useMicrophone>;

const STATE_TONE: Record<string, string> = {
  running: 'bg-success',
  requesting: 'bg-accent',
  suspended: 'bg-accent',
  interrupted: 'bg-warning',
  ended: 'bg-warning',
  error: 'bg-danger',
};

/** Device selection, start/stop, live meter and optional analyser views. */
export function MicrophonePanel({ mic, showAnalysis = true }: { mic: Mic; showAnalysis?: boolean }) {
  const { t } = useTranslation();
  const selectId = useId();
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const setPrefs = usePreferences((s) => s.set);
  const { devices, refresh } = useAudioInputs(mic.state);
  const running = mic.state === 'running' || mic.state === 'suspended' || mic.state === 'interrupted';
  const selected = devices.find((d) => d.deviceId === deviceId);
  const activeLabel = mic.trackInfo?.label ?? selected?.label ?? '';
  const bluetooth = selected?.bluetoothSuspected || /bluetooth|airpods|headset|hands-?free/i.test(activeLabel);
  const latency = running ? estimateReportedLatency(mic.context, mic.trackInfo?.reportedLatency) : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium">
            {t('audio.device')}
          </label>
          <div className="flex gap-2">
            <select
              id={selectId}
              className="field-select"
              value={deviceId ?? ''}
              onChange={(e) => setPrefs({ preferredInputDeviceId: e.target.value || null })}
              disabled={running}
            >
              <option value="">{t('audio.defaultDevice')}</option>
              {devices
                .filter((d) => d.deviceId && d.deviceId !== 'default')
                .map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
            </select>
            <Button variant="secondary" onClick={() => void refresh()} aria-label={t('audio.refreshDevices')} title={t('audio.refreshDevices')}>
              <RefreshCw aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
        {running ? (
          <Button variant="secondary" size="lg" onClick={() => void mic.stop()}>
            <MicOff aria-hidden="true" className="size-5" />
            {t('audio.stopMic')}
          </Button>
        ) : (
          <Button size="lg" onClick={() => void mic.start()} disabled={mic.state === 'requesting'}>
            <Mic aria-hidden="true" className="size-5" />
            {t('audio.startMic')}
          </Button>
        )}
      </div>

      {mic.state === 'idle' ? <p className="text-sm text-muted">{t('audio.permissionPrompt')}</p> : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" role="status" aria-live="polite">
        <span className="inline-flex items-center gap-2 font-medium">
          <span aria-hidden="true" className={cn('size-2.5 rounded-full', STATE_TONE[mic.state] ?? 'bg-muted')} />
          {t(`audio.state.${mic.state}`)}
        </span>
        {running && activeLabel ? (
          <span className="text-muted">
            {t('audio.trackLabel')}: {activeLabel}
          </span>
        ) : null}
        {running && mic.trackInfo ? (
          <span className="text-muted tabular-nums">
            {t('audio.sampleRate')}: {(mic.trackInfo.sampleRate / 1000).toFixed(1)} kHz
          </span>
        ) : null}
      </div>

      {mic.state === 'suspended' || mic.state === 'interrupted' ? (
        <Button variant="secondary" onClick={() => void mic.resume()}>
          {t('audio.resume')}
        </Button>
      ) : null}

      {mic.error ? (
        <div role="alert" className="flex gap-3 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{t(`audio.errors.${mic.error.code}`)}</p>
        </div>
      ) : null}

      {bluetooth ? (
        <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{t('audio.bluetoothWarning')}</p>
        </div>
      ) : null}

      <div>
        <div className="mb-1.5 flex items-baseline justify-between text-sm">
          <span className="font-medium">{t('audio.level')}</span>
          <span className="text-muted tabular-nums">
            {t('audio.detectedPitch')}:{' '}
            <strong className="text-fg">
              {mic.pitch ? `${mic.pitch.label} · ${mic.pitch.frequencyHz.toFixed(1)} Hz` : t('audio.noPitch')}
            </strong>
          </span>
        </div>
        <LevelMeter read={mic.readLevel} active={running} label={t('audio.level')} />
      </div>

      {showAnalysis ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('audio.waveform')}</p>
            <WaveformView analyser={mic.analyser} label={t('audio.waveform')} />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('audio.spectrum')}</p>
            <SpectrumView analyser={mic.analyser} label={t('audio.spectrum')} />
          </div>
        </div>
      ) : null}

      {showAnalysis && running ? (
        <div className="rounded-lg bg-surface-2 p-3 text-sm">
          <p>
            <span className="font-medium">{t('audio.latency')}: </span>
            <span className="tabular-nums">
              {latency?.totalMs != null ? `${latency.totalMs.toFixed(0)} ms` : t('audio.latencyUnknown')}
            </span>
          </p>
          {latency?.highLatencySuspected ? <p className="mt-1 text-warning">{t('audio.highLatency')}</p> : null}
          <p className="mt-1 text-xs text-muted">{t('audio.latencyNote')}</p>
        </div>
      ) : null}
    </div>
  );
}
