import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { LayoutGrid, Library, Settings, ShieldCheck, MoreHorizontal, WifiOff, RefreshCw, DatabaseBackup, Download, CircleHelp, Flag, Gift, Users, Sun, PanelLeftClose, PanelLeftOpen, ChevronRight } from 'lucide-react';
import { useShagunSoon } from '../features/shagun/ShagunPage';
import { useModules } from './store';
import { MODULES } from './registry';
import { t, tp } from '../i18n';
import { cx } from '../ui/kit';
import { useOnline, useSW } from '../platform/sw';
import { db } from '../db/db';

type IconT = React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties; strokeWidth?: number }>;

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

function useCollapsed(): [boolean, () => void] {
  const [c, setC] = useState(() => {
    try {
      return localStorage.getItem('lt.sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setC((v) => {
      try {
        localStorage.setItem('lt.sidebar', v ? 'open' : 'collapsed');
      } catch {
        /* ignore */
      }
      return !v;
    });
  return [c, toggle];
}

function SoonBadge({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cx('min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-semibold flex items-center justify-center num', className)} aria-label={tp('shagun.soonBadge', n)}>
      {n}
    </span>
  );
}

export function Layout() {
  const modules = useModules() ?? [];
  const active = modules.filter((m) => m.status === 'active');
  const online = useOnline();
  const sw = useSW();
  const blocked = useDbBlocked();
  const loc = useLocation();
  const [collapsed, toggleCollapsed] = useCollapsed();
  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  const soon = useShagunSoon().length;
  const link = (to: string, label: string, Icon: IconT, color?: string, badge?: number) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      title={label}
      className={({ isActive }) =>
        cx(
          'press group/link relative flex items-center gap-3 h-10 rounded-xl text-[14.5px] justify-center lg:justify-start lg:px-3 group-data-[collapsed=true]/side:lg:justify-center group-data-[collapsed=true]/side:lg:px-0',
          isActive ? 'bg-surface text-fg font-semibold shadow-e1 border border-line' : 'text-fg-2 hover:text-fg hover:bg-surface-2 border border-transparent',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={18} strokeWidth={isActive ? 2.25 : 2} style={color ? { color } : undefined} className={color ? undefined : isActive ? 'text-fg' : 'text-muted'} />
          <span className="flex-1 truncate hidden lg:inline group-data-[collapsed=true]/side:lg:hidden">{label}</span>
          {!!badge && <SoonBadge n={badge} className="absolute top-0.5 end-0.5 lg:static group-data-[collapsed=true]/side:lg:absolute" />}
        </>
      )}
    </NavLink>
  );
  const heading = (label: string) => (
    <div className="t-caps text-muted px-3 pt-5 pb-1.5 hidden lg:block group-data-[collapsed=true]/side:lg:hidden">{label}</div>
  );
  const divider = <div aria-hidden className="my-2 mx-3 h-px bg-line lg:hidden group-data-[collapsed=true]/side:lg:block" />;

  const tabItems = [{ to: '/', label: t('nav.home'), Icon: LayoutGrid as IconT, color: undefined as string | undefined }, ...active.slice(0, 4).map((m) => ({ to: MODULES[m.id].path, label: t(`module.${m.id}.short`), Icon: MODULES[m.id].icon as IconT, color: MODULES[m.id].color })), { to: '/more', label: t('nav.more'), Icon: MoreHorizontal as IconT, color: undefined }];
  const activeTab = tabItems.findIndex((x) => (x.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(x.to)));

  return (
    <div className="min-h-dvh sm:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 card px-3 py-2">
        {t('nav.skip')}
      </a>
      <aside
        data-collapsed={collapsed}
        className="group/side hidden sm:flex sm:flex-col shrink-0 h-dvh sticky top-0 border-e border-line bg-bg w-[76px] lg:w-[260px] data-[collapsed=true]:lg:w-[76px] transition-[width] duration-300 ease-out-expo safe-top"
        aria-label={t('nav.primary')}
      >
        <div className="flex items-center gap-2.5 h-16 px-[22px] lg:px-5 group-data-[collapsed=true]/side:lg:px-[22px] shrink-0">
          <img src="./favicon.svg" alt="" className="h-8 w-8 rounded-[10px] shadow-e2" />
          <span className="font-bold tracking-[-0.02em] text-[17px] hidden lg:inline group-data-[collapsed=true]/side:lg:hidden">LifeTrack</span>
        </div>
        <nav className="flex flex-col gap-0.5 px-3 overflow-y-auto no-scrollbar flex-1 pb-3" aria-label={t('nav.primary')}>
          {link('/', t('nav.dashboard'), LayoutGrid)}
          {active.length > 0 && heading(t('nav.modules'))}
          {active.length > 0 && divider}
          {active.map((m) => link(MODULES[m.id].path, t(`module.${m.id}.name`), MODULES[m.id].icon, MODULES[m.id].color))}
          {heading(t('nav.plan'))}
          {divider}
          {link('/today', t('nav.today'), Sun)}
          {link('/timeline', t('nav.timeline'), Flag, 'var(--plan)')}
          {link('/shagun', t('nav.shagun'), Gift, 'var(--wedding)', soon)}
          {link('/family', t('nav.family'), Users, 'var(--plan)')}
          {heading(t('nav.app'))}
          {divider}
          {link('/library', t('nav.library'), Library)}
          {link('/backup', t('nav.backup'), DatabaseBackup)}
          {link('/settings', t('nav.settings'), Settings)}
          {link('/install', t('nav.install'), Download)}
          {link('/privacy', t('nav.privacy'), ShieldCheck)}
          {link('/help', t('nav.help'), CircleHelp)}
        </nav>
        <div className="border-t border-line px-3 py-3 flex items-center gap-2 lg:justify-between justify-center group-data-[collapsed=true]/side:lg:justify-center group-data-[collapsed=true]/side:lg:flex-col">
          <span className="text-xs muted flex items-center gap-2 lg:px-2 group-data-[collapsed=true]/side:lg:px-0" title={online ? t('status.online') : t('status.offline')}>
            <span className={cx('h-2 w-2 rounded-full ring-4', online ? 'bg-emerald-500 ring-emerald-500/15' : 'bg-amber-500 ring-amber-500/15')} />
            <span className="hidden lg:inline group-data-[collapsed=true]/side:lg:hidden">
              {online ? t('status.online') : t('status.offline')}
              {sw.offlineReady && <> · {t('status.offlineReadyShort')}</>}
            </span>
          </span>
          <button type="button" onClick={toggleCollapsed} aria-pressed={collapsed} aria-label={collapsed ? t('nav.expand') : t('nav.collapse')} title={collapsed ? t('nav.expand') : t('nav.collapse')} className="press hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg">
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {(blocked || sw.needRefresh) && (
          <div role="alert" className="bg-[var(--inverse)] text-[var(--on-inverse)] text-sm px-4 py-2.5 flex items-center justify-center gap-3 safe-top">
            <RefreshCw size={16} />
            <span>{blocked ? t('update.otherTab') : t('update.available')}</span>
            <button type="button" className="font-semibold underline underline-offset-2" onClick={() => (sw.needRefresh ? sw.update() : location.reload())}>
              {t('update.reload')}
            </button>
          </div>
        )}
        {!online && (
          <div className="bg-warning-soft text-sm px-4 py-2 flex items-center justify-center gap-2 text-fg-2" role="status">
            <WifiOff size={14} /> {sw.offlineReady ? t('status.offlineWorking') : t('status.offlineNotReady')}
          </div>
        )}
        <main id="main" tabIndex={-1} className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 main-pad pb-32 sm:pb-16 focus:outline-none">
          <div key={loc.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>

      <nav aria-label={t('nav.primary')} className="sm:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line glass safe-bottom">
        <div className="relative flex">
          {activeTab >= 0 && (
            <span aria-hidden className="absolute top-1.5 h-[52px] transition-transform duration-300 ease-out-expo" style={{ width: `${100 / tabItems.length}%`, transform: `translateX(${activeTab * 100}%)` }}>
              <span className="absolute inset-x-2 inset-y-0 rounded-2xl bg-surface-2" />
              <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[3px] w-6 rounded-full" style={{ background: tabItems[activeTab]!.color ?? 'var(--text)' }} />
            </span>
          )}
          {tabItems.map(({ to, label, Icon, color }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('press relative flex-1 flex flex-col items-center justify-center gap-0.5 h-16 px-1 text-[11px] tracking-tight', isActive ? 'font-semibold text-fg' : 'text-muted')}>
              {({ isActive }) => (
                <>
                  {to === '/more' && <SoonBadge n={soon} className="absolute top-2 end-[22%] min-w-4 h-4 text-[10px]" />}
                  <Icon size={22} strokeWidth={isActive ? 2.3 : 1.9} style={isActive && color ? { color } : undefined} />
                  <span className="truncate max-w-full">{label}</span>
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
  const soon = useShagunSoon().length;
  const groups: { title: string; items: [string, string, IconT, string][] }[] = [
    {
      title: t('nav.plan'),
      items: [
        ['/today', t('nav.today'), Sun, 'var(--warning)'],
        ['/timeline', t('nav.timeline'), Flag, 'var(--plan)'],
        ['/shagun', t('nav.shagun'), Gift, 'var(--wedding)'],
        ['/family', t('nav.family'), Users, 'var(--plan)'],
      ],
    },
    {
      title: t('nav.app'),
      items: [
        ['/library', t('nav.library'), Library, 'var(--habits)'],
        ['/backup', t('nav.backup'), DatabaseBackup, 'var(--finance)'],
        ['/settings', t('nav.settings'), Settings, '#71717a'],
        ['/install', t('nav.install'), Download, 'var(--accent)'],
        ['/privacy', t('nav.privacy'), ShieldCheck, 'var(--finance)'],
        ['/help', t('nav.help'), CircleHelp, 'var(--grocery)'],
      ],
    },
  ];
  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.03em] mb-6">{t('nav.more')}</h1>
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.title}>
            <h2 className="t-caps text-muted px-1 mb-2">{g.title}</h2>
            <div className="card overflow-hidden divide-y divide-[var(--border)] stagger">
              {g.items.map(([to, label, Icon, color]) => (
                <NavLink key={to} to={to} className="press flex items-center gap-3.5 px-4 h-14 hover:bg-surface-2">
                  <span className="h-8 w-8 rounded-[10px] flex items-center justify-center text-white shadow-e1" style={{ background: color }}>
                    <Icon size={17} />
                  </span>
                  <span className="flex-1 font-medium">{label}</span>
                  {to === '/shagun' && <SoonBadge n={soon} />}
                  <ChevronRight size={18} className="text-faint rtl:rotate-180" />
                </NavLink>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
