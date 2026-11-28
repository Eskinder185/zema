import * as Dialog from '@radix-ui/react-dialog';
import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MotifBand, ZemaMark, cn } from '@zema/ui';
import { MOBILE_TABS } from '../app/routes';
import { ApiStatusPill, LanguageToggle, ThemeToggle } from './Controls';
import { NavItems } from './NavItems';
import { StatusBanners } from './StatusBanners';

function Brand() {
  const { t } = useTranslation();
  return (
    <Link to="/" className="flex items-center gap-3 rounded-lg">
      <ZemaMark />
      <span className="leading-tight">
        <span className="block font-display text-lg font-semibold tracking-wide">ZEMA</span>
        <span className="block font-ethiopic text-xs text-muted" lang="am">
          ዜማ
        </span>
      <span className="sr-only">{` — ${t('nav.home')}`}</span>
      </span>
    </Link>
  );
}

function MoreSheet() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium text-muted data-[state=open]:text-fg"
        >
          <Menu aria-hidden="true" className="size-5" />
          {t('nav.more')}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="font-display text-lg font-semibold">{t('nav.more')}</Dialog.Title>
            <Dialog.Close className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-surface-2" aria-label={t('nav.closeMenu')}>
              <X aria-hidden="true" className="size-5" />
            </Dialog.Close>
          </div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <LanguageToggle />
            <ThemeToggle />
          </div>
          <nav aria-label={t('nav.primary')}>
            <NavItems onNavigate={() => setOpen(false)} />
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function BottomNav() {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('nav.mobile')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="flex">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <li key={tab.id} className="flex flex-1">
              <NavLink
                to={tab.path}
                end={tab.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium',
                    isActive ? 'text-fg' : 'text-muted',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('rounded-full px-3 py-0.5', isActive && 'bg-accent-soft')}>
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    {t(tab.labelKey)}
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
        <li className="flex flex-1">
          <MoreSheet />
        </li>
      </ul>
    </nav>
  );
}

/** Moves focus to <main> and scrolls to top on navigation (screen-reader friendly). */
function useRouteFocus() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  // Compare with the previous path (not a "first render" flag) so StrictMode's double effects are harmless.
  const previousPath = useRef(location.pathname);
  useEffect(() => {
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);
  return mainRef;
}

export function AppShell() {
  const { t } = useTranslation();
  const mainRef = useRouteFocus();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <a href="#main" className="skip-link">
        {t('app.skipToContent')}
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-surface lg:flex">
        <div className="px-5 pt-5 pb-3">
          <Brand />
        </div>
        <MotifBand className="opacity-70" height={10} />
        <nav aria-label={t('nav.primary')} className="flex-1 overflow-y-auto px-3 py-4">
          <NavItems />
        </nav>
        <div className="border-t border-border px-5 py-3">
          <ApiStatusPill />
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-bg/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <Brand />
          <LanguageToggle />
        </header>
        <div className="hidden items-center justify-between gap-4 border-b border-border px-10 py-3 lg:flex">
          <p className="text-xs text-muted">{t('app.phaseBanner')}</p>
          <div className="flex items-center gap-3">
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
        <StatusBanners />
        <main id="main" ref={mainRef} tabIndex={-1} className="flex-1 px-4 pt-6 pb-28 outline-none sm:px-6 lg:px-10 lg:pb-14">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
        <BottomNav />
      </div>
    </div>
  );
}
