import { useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Sparkles,
  Check,
  Plus,
  CheckCircle2,
  Wallet,
  Heart,
  ShoppingBasket,
  Gift,
  Flag,
  X,
} from 'lucide-react';
import { moveModule, savePrefs, setModuleStatus, useModules } from '../store';
import { useApp } from '../context';
import { MODULES } from '../registry';
import { t, tp } from '../../i18n';
import { Button, Card, IconButton, cx, Fab, ProgressRing, setIntent } from '../../ui/kit';
import { HabitsWidget } from '../../modules/habits/HabitsPage';
import { FinanceWidget } from '../../modules/finance/FinancePage';
import { WeddingWidget } from '../../modules/wedding/WeddingPage';
import { GroceryWidget } from '../../modules/grocery/GroceryPage';
import { MODULE_IDS, type ModuleId } from '../../db/types';
import { requestPersistence } from '../../platform/platform';
import { useSW } from '../../platform/sw';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { useShagunSoon, eventLabel, daysLabel } from '../../features/shagun/ShagunPage';
import { buildTimeline, nextMilestone } from '../../features/timeline/domain';
import { whenLabel } from '../../features/timeline/TimelinePage';
import { inMonth } from '../../modules/finance/domain';

/** Today summary: habits done/total, spending today, next wedding task, grocery items */
function useTodaySummary(today: string) {
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const logs = useLiveQuery(() => db.habitLogs.where('date').equals(today).toArray(), [today]);
  const txs = useLiveQuery(() => db.transactions.toArray(), []);
  const tasks = useLiveQuery(() => db.weddingTasks.filter((task) => !task.done).toArray(), []);
  const groceryItems = useLiveQuery(async () => {
    const lists = await db.groceryLists.filter((l) => !l.archivedAt).toArray();
    if (!lists.length) return 0;
    const counts = await Promise.all(lists.map((l) => db.groceryItems.where('listId').equals(l.id).filter((i) => !i.checked).count()));
    return counts.reduce((s, n) => s + n, 0);
  }, []);

  const totalHabits = habits?.length ?? 0;
  const doneHabits = logs?.length ?? 0;

  const todaySpent = txs
    ? inMonth(txs, today.slice(0, 7))
        .filter((tx) => tx.date === today && tx.type === 'expense')
        .reduce((s, tx) => s + tx.amountMinor, 0)
    : null;

  const nextTask = tasks?.[0] ?? null;
  const groceryLeft = groceryItems ?? 0;

  return { totalHabits, doneHabits, todaySpent, nextTask, groceryLeft };
}

function SummaryTiles({ activeIds }: { activeIds: ModuleId[] }) {
  const { today, money } = useApp();
  const { totalHabits, doneHabits, todaySpent, nextTask, groceryLeft } = useTodaySummary(today);
  const show = (id: ModuleId) => activeIds.includes(id);

  const tiles = [
    show('habits') && totalHabits > 0 && (
      <div key="habits" className="card p-4 flex flex-col items-center gap-2 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{ background: 'var(--habits)' }} />
        <ProgressRing value={(doneHabits / totalHabits) * 100} size={56} stroke={5} color="var(--habits)" track="var(--habits-soft)">
          <span className="text-[13px] font-semibold num" style={{ color: 'var(--habits-fg)' }}>{doneHabits}/{totalHabits}</span>
        </ProgressRing>
        <p className="text-xs text-center muted">{t('dash.habitsToday')}</p>
      </div>
    ),
    show('finance') && todaySpent !== null && (
      <div key="finance" className="card p-4 flex flex-col items-center gap-2 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{ background: 'var(--finance)' }} />
        <Wallet size={24} style={{ color: 'var(--finance-fg)' }} />
        <p className="text-sm font-semibold num" style={{ color: 'var(--finance-fg)' }}>{money(todaySpent, 'INR')}</p>
        <p className="text-xs text-center muted">{t('dash.spentToday')}</p>
      </div>
    ),
    show('wedding') && nextTask && (
      <div key="wedding" className="card p-4 flex flex-col items-center gap-2 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{ background: 'var(--wedding)' }} />
        <Heart size={24} style={{ color: 'var(--wedding-fg)' }} />
        <p className="text-sm font-semibold text-center line-clamp-2 leading-tight" style={{ color: 'var(--wedding-fg)' }}>{nextTask.title}</p>
        <p className="text-xs text-center muted">{t('dash.nextTask')}</p>
      </div>
    ),
    show('grocery') && (
      <div key="grocery" className="card p-4 flex flex-col items-center gap-2 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{ background: 'var(--grocery)' }} />
        <ShoppingBasket size={24} style={{ color: 'var(--grocery-fg)' }} />
        <p className="text-sm font-semibold num" style={{ color: 'var(--grocery-fg)' }}>{groceryLeft}</p>
        <p className="text-xs text-center muted">{t('dash.groceryLeft')}</p>
      </div>
    ),
  ].filter(Boolean);

  if (!tiles.length) return null;

  return (
    <div className={cx('grid gap-3 mb-6 stagger', tiles.length >= 4 ? 'grid-cols-4' : tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
      {tiles}
    </div>
  );
}

/** Cross-module "coming up" strip */
function ComingUp() {
  const soon = useShagunSoon();
  const { today, date } = useApp();
  const next = useLiveQuery(async () => nextMilestone(buildTimeline(await db.milestones.toArray(), await db.weddings.toArray(), today)) ?? null, [today]);
  if (!soon.length && !next) return null;
  return (
    <section aria-labelledby="coming-up" className="card p-4 sm:p-5 mb-4">
      <h2 id="coming-up" className="font-semibold mb-3 flex items-center gap-2 text-sm t-caps text-muted">
        {t('dash.comingUp')}
        {soon.length > 0 && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-xs font-semibold inline-flex items-center justify-center num" aria-label={tp('shagun.soonBadge', soon.length)}>
            {soon.length}
          </span>
        )}
      </h2>
      <ul className="space-y-2">
        {soon.slice(0, 4).map((e) => (
          <li key={e.contact.id + e.date.id}>
            <Link to="/shagun" className="flex items-center gap-3 text-sm hover:opacity-80 press rounded-lg -mx-1 px-1 py-1">
              <span className="h-7 w-7 rounded-lg flex items-center justify-center bg-rose-500/12 shrink-0">
                <Gift size={14} className="text-rose-500" />
              </span>
              <span className="flex-1 truncate">{e.contact.name} · {eventLabel(e)}</span>
              <span className="muted text-xs">{daysLabel(e.days)}</span>
            </Link>
          </li>
        ))}
        {next && (
          <li>
            <Link to="/timeline" className="flex items-center gap-3 text-sm hover:opacity-80 press rounded-lg -mx-1 px-1 py-1">
              <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: (next.color ?? '#8b5cf6') + '20' }}>
                <Flag size={14} style={{ color: next.color ?? 'var(--plan)' }} />
              </span>
              <span className="flex-1 truncate">{next.emoji} {next.title}</span>
              <span className="muted text-xs">{next.date ? date(next.date) : ''} · {whenLabel(next.daysAway)}</span>
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}

const WIDGETS: Record<ModuleId, () => React.ReactElement | null> = { habits: HabitsWidget, finance: FinanceWidget, wedding: WeddingWidget, grocery: GroceryWidget };

function greeting(): string {
  const h = new Date().getHours();
  return t(h < 12 ? 'dash.morning' : h < 18 ? 'dash.afternoon' : 'dash.evening');
}

function Welcome() {
  const [picked, setPicked] = useState<ModuleId[]>(['habits', 'finance']);
  const sw = useSW();
  return (
    <div className="max-w-2xl mx-auto fade-in">
      <div className="flex items-center gap-2 text-sm muted mb-3">
        <Sparkles size={16} /> {t('welcome.kicker')}
      </div>
      <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">{t('welcome.title')}</h1>
      <p className="muted mt-3 text-[15px] leading-relaxed">{t('welcome.body')}</p>
      <fieldset className="grid sm:grid-cols-2 gap-3 mt-6">
        <legend className="sr-only">{t('welcome.pick')}</legend>
        {MODULE_IDS.map((id) => {
          const M = MODULES[id];
          const on = picked.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id]))}
              className={cx('card card-hover p-4 text-start flex gap-3 items-start transition', on && 'ring-2')}
              style={on ? ({ '--tw-ring-color': M.color } as React.CSSProperties) : undefined}
            >
              <span className="rounded-xl p-2.5 shrink-0" style={{ background: M.color + '20', color: M.color }}>
                <M.icon size={20} />
              </span>
              <span className="flex-1">
                <span className="font-semibold block">{t(`module.${id}.name`)}</span>
                <span className="muted text-sm">{t(`module.${id}.desc`)}</span>
              </span>
              <span className={cx('h-5 w-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5', on ? 'bg-[var(--text)] text-[var(--bg)] border-transparent' : 'hairline')}>
                {on && <Check size={12} />}
              </span>
            </button>
          );
        })}
      </fieldset>
      <p className="muted text-sm mt-3">{t('welcome.later')}</p>
      <Button
        variant="primary"
        className="mt-5 w-full sm:w-auto"
        disabled={!picked.length}
        onClick={async () => {
          for (const id of MODULE_IDS.filter((m) => picked.includes(m))) await setModuleStatus(id, 'active');
          void requestPersistence();
        }}
      >
        {t('welcome.start')}
      </Button>
      <p className="text-xs muted mt-6">{sw.offlineReady ? '✓ ' + t('status.offlineReady') : t('status.offlinePreparing')}</p>
    </div>
  );
}

type QuickAddItem = { label: string; color: string; icon: typeof Plus; intent: string; to: string };

function FabMenu({ activeIds }: { activeIds: ModuleId[] }) {
  const [open, setOpen] = useState(false);

  const items: QuickAddItem[] = [
    activeIds.includes('habits') && { label: t('dash.fab.habit'), color: 'var(--habits)', icon: CheckCircle2, intent: 'habit-new', to: '/habits' },
    activeIds.includes('finance') && { label: t('dash.fab.tx'), color: 'var(--finance)', icon: Wallet, intent: 'tx-new', to: '/finance' },
    activeIds.includes('grocery') && { label: t('dash.fab.grocery'), color: 'var(--grocery)', icon: ShoppingBasket, intent: 'grocery-new', to: '/grocery' },
  ].filter(Boolean) as QuickAddItem[];

  if (!items.length) return null;

  return (
    <div className="fixed bottom-24 sm:bottom-8 end-6 z-30 flex flex-col-reverse items-end gap-2">
      {open && (
        <div className="flex flex-col-reverse gap-2 stagger">
          {items.map((item) => (
            <Link
              key={item.intent}
              to={item.to}
              onClick={() => { setIntent(item.intent); setOpen(false); }}
              className="flex items-center gap-2.5 card px-3.5 py-2.5 press card-hover text-sm font-medium whitespace-nowrap"
            >
              <span className="h-7 w-7 rounded-lg flex items-center justify-center text-white shrink-0" style={{ background: item.color }}>
                <item.icon size={15} />
              </span>
              {item.label}
            </Link>
          ))}
        </div>
      )}
      <Fab label={open ? t('common.close') : t('dash.fab.add')} onClick={() => setOpen((o) => !o)} expanded={open} controls="fab-menu">
        {open ? <X size={22} /> : <Plus size={22} />}
      </Fab>
    </div>
  );
}

export function Dashboard() {
  const mods = useModules();
  const { prefs, date, today } = useApp();
  const [customize, setCustomize] = useState(false);
  if (!mods) return null;
  const active = mods.filter((m) => m.status === 'active');
  if (!active.length && !mods.some((m) => m.status === 'hidden')) return <Welcome />;
  const hidden = new Set(prefs.dashboard.hiddenWidgets);
  const activeIds = active.map((m) => m.id);
  const toggleWidget = (id: string) => savePrefs({ dashboard: { hiddenWidgets: hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id] } });

  return (
    <div className="fade-in pb-4">
      <header className="flex items-end justify-between gap-3 mb-6">
        <div>
          <p className="muted text-sm">{date(today, 'long')}</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{greeting()}</h1>
        </div>
        <Button
          size="sm"
          variant={customize ? 'primary' : 'secondary'}
          onClick={() => setCustomize((c) => !c)}
          aria-pressed={customize}
        >
          <SlidersHorizontal size={16} /> {customize ? t('common.done') : t('dash.customize')}
        </Button>
      </header>

      {customize && (
        <Card className="mb-5 p-4">
          <p className="text-sm muted mb-3">{t('dash.customizeHint')}</p>
          <ul className="divide-y divide-[var(--border)]">
            {active.map((m, i) => (
              <li key={m.id} className="flex items-center gap-3 py-2">
                <span className="h-6 w-6 rounded-lg flex items-center justify-center shrink-0 text-white" style={{ background: MODULES[m.id].color }}>
                  {(() => { const I = MODULES[m.id].icon; return <I size={13} />; })()}
                </span>
                <span className="flex-1 text-sm font-medium">{t(`module.${m.id}.name`)}</span>
                <IconButton label={t('common.moveUp')} disabled={i === 0} onClick={() => moveModule(m.id, -1)}>
                  <ArrowUp size={16} />
                </IconButton>
                <IconButton label={t('common.moveDown')} disabled={i === active.length - 1} onClick={() => moveModule(m.id, 1)}>
                  <ArrowDown size={16} />
                </IconButton>
                <IconButton label={hidden.has(m.id) ? t('dash.showWidget') : t('dash.hideWidget')} onClick={() => toggleWidget(m.id)}>
                  {hidden.has(m.id) ? <EyeOff size={16} /> : <Eye size={16} />}
                </IconButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SummaryTiles activeIds={activeIds} />
      <ComingUp />

      {!active.length && (
        <Card className="p-4">
          {t('dash.allHidden')}{' '}
          <Link className="underline" to="/library">
            {t('nav.library')}
          </Link>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {active
          .filter((m) => !hidden.has(m.id))
          .map((m) => {
            const W = WIDGETS[m.id];
            const color = MODULES[m.id].color;
            return (
              <section key={m.id} aria-labelledby={`w-${m.id}`} className="card flex flex-col overflow-hidden">
                <div
                  className="flex items-center justify-between px-4 py-3 border-b border-line"
                  style={{ borderLeftWidth: 3, borderLeftColor: color }}
                >
                  <h2 id={`w-${m.id}`} className="font-semibold flex items-center gap-2 text-[15px]">
                    {(() => { const I = MODULES[m.id].icon; return <I size={16} style={{ color }} />; })()}
                    {t(`module.${m.id}.name`)}
                  </h2>
                  <Link to={MODULES[m.id].path} className="text-sm muted hover:text-[var(--text)] flex items-center gap-1 press">
                    {t('common.open')} →
                  </Link>
                </div>
                <div className="p-4 sm:p-5 flex-1">
                  <W />
                </div>
              </section>
            );
          })}
      </div>

      <FabMenu activeIds={activeIds} />
    </div>
  );
}
