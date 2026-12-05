import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, Eye, EyeOff, SlidersHorizontal, Sparkles, Check } from 'lucide-react';
import { moveModule, savePrefs, setModuleStatus, useModules } from '../store';
import { useApp } from '../context';
import { MODULES } from '../registry';
import { t, tp } from '../../i18n';
import { Button, Card, IconButton, cx } from '../../ui/kit';
import { HabitsWidget } from '../../modules/habits/HabitsPage';
import { FinanceWidget } from '../../modules/finance/FinancePage';
import { WeddingWidget } from '../../modules/wedding/WeddingPage';
import { GroceryWidget } from '../../modules/grocery/GroceryPage';
import { MODULE_IDS, type ModuleId } from '../../db/types';
import { requestPersistence } from '../../platform/platform';
import { useSW } from '../../platform/sw';
import { useLiveQuery } from 'dexie-react-hooks';
import { Gift, Flag } from 'lucide-react';
import { db } from '../../db/db';
import { useShagunSoon, eventLabel, daysLabel } from '../../features/shagun/ShagunPage';
import { buildTimeline, nextMilestone } from '../../features/timeline/domain';
import { whenLabel } from '../../features/timeline/TimelinePage';

/** Cross-module "coming up" strip: Shagun occasions within 7 days and the next life milestone. */
function ComingUp() {
  const soon = useShagunSoon();
  const { today, date } = useApp();
  const next = useLiveQuery(async () => nextMilestone(buildTimeline(await db.milestones.toArray(), await db.weddings.toArray(), today)) ?? null, [today]);
  if (!soon.length && !next) return null;
  return (
    <section aria-labelledby="coming-up" className="card p-4 sm:p-5 mb-4">
      <h2 id="coming-up" className="font-semibold mb-2 flex items-center gap-2">
        {t('dash.comingUp')}
        {soon.length > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-xs font-semibold inline-flex items-center justify-center" aria-label={tp('shagun.soonBadge', soon.length)}>{soon.length}</span>}
      </h2>
      <ul className="space-y-1.5">
        {soon.slice(0, 4).map((e) => (
          <li key={e.contact.id + e.date.id}>
            <Link to="/shagun" className="flex items-center gap-2 text-sm hover:opacity-80">
              <Gift size={16} className="text-rose-500" />
              <span className="flex-1 truncate">{e.contact.name} · {eventLabel(e)}</span>
              <span className="muted">{daysLabel(e.days)}</span>
            </Link>
          </li>
        ))}
        {next && (
          <li>
            <Link to="/timeline" className="flex items-center gap-2 text-sm hover:opacity-80">
              <Flag size={16} style={{ color: next.color }} />
              <span className="flex-1 truncate">{next.emoji} {next.title}</span>
              <span className="muted">{next.date ? date(next.date) : ''} · {whenLabel(next.daysAway)}</span>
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
              className={cx('card p-4 text-start flex gap-3 items-start transition hover:shadow-md', on && 'ring-2')}
              style={on ? ({ '--tw-ring-color': M.color } as React.CSSProperties) : undefined}
            >
              <span className="rounded-xl p-2" style={{ background: M.color + '1f', color: M.color }}>
                <M.icon size={20} />
              </span>
              <span className="flex-1">
                <span className="font-semibold block">{t(`module.${id}.name`)}</span>
                <span className="muted text-sm">{t(`module.${id}.desc`)}</span>
              </span>
              <span className={cx('h-5 w-5 rounded-full border flex items-center justify-center', on ? 'bg-[var(--text)] text-[var(--bg)] border-transparent' : 'hairline')}>{on && <Check size={14} />}</span>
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

export function Dashboard() {
  const mods = useModules();
  const { prefs, date, today } = useApp();
  const [customize, setCustomize] = useState(false);
  if (!mods) return null;
  const active = mods.filter((m) => m.status === 'active');
  if (!active.length && !mods.some((m) => m.status === 'hidden')) return <Welcome />;
  const hidden = new Set(prefs.dashboard.hiddenWidgets);
  const toggleWidget = (id: string) => savePrefs({ dashboard: { hiddenWidgets: hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id] } });
  return (
    <div className="fade-in">
      <header className="flex items-end justify-between gap-3 mb-6">
        <div>
          <p className="muted text-sm">{date(today, 'long')}</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{greeting()}</h1>
        </div>
        <Button size="sm" variant={customize ? 'primary' : 'secondary'} onClick={() => setCustomize((c) => !c)} aria-pressed={customize}>
          <SlidersHorizontal size={16} /> {customize ? t('common.done') : t('dash.customize')}
        </Button>
      </header>
      {customize && (
        <Card className="mb-5">
          <p className="text-sm muted mb-2">{t('dash.customizeHint')}</p>
          <ul className="divide-y divide-[var(--border)]">
            {active.map((m, i) => (
              <li key={m.id} className="flex items-center gap-2 py-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: MODULES[m.id].color }} />
                <span className="flex-1">{t(`module.${m.id}.name`)}</span>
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
      <ComingUp />
      {!active.length && (
        <Card>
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
            return (
              <section key={m.id} aria-labelledby={`w-${m.id}`} className="card p-4 sm:p-5 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <h2 id={`w-${m.id}`} className="font-semibold flex items-center gap-2">
                    {(() => {
                      const I = MODULES[m.id].icon;
                      return <I size={18} style={{ color: MODULES[m.id].color }} />;
                    })()}
                    {t(`module.${m.id}.name`)}
                  </h2>
                  <Link to={MODULES[m.id].path} className="text-sm muted hover:text-[var(--text)]">
                    {t('common.open')} →
                  </Link>
                </div>
                <W />
              </section>
            );
          })}
      </div>
    </div>
  );
}
