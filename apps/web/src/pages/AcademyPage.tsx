import { Mic } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { getAcademy, getInstrument } from '@zema/content';
import { QENETS } from '@zema/music-engine';
import { Card, CardHeader, StatusBadge, buttonClasses } from '@zema/ui';
import { routeById } from '../app/routes';
import { usePreferences } from '../app/store';
import { PageHeader } from '../layout/PageHeader';
import { isInstrumentAcademy } from '../features/instruments/academies';
import InstrumentAcademyPage from './InstrumentAcademyPage';
import NotFoundPage from './NotFoundPage';

export default function AcademyPage() {
  const { academyId = '' } = useParams();
  const { t } = useTranslation();
  const lang = usePreferences((s) => s.language);
  const academy = getAcademy(academyId);
  if (!academy) return <NotFoundPage />;
  if (isInstrumentAcademy(academy.id)) return <InstrumentAcademyPage instrument={academy.id} />;
  const route = routeById(academy.id);
  const instrument = getInstrument(academy.instrumentId);

  return (
    <>
      <PageHeader
        title={academy.name[lang]}
        native={lang === 'en' ? academy.name.native : undefined}
        description={academy.tagline[lang]}
        status={route.status}
        phase={route.phase}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card aria-labelledby="focus-title">
            <CardHeader id="focus-title" title={t('academy.focusAreas')} />
            <ul className="grid gap-2 sm:grid-cols-2">
              {academy.focusAreas.map((f) => (
                <li key={f.en} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2.5 text-sm">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rotate-45 bg-accent" />
                  {f[lang]}
                </li>
              ))}
            </ul>
          </Card>
          <Card aria-labelledby="curriculum-title">
            <CardHeader
              id="curriculum-title"
              title={t('academy.curriculum')}
              action={<StatusBadge status="review">{t('common.pendingReview')}</StatusBadge>}
            />
            <p className="text-sm text-muted">{t('academy.curriculumPending')}</p>
            <ol className="mt-4 grid gap-2 sm:grid-cols-2">
              {academy.levels.map((level, i) => (
                <li key={level} className="flex items-center gap-3 rounded-lg border border-dashed border-border-strong px-3 py-2.5 text-sm">
                  <span className="inline-flex size-7 items-center justify-center rounded-full bg-surface-3 text-xs font-semibold tabular-nums">
                    {i + 1}
                  </span>
                  {t(`academy.levelNames.${level}`)}
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusBadge status="planned">{t('academy.lessonsPhase', { phase: academy.lessonsPlannedPhase })}</StatusBadge>
              <StatusBadge status="planned">{t('academy.practicePhase', { phase: academy.practicePlannedPhase })}</StatusBadge>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {instrument ? (
            <Card aria-labelledby="instrument-title">
              <CardHeader id="instrument-title" title={`${t('academy.instrument')}: ${instrument.name[lang]}`} />
              {instrument.description ? <p className="text-sm text-muted">{instrument.description[lang]}</p> : null}
              {instrument.tuningProfiles.length ? (
                <>
                  <h3 className="mt-4 mb-2 text-sm font-semibold">{t('academy.tuningProfiles')}</h3>
                  <ul className="space-y-2 text-sm">
                    {instrument.tuningProfiles.map((p) => {
                      const q = QENETS.find((x) => x.id === p.qenet);
                      return (
                        <li key={p.id} className="rounded-lg bg-surface-2 px-3 py-2">
                          <span className="font-medium">{q ? q.name[lang] : instrument.name[lang]}</span>
                          <span className="block text-xs text-muted">
                            {p.status === 'approximation-published' ? t('academy.tuningApproximation') : t('academy.tuningExpert')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}
            </Card>
          ) : null}
          <Card aria-labelledby="prepare-title">
            <CardHeader id="prepare-title" title={t('academy.prepare')} />
            <Link to="/settings/audio" className={buttonClasses('primary', 'md', 'w-full')}>
              <Mic aria-hidden="true" className="size-4" />
              {t('academy.prepareAudio')}
            </Link>
          </Card>
        </div>
      </div>
    </>
  );
}
