import { Circle, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SessionRecorder, pickRecorderMimeType } from '@zema/audio-engine';
import { Button } from '@zema/ui';

const TAKE_SECONDS = 5;

/** Records a short local take for listening back. Nothing is uploaded. */
export function TestRecording({ stream }: { stream: MediaStream | null }) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const recorderRef = useRef<SessionRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supported = typeof MediaRecorder !== 'undefined' && pickRecorderMimeType() !== null;

  // Revoke object URLs and stop recording on unmount / stream change.
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, [stream]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);

  if (!supported) return <p className="text-sm text-muted">{t('audio.recording.unsupported')}</p>;

  const record = () => {
    if (!stream) return;
    setUrl(null);
    const rec = new SessionRecorder(stream);
    recorderRef.current = rec;
    rec.start();
    setRecording(true);
    timerRef.current = setTimeout(async () => {
      try {
        const take = await rec.stop();
        setUrl(URL.createObjectURL(take.blob));
      } finally {
        setRecording(false);
        recorderRef.current = null;
      }
    }, TAKE_SECONDS * 1000);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('audio.recording.intro')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={record} disabled={!stream || recording}>
          <Circle aria-hidden="true" className={recording ? 'size-4 fill-danger text-danger' : 'size-4'} />
          {recording ? t('audio.recording.recording') : t('audio.recording.record')}
        </Button>
        {url ? (
          <Button variant="ghost" onClick={() => setUrl(null)}>
            <Trash2 aria-hidden="true" className="size-4" />
            {t('audio.recording.discard')}
          </Button>
        ) : null}
      </div>
      {url ? (
        // eslint-disable-next-line jsx-a11y/media-has-caption -- user's own voice test take; no speech content to caption
        <audio controls src={url} className="w-full" aria-label={t('audio.recording.playback')} />
      ) : null}
    </div>
  );
}
