import { useTranslation } from 'react-i18next';
import { Card, CardHeader } from '@zema/ui';
import { routeById } from '../app/routes';
import { usePreferences } from '../app/store';
import { CapabilityPanel } from '../features/audio/CapabilityPanel';
import { LatencyCalibration } from '../features/audio/LatencyCalibration';
import { MicrophonePanel } from '../features/audio/MicrophonePanel';
import { QualityCheck } from '../features/audio/QualityCheck';
import { TestRecording } from '../features/audio/TestRecording';
import { useMicrophone } from '../features/audio/useMicrophone';
import { PageHeader } from '../layout/PageHeader';

export default function AudioSetupPage() {
  const { t } = useTranslation();
  const route = routeById('audioSetup');
  const deviceId = usePreferences((s) => s.preferredInputDeviceId);
  const mic = useMicrophone(deviceId);
  return (
    <>
      <PageHeader title={t('audio.title')} description={t('audio.intro')} status={route.status} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card aria-labelledby="mic-heading">
            <CardHeader id="mic-heading" title={t('audio.device')} />
            <MicrophonePanel mic={mic} />
          </Card>
          <Card aria-labelledby="quality-heading">
            <CardHeader id="quality-heading" title={t('audio.quality.title')} />
            <QualityCheck mic={mic} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card aria-labelledby="support-heading">
            <CardHeader id="support-heading" title={t('audio.support')} />
            <CapabilityPanel refreshKey={mic.state} />
          </Card>
          <Card aria-labelledby="latency-heading">
            <CardHeader id="latency-heading" title={t('latency.title')} />
            <LatencyCalibration mic={mic} />
          </Card>
          <Card aria-labelledby="rec-heading">
            <CardHeader id="rec-heading" title={t('audio.recording.title')} />
            <TestRecording stream={mic.stream} />
          </Card>
        </div>
      </div>
    </>
  );
}
