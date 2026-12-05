import { useEffect } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Info } from 'lucide-react';
import { db } from '../../db/db';
import { useApp } from '../../app/context';
import { t, tp } from '../../i18n';
import { Card, PageHeader, Progress, cx } from '../../ui/kit';
import { setLog } from '../../modules/habits/repo';
import { computeWidgetData, publishWidgetData } from './snapshot';

/** Keeps the widget snapshot and app badge current while the app is open. */
export function WidgetSync() {
  const { today, prefs } = useApp();
  // Any change to these tables produces a new snapshot (live query re-runs on writes).
  const data = useLiveQuery(() => computeWidgetData(today, prefs.numberLocale), [today, prefs.numberLocale, prefs.language]);
  useEffect(() => {
    if (data) void publishWidgetData(data);
  }, [data]);
  return null;
}

/** Glanceable "widget" view — the target of the Today app shortcut, and the fallback where OS widgets are unavailable. */
export function TodayPage() {
  const { today, prefs, date } = useApp();
  const data = useLiveQuery(() => computeWidgetData(today, prefs.numberLocale), [today, prefs.numberLocale]);
  const due = useLiveQuery(() => db.habits.toArray(), []);
  if (!data || !due) return null;
  return (
    <div className="fade-in max-w-md mx-auto space-y-4">
      <PageHeader title={t('today.title')} subtitle={date(today, 'long')} />
      <Card>
        <h2 className="font-semibold">{t('widget.habitsTitle')}</h2>
        <p className="text-sm muted mb-2">{data.habits.summary}</p>
        {data.habits.due > 0 && <Progress value={data.habits.done / data.habits.due} color="#3b82f6" label={t('habits.todayProgress')} />}
        <ul className="mt-3 divide-y divide-[var(--border)]">
          {data.habits.items.map((h) => {
            const habit = due.find((x) => x.name === h.name && !x.archivedAt);
            return (
              <li key={h.name} className="flex items-center gap-3 py-2">
                <button
                  type="button"
                  aria-pressed={h.done}
                  aria-label={t(h.done ? 'habits.markUndone' : 'habits.markDone', { name: h.name })}
                  disabled={!habit || habit.kind !== 'check'}
                  onClick={() => habit && setLog(habit.id, today, h.done ? null : 1)}
                  className={cx('h-8 w-8 rounded-full border-2 flex items-center justify-center', h.done ? 'border-transparent text-white' : 'hairline')}
                  style={h.done ? { background: habit?.color ?? '#3b82f6' } : undefined}
                >
                  {h.done && <Check size={16} strokeWidth={3} />}
                </button>
                <span className={cx('flex-1', h.done && 'muted line-through')}>{h.name}</span>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card>
        <h2 className="font-semibold">{t('widget.budgetTitle')}</h2>
        <p className="text-sm muted mb-2">{data.budget.summary}</p>
        <ul className="space-y-3">
          {data.budget.items.map((b) => (
            <li key={b.currency}>
              <div className={cx('text-sm mb-1', b.warn && 'text-amber-700 dark:text-amber-400 font-medium')}>{b.currency}: {b.line}</div>
              <Progress value={b.pct / 100} color={b.warn ? '#d97706' : '#10b981'} label={b.currency} />
            </li>
          ))}
        </ul>
      </Card>
      {data.shagunSoon > 0 && (
        <Link to="/shagun" className="card p-4 flex items-center justify-between hover:opacity-90">
          <span>{tp('today.shagunSoon', data.shagunSoon)}</span>
          <span className="muted">→</span>
        </Link>
      )}
      <p className="text-xs muted flex gap-1.5"><Info size={14} className="shrink-0 mt-0.5" /> {t('today.widgetNote')}</p>
    </div>
  );
}
