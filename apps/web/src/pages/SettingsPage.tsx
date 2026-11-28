import { Mic } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, Toggle, buttonClasses, cn } from '@zema/ui';
import { routeById } from '../app/routes';
import { useProfile, usePreferences } from '../app/store';
import type { ThemePreference } from '../app/store';
import { LanguageToggle } from '../layout/Controls';
import { OfflineStoragePanel } from '../features/pwa/OfflineStoragePanel';
import { PageHeader } from '../layout/PageHeader';

const THEMES: ThemePreference[] = ['system', 'light', 'dark'];

export default function SettingsPage() {
  const { t } = useTranslation();
  const prefs = usePreferences();
  const resetProfile = useProfile((s) => s.reset);
  const [resetDone, setResetDone] = useState(false);
  const route = routeById('settings');

  return (
    <>
      <PageHeader title={t('settings.title')} status={route.status} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card aria-labelledby="appearance">
          <CardHeader id="appearance" title={t('settings.appearance')} />
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-sm font-medium">{t('common.language')}</p>
              <LanguageToggle />
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t('common.theme')}</legend>
              <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
                {THEMES.map((theme) => (
                  <label
                    key={theme}
                    className={cn(
                      'flex min-h-10 cursor-pointer items-center rounded-md px-3 text-sm font-medium has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-focus',
                      prefs.theme === theme ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg',
                    )}
                  >
                    <input
                      type="radio"
                      name="theme"
                      value={theme}
                      checked={prefs.theme === theme}
                      onChange={() => prefs.set({ theme })}
                      className="sr-only"
                    />
                    {t(`common.${theme}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </Card>

        <Card aria-labelledby="a11y">
          <CardHeader id="a11y" title={t('settings.accessibility')} />
          <div className="divide-y divide-border">
            <Toggle
              label={t('settings.reducedMotion')}
              hint={t('settings.reducedMotionHint')}
              checked={prefs.reducedMotion}
              onCheckedChange={(v) => prefs.set({ reducedMotion: v })}
            />
            <Toggle
              label={t('settings.highContrast')}
              hint={t('settings.highContrastHint')}
              checked={prefs.highContrast}
              onCheckedChange={(v) => prefs.set({ highContrast: v })}
            />
            <Toggle label={t('settings.largeText')} checked={prefs.largeText} onCheckedChange={(v) => prefs.set({ largeText: v })} />
          </div>
        </Card>

        <Card aria-labelledby="practice-prefs">
          <CardHeader id="practice-prefs" title={t('settings.practice')} />
          <div className="space-y-3 text-sm">
            <label className="block">
              {t('settings.tolerance')}
              <select className="field-select mt-1" value={prefs.toleranceProfile} onChange={(e) => prefs.set({ toleranceProfile: e.target.value as typeof prefs.toleranceProfile })}>
                {(['beginner', 'intermediate', 'advanced'] as const).map((p) => <option key={p} value={p}>{t(`practice.profile.${p}`)}</option>)}
              </select>
            </label>
            <label className="block">
              {t('settings.detailMode')}
              <select className="field-select mt-1" value={prefs.detailMode} onChange={(e) => prefs.set({ detailMode: e.target.value as typeof prefs.detailMode })}>
                <option value="basic">{t('settings.basic')}</option>
                <option value="advanced">{t('settings.advanced')}</option>
              </select>
            </label>
            <Toggle label={t('studio.headphones')} hint={t('studio.headphonesHint')} checked={prefs.headphones} onCheckedChange={(v) => prefs.set({ headphones: v })} />
          </div>
        </Card>

        <Card aria-labelledby="audio">
          <CardHeader id="audio" title={t('settings.audio')} />
          <Link to="/settings/audio" className={buttonClasses('secondary')}>
            <Mic aria-hidden="true" className="size-4" />
            {t('settings.audioLink')}
          </Link>
        </Card>

        <Card aria-labelledby="data">
          <CardHeader id="data" title={t('settings.data')} description={t('settings.dataHint')} />
          <Button
            variant="danger"
            onClick={() => {
              if (window.confirm(t('settings.resetConfirm'))) {
                resetProfile();
                prefs.reset();
                setResetDone(true);
              }
            }}
          >
            {t('settings.resetProfile')}
          </Button>
          {resetDone ? (
            <p role="status" className="mt-3 text-sm text-success">
              {t('settings.resetDone')}
            </p>
          ) : null}
        </Card>
        <OfflineStoragePanel />
      </div>
    </>
  );
}
