import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { LayoutGrid, Library, Settings, ShieldCheck, MoreHorizontal, WifiOff, RefreshCw, DatabaseBackup, Download, CircleHelp } from 'lucide-react';
import { useModules } from './store';
import { MODULES } from './registry';
import { t } from '../i18n';
import { cx } from '../ui/kit';
import { useOnline, useSW } from '../platform/sw';
import { db } from '../db/db';

function useDbBlocked() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const h = () => {
      setBlocked(true);
    };
    db.on('versionchange', h);
    return () => db.on('versionchange').unsubscribe(h);
  }, []);
  return blocked;
}

export function Layout() {
  const modules = useModules() ?? [];
  const active = modules.filter((m) => m.status === 'active');
  const online = useOnline();
  const sw = useSW();
  const blocked = useDbBlocked();
  const loc = useLocation();
  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  const link = (to: string, label: string, Icon: React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>, color?: string) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      className={({ isActive }) => cx('flex items-center gap-3 h-10 px-3 rounded-xl text-[15px] transition', isActive ? 'bg-[var(--surface-2)] font-medium' : 'muted hover:text-[var(--text)] hover:bg-[var(--surface-2)]')}
    >
      <Icon size={18} style={color ? { color } : undefined} />
      {label}
    </NavLink>
  );

  return (
    <div className="min-h-dvh md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 card px-3 py-2">
        {t('nav.skip')}
      </a>
      <aside className="hidden md:flex md:flex-col w-64 shrink-0 border-e hairline h-dvh sticky top-0 p-3 gap-1" aria-label={t('nav.primary')}>
        <div className="flex items-center gap-2.5 px-3 py-3 mb-2">
          <img src="./favicon.svg" alt="" className="h-7 w-7" />
          <span className="font-semibold tracking-tight text-lg">LifeTrack</span>
        </div>
        <nav className="flex flex-col gap-0.5" aria-label={t('nav.primary')}>
          {link('/', t('nav.dashboard'), LayoutGrid)}
          {active.length > 0 && <div className="muted text-xs font-medium uppercase tracking-wider px-3 pt-4 pb-1">{t('nav.modules')}</div>}
          {active.map((m) => link(MODULES[m.id].path, t(`module.${m.id}.name`), MODULES[m.id].icon, MODULES[m.id].color))}
          <div className="muted text-xs font-medium uppercase tracking-wider px-3 pt-4 pb-1">{t('nav.app')}</div>
          {link('/library', t('nav.library'), Library)}
          {link('/backup', t('nav.backup'), DatabaseBackup)}
          {link('/settings', t('nav.settings'), Settings)}
          {link('/install', t('nav.install'), Download)}
          {link('/privacy', t('nav.privacy'), ShieldCheck)}
          {link('/help', t('nav.help'), CircleHelp)}
        </nav>
        <div className="mt-auto px-3 py-2 text-xs muted flex items-center gap-2">
          <span className={cx('h-2 w-2 rounded-full', online ? 'bg-emerald-500' : 'bg-amber-500')} />
          {online ? t('status.online') : t('status.offline')}
          {sw.offlineReady && <span>· {t('status.offlineReadyShort')}</span>}
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {(blocked || sw.needRefresh) && (
          <div role="alert" className="bg-[var(--text)] text-[var(--bg)] text-sm px-4 py-2.5 flex items-center justify-center gap-3 safe-top">
            <RefreshCw size={16} />
            <span>{blocked ? t('update.otherTab') : t('update.available')}</span>
            <button type="button" className="font-semibold underline underline-offset-2" onClick={() => (sw.needRefresh ? sw.update() : location.reload())}>
              {t('update.reload')}
            </button>
          </div>
        )}
        {!online && (
          <div className="surface-2 text-sm px-4 py-2 flex items-center justify-center gap-2 muted" role="status">
            <WifiOff size={14} /> {sw.offlineReady ? t('status.offlineWorking') : t('status.offlineNotReady')}
          </div>
        )}
        <main id="main" tabIndex={-1} className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 main-pad pb-28 md:pb-10 focus:outline-none">
          <Outlet />
        </main>
      </div>

      <nav aria-label={t('nav.primary')} className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t hairline bg-[var(--surface)]/90 backdrop-blur-xl safe-bottom">
        <div className="flex justify-around">
          {[{ to: '/', label: t('nav.home'), Icon: LayoutGrid, color: undefined as string | undefined }, ...active.slice(0, 4).map((m) => ({ to: MODULES[m.id].path, label: t(`module.${m.id}.short`), Icon: MODULES[m.id].icon, color: MODULES[m.id].color })), { to: '/more', label: t('nav.more'), Icon: MoreHorizontal, color: undefined }].map(({ to, label, Icon, color }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('flex flex-col items-center justify-center gap-0.5 min-w-14 h-16 px-1 text-[11px]', isActive ? 'font-semibold' : 'muted')}>
              {({ isActive }) => (
                <>
                  <Icon size={22} style={isActive && color ? { color } : undefined} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function MorePage() {
  const items = [
    ['/library', t('nav.library'), Library],
    ['/backup', t('nav.backup'), DatabaseBackup],
    ['/settings', t('nav.settings'), Settings],
    ['/install', t('nav.install'), Download],
    ['/privacy', t('nav.privacy'), ShieldCheck],
    ['/help', t('nav.help'), CircleHelp],
  ] as const;
  return (
    <div>
      <h1 className="text-2xl font-semibold mb-4">{t('nav.more')}</h1>
      <div className="card divide-y divide-[var(--border)]">
        {items.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} className="flex items-center gap-3 px-4 h-14 hover:bg-[var(--surface-2)] first:rounded-t-2xl last:rounded-b-2xl">
            <Icon size={20} className="muted" /> {label}
          </NavLink>
        ))}
      </div>
    </div>
  );
}
