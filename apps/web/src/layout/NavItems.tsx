import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { cn } from '@zema/ui';
import { APP_ROUTES, NAV_GROUP_ORDER } from '../app/routes';
import type { AppRoute } from '../app/routes';

function NavRow({ route, onNavigate }: { route: AppRoute; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const Icon = route.icon;
  return (
    <li>
      <NavLink
        to={route.path}
        end={route.path === '/' || route.path === '/settings'}
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'group flex min-h-10 items-center gap-3 rounded-lg px-3 text-[0.925rem] transition-colors',
            isActive ? 'bg-primary text-primary-fg' : 'text-fg hover:bg-surface-2',
          )
        }
      >
        <Icon aria-hidden="true" className="size-[1.1rem] shrink-0 opacity-90" />
        <span className="min-w-0 flex-1 truncate">{t(`nav.${route.id}`)}</span>
        {route.status === 'planned' ? (
          <span className="text-[0.7rem] font-medium tabular-nums opacity-70" title={t('common.plannedPhase', { phase: route.phase })}>
            <span aria-hidden="true">P{route.phase}</span>
            <span className="sr-only">{t('common.plannedPhase', { phase: route.phase })}</span>
          </span>
        ) : null}
      </NavLink>
    </li>
  );
}

/** Grouped navigation used by the desktop sidebar and the mobile "More" sheet. */
export function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      {NAV_GROUP_ORDER.map((group) => {
        const routes = APP_ROUTES.filter((r) => r.group === group);
        const headingId = `nav-group-${group}`;
        return (
          <div key={group}>
            <h2 id={headingId} className="mb-1.5 px-3 text-[0.7rem] font-semibold tracking-[0.08em] text-muted uppercase">
              {t(`nav.groups.${group}`)}
            </h2>
            <ul aria-labelledby={headingId} className="space-y-0.5">
              {routes.map((r) => (
                <NavRow key={r.id} route={r} onNavigate={onNavigate} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
