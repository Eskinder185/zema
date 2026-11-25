import { CheckCircle2, CircleAlert, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioCapabilities } from './useAudioCapabilities';

export function CapabilityPanel({ refreshKey }: { refreshKey?: unknown }) {
  const { t } = useTranslation();
  const caps = useAudioCapabilities(refreshKey);
  if (!caps) return <p className="text-sm text-muted">{t('common.loading')}</p>;
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 font-medium">
        {caps.canAnalyseMicrophone ? (
          <CheckCircle2 aria-hidden="true" className="size-5 text-success" />
        ) : (
          <CircleAlert aria-hidden="true" className="size-5 text-danger" />
        )}
        {caps.canAnalyseMicrophone ? t('audio.supportOk') : t('audio.supportBlocked')}
      </p>
      {caps.issues.length ? (
        <ul className="space-y-1.5 text-sm">
          {caps.issues.map((issue) => (
            <li key={issue.code} className="flex items-start gap-2">
              {issue.severity === 'blocking' ? (
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
              ) : (
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
              )}
              <span className={issue.severity === 'blocking' ? 'text-danger' : 'text-muted'}>{t(`audio.issues.${issue.code}`)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
