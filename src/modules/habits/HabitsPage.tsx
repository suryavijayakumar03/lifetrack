import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Flame, Check, Minus, ChevronLeft, ChevronRight, CalendarPlus, Archive, Trash2, Pencil, Bell } from 'lucide-react';
import { db } from '../../db/db';
import type { Habit, HabitLog, HabitSchedule } from '../../db/types';
import { useApp, useDraft } from '../../app/context';
import { t } from '../../i18n';
import { Badge, Button, Confetti, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressRing, Segmented, Select, Toggle, cx, Stat } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { addDays, daysInMonth, monthLabel, weekday, weekdayNames, type ISODate } from '../../core/dates';
import { computeStreak, completionRate, dueToday, isMet, isScheduled, reminderICS, scheduleOn, toLogMap, withSchedule } from './domain';
import { createHabit, deleteHabit, restoreHabit, setLog, updateHabit, validateHabit } from './repo';
import { download, safeFilename } from '../../core/text';
import { CustomFieldsEditor } from '../../ui/custom';
import { getPlatform } from '../../platform/platform';
import { PartnerHabits, useFamilySettings } from '../../features/family/FamilyPage';
import { Link } from 'react-router';

const COLORS = ['#3b82f6', '#10b981', '#f43f5e', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'];

function useHabitData() {
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const byHabit = useMemo(() => {
    const m = new Map<string, HabitLog[]>();
    for (const l of logs ?? []) m.set(l.habitId, [...(m.get(l.habitId) ?? []), l]);
    return m;
  }, [logs]);
  return { habits, byHabit };
}

function CheckIn({ h, date, value }: { h: Habit; date: ISODate; value?: number }) {
  const met = isMet(h, value);
  if (h.kind === 'check')
    return (
      <button
        type="button"
        aria-pressed={met}
        aria-label={t(met ? 'habits.markUndone' : 'habits.markDone', { name: h.name })}
        onClick={() => setLog(h.id, date, met ? null : 1)}
        className={cx('h-11 w-11 shrink-0 rounded-full border-2 flex items-center justify-center transition', met ? 'text-white border-transparent pop' : 'hairline hover:border-[var(--muted)]')}
        style={met ? { background: h.color } : undefined}
      >
        {met ? (
          <svg className="check-draw" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="4,10 8,14 16,6" />
          </svg>
        ) : null}
      </button>
    );
  const v = value ?? 0;
  const step = h.target >= 100 ? Math.round(h.target / 10) : 1;
  return (
    <div className="flex items-center gap-1 shrink-0">
      <IconButton label={t('habits.decrease', { name: h.name })} onClick={() => setLog(h.id, date, Math.max(0, v - step) || null)} disabled={v <= 0} className="h-9 w-9">
        <Minus size={16} />
      </IconButton>
      <span className={cx('min-w-16 text-center text-sm tabular-nums font-medium rounded-lg px-1 py-1', met && 'text-white')} style={met ? { background: h.color } : undefined} aria-live="polite">
        {v}/{h.target}
        {h.unit ? ` ${h.unit}` : ''}
      </span>
      <IconButton label={t('habits.increase', { name: h.name })} onClick={() => setLog(h.id, date, v + step)} className="h-9 w-9">
        <Plus size={16} />
      </IconButton>
    </div>
  );
}

export function HabitsWidget() {
  const { habits, byHabit } = useHabitData();
  const { today, prefs } = useApp();
  if (!habits) return null;
  const due = habits.filter((h) => dueToday(h, today));
  if (!habits.length) return <p className="muted text-sm">{t('habits.widgetEmpty')}</p>;
  const done = due.filter((h) => isMet(h, toLogMap(byHabit.get(h.id) ?? []).get(today))).length;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <ProgressRing value={due.length ? (done / due.length) * 100 : 0} size={52} stroke={5} color="var(--habits)" track="var(--habits-soft)">
          <span className="text-[12px] font-semibold num" style={{ color: 'var(--habits-fg)' }}>{done}/{due.length}</span>
        </ProgressRing>
        <div className="flex-1">
          <p className="text-sm font-medium">{t('habits.todayProgress')}</p>
          <p className="text-xs muted">{due.length ? Math.round(done / due.length * 100) : 0}% {t('habits.complete')}</p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {due.slice(0, 5).map((h) => {
          const lm = toLogMap(byHabit.get(h.id) ?? []);
          const s = computeStreak(h, lm, today, prefs.weekStart);
          return (
            <li key={h.id} className="flex items-center gap-3">
              {h.emoji ? <span className="text-base shrink-0">{h.emoji}</span> : <span className="h-2 w-2 rounded-full shrink-0 mt-0.5" style={{ background: h.color }} />}
              <span className="flex-1 truncate text-sm">{h.name}</span>
              {s.current > 0 && (
                <span className="text-xs muted flex items-center gap-0.5 tabular-nums">
                  <Flame size={11} className="text-orange-500" /> {s.current}
                </span>
              )}
              <CheckIn h={h} date={today} value={lm.get(today)} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type Draft = { name: string; emoji: string; kind: Habit['kind']; unit: string; target: string; schedType: 'days' | 'weekly'; days: number[]; perWeek: string; color: string; reminder: boolean; time: string; custom: Habit['custom'] };
const emptyDraft: Draft = { name: '', emoji: '', kind: 'check', unit: '', target: '1', schedType: 'days', days: [0, 1, 2, 3, 4, 5, 6], perWeek: '3', color: COLORS[0]!, reminder: false, time: '08:00', custom: {} };

function HabitForm({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const { today, prefs } = useApp();
  const toast = useToast();
  const init: Draft = habit
    ? (() => {
        const s = scheduleOn(habit, today);
        return { name: habit.name, emoji: habit.emoji ?? '', kind: habit.kind, unit: habit.unit ?? '', target: String(habit.target), schedType: s.type, days: s.type === 'days' ? s.days : [0, 1, 2, 3, 4, 5, 6], perWeek: s.type === 'weekly' ? String(s.perWeek) : '3', color: habit.color, reminder: !!habit.reminder?.enabled, time: habit.reminder?.time ?? '08:00', custom: habit.custom ?? {} };
      })()
    : emptyDraft;
  const [d, setD, clearDraft] = useDraft<Draft>(habit ? `habit-${habit.id}` : 'habit-new', init);
  const [effective, setEffective] = useState<ISODate>(today);
  const [errors, setErrors] = useState<string[]>([]);
  const names = weekdayNames(prefs.numberLocale, 'short');
  const order = Array.from({ length: 7 }, (_, i) => (i + prefs.weekStart) % 7);
  const schedule: HabitSchedule = d.schedType === 'days' ? { type: 'days', days: [...d.days].sort() } : { type: 'weekly', perWeek: Number(d.perWeek) };
  const scheduleChanged = habit && JSON.stringify(scheduleOn(habit, today)) !== JSON.stringify(schedule);

  async function save() {
    const target = d.kind === 'check' ? 1 : Number(d.target.replace(',', '.'));
    const base = { name: d.name, emoji: d.emoji.slice(0, 4) || undefined, kind: d.kind, unit: d.kind === 'numeric' ? d.unit.slice(0, 20) : undefined, target, color: d.color, reminder: d.reminder ? { enabled: true, time: d.time } : undefined, custom: d.custom };
    const schedules = habit ? (scheduleChanged ? withSchedule(habit, effective, schedule) : habit.schedules) : [{ from: today, schedule }];
    const errs = validateHabit({ ...base, schedules });
    setErrors(errs);
    if (errs.length) return;
    if (habit) await updateHabit(habit.id, { ...base, schedules });
    else await createHabit({ ...base, schedules, startDate: today });
    clearDraft();
    toast(t('common.saved'));
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={habit ? t('habits.edit') : t('habits.new')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field label={t('habits.name')} error={errors.includes('name') ? t('err.required') : undefined}>
            {(a) => <Input {...a} value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder={t('habits.namePlaceholder')} autoFocus />}
          </Field>
          <Field label={t('habits.emoji')}>{(a) => <Input {...a} value={d.emoji} maxLength={4} onChange={(e) => setD({ ...d, emoji: e.target.value })} />}</Field>
        </div>
        <Segmented label={t('habits.type')} value={d.kind} onChange={(v) => setD({ ...d, kind: v })} options={[{ value: 'check', label: t('habits.checkbox') }, { value: 'numeric', label: t('habits.numeric') }]} />
        {d.kind === 'numeric' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('habits.target')} error={errors.includes('target') ? t('habits.err.target') : undefined}>
              {(a) => <Input {...a} inputMode="decimal" value={d.target} onChange={(e) => setD({ ...d, target: e.target.value })} />}
            </Field>
            <Field label={t('habits.unit')}>{(a) => <Input {...a} value={d.unit} maxLength={20} placeholder={t('habits.unitPlaceholder')} onChange={(e) => setD({ ...d, unit: e.target.value })} />}</Field>
          </div>
        )}
        <div className="space-y-2">
          <Segmented label={t('habits.schedule')} value={d.schedType} onChange={(v) => setD({ ...d, schedType: v })} options={[{ value: 'days', label: t('habits.onDays') }, { value: 'weekly', label: t('habits.weeklyGoal') }]} />
          {d.schedType === 'days' ? (
            <div role="group" aria-label={t('habits.onDays')} className="flex gap-1.5 flex-wrap">
              {order.map((i) => {
                const on = d.days.includes(i);
                return (
                  <button key={i} type="button" aria-pressed={on} onClick={() => setD({ ...d, days: on ? d.days.filter((x) => x !== i) : [...d.days, i] })} className={cx('h-10 min-w-11 px-2 rounded-xl text-sm font-medium border transition', on ? 'bg-[var(--text)] text-[var(--bg)] border-transparent' : 'hairline muted')}>
                    {names[i]}
                  </button>
                );
              })}
            </div>
          ) : (
            <Field label={t('habits.perWeek')} error={errors.includes('perWeek') ? t('habits.err.perWeek') : undefined}>
              {(a) => (
                <Select {...a} value={d.perWeek} onChange={(e) => setD({ ...d, perWeek: e.target.value })}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {errors.includes('days') && <p className="text-xs text-red-600" role="alert">{t('habits.err.days')}</p>}
          {scheduleChanged && (
            <Field label={t('habits.effectiveFrom')} hint={t('habits.effectiveHint')}>
              {(a) => <Input {...a} type="date" value={effective} max={addDays(today, 365)} onChange={(e) => setEffective(e.target.value || today)} />}
            </Field>
          )}
        </div>
        <div>
          <span className="text-sm font-medium">{t('habits.color')}</span>
          <div className="flex gap-2 mt-1.5" role="radiogroup" aria-label={t('habits.color')}>
            {COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={d.color === c} aria-label={c} onClick={() => setD({ ...d, color: c })} className={cx('h-8 w-8 rounded-full transition', d.color === c && 'ring-2 ring-offset-2 ring-[var(--text)] ring-offset-[var(--surface)]')} style={{ background: c }} />
            ))}
          </div>
        </div>
        <Toggle label={t('habits.reminder')} description={t('habits.reminderHint')} checked={d.reminder} onChange={(v) => setD({ ...d, reminder: v })} />
        {d.reminder && <Field label={t('habits.time')}>{(a) => <Input {...a} type="time" value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} />}</Field>}
        <CustomFieldsEditor entity="habit" values={d.custom ?? {}} onChange={(custom) => setD({ ...d, custom })} />
      </div>
    </Modal>
  );
}

function MonthCalendar({ h, logs, month, setMonth }: { h: Habit; logs: Map<string, number>; month: string; setMonth: (m: string) => void }) {
  const { prefs, today } = useApp();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = `${month}-01`;
  const lead = (weekday(first) - prefs.weekStart + 7) % 7;
  const n = daysInMonth(y, m);
  const names = weekdayNames(prefs.numberLocale, 'narrow');
  const order = Array.from({ length: 7 }, (_, i) => (i + prefs.weekStart) % 7);
  const shift = (k: number) => {
    const total = y * 12 + (m - 1) + k;
    setMonth(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`);
  };
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <IconButton label={t('common.prevMonth')} onClick={() => shift(-1)}>
          <ChevronLeft size={18} />
        </IconButton>
        <span className="font-medium">{monthLabel(month, prefs.numberLocale)}</span>
        <IconButton label={t('common.nextMonth')} onClick={() => shift(1)} disabled={month >= today.slice(0, 7)}>
          <ChevronRight size={18} />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs muted mb-1" aria-hidden>
        {order.map((i) => (
          <span key={i}>{names[i]}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={'l' + i} />
        ))}
        {Array.from({ length: n }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`;
          const v = logs.get(date);
          const met = isMet(h, v);
          const future = date > today;
          const before = date < h.startDate;
          const sched = isScheduled(h, date);
          return (
            <button
              key={date}
              type="button"
              disabled={future}
              aria-pressed={met}
              aria-label={`${date}${met ? ' ✓' : ''}${!sched ? ' · ' + t('habits.restDay') : ''}`}
              onClick={async () => {
                if (h.kind === 'check') await setLog(h.id, date, met ? null : 1);
                else {
                  const input = prompt(t('habits.valueFor', { date }), String(v ?? h.target));
                  if (input === null) return;
                  const num = Number(input.replace(',', '.'));
                  if (Number.isFinite(num) && num >= 0) await setLog(h.id, date, num || null);
                }
              }}
              className={cx('aspect-square rounded-lg text-xs tabular-nums flex items-center justify-center transition', met ? 'text-white font-semibold' : v ? 'surface-2 font-medium' : sched && !before ? 'border hairline' : 'muted opacity-60', date === today && 'ring-2 ring-[var(--text)]', future && 'opacity-30')}
              style={met ? { background: h.color } : undefined}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="text-xs muted mt-2">{t('habits.calendarHint')}</p>
    </div>
  );
}

function HabitDetail({ h, logs, onClose, onEdit }: { h: Habit; logs: HabitLog[]; onClose: () => void; onEdit: () => void }) {
  const { today, prefs } = useApp();
  const toast = useToast();
  const [month, setMonth] = useState(today.slice(0, 7));
  const lm = toLogMap(logs);
  const s = computeStreak(h, lm, today, prefs.weekStart);
  const rate = completionRate(h, lm, today, 30);
  const notif = getPlatform().notifications;
  return (
    <Modal open onClose={onClose} title={`${h.emoji ? h.emoji + ' ' : ''}${h.name}`} wide>
      <div className="grid grid-cols-3 gap-2 mb-4">
        <Stat label={t('habits.current')} value={`${s.current}`} hint={t(`habits.unit.${s.unit}`)} />
        <Stat label={t('habits.longest')} value={`${s.longest}`} hint={t(`habits.unit.${s.unit}`)} />
        <Stat label={t('habits.rate30')} value={`${Math.round(rate * 100)}%`} />
      </div>
      <MonthCalendar h={h} logs={lm} month={month} setMonth={setMonth} />
      {h.reminder?.enabled && (
        <div className="mt-4 rounded-xl surface-2 p-3 text-sm space-y-2">
          <p className="flex items-center gap-2 font-medium">
            <Bell size={16} /> {t('habits.reminderAt', { time: h.reminder.time })}
          </p>
          <p className="muted">{notif === 'granted' ? t('habits.reminderOpen') : t('habits.reminderNoPerm')}</p>
          <Button size="sm" onClick={() => download(`${safeFilename(h.name)}-reminder.ics`, reminderICS(h, today), 'text/calendar')}>
            <CalendarPlus size={16} /> {t('habits.addToCalendar')}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-5">
        <Button onClick={onEdit}>
          <Pencil size={16} /> {t('common.edit')}
        </Button>
        <Button
          onClick={async () => {
            await updateHabit(h.id, { archivedAt: h.archivedAt ? undefined : new Date().toISOString() });
            toast(h.archivedAt ? t('habits.unarchived') : t('habits.archived'));
            onClose();
          }}
        >
          <Archive size={16} /> {h.archivedAt ? t('common.restore') : t('common.archive')}
        </Button>
        <Button
          variant="ghost"
          className="text-red-600"
          onClick={async () => {
            const snap = await deleteHabit(h.id);
            onClose();
            if (snap) toast(t('habits.deleted', { n: snap.logs.length }), { undo: () => restoreHabit(snap) });
          }}
        >
          <Trash2 size={16} /> {t('common.delete')}
        </Button>
      </div>
    </Modal>
  );
}

/** Family members' shared habits (read-only), shown when the "show family habits" toggle is on. */
function FamilyHabits() {
  const fam = useFamilySettings();
  const partners = useLiveQuery(() => db.partners.toArray(), []);
  if (!fam || !partners?.length) return null;
  return (
    <section className="mt-6" aria-labelledby="family-habits">
      <div className="flex items-center justify-between mb-2">
        <h2 id="family-habits" className="font-semibold">{t('family.habitsHeading')}</h2>
        <Link to="/family" className="text-sm muted hover:text-[var(--text)]">{t('family.manage')} →</Link>
      </div>
      {fam.showPartnerHabits ? partners.map((p) => (
        <div key={p.id} className="card p-3 sm:p-4 mb-2">
          <p className="text-sm font-medium mb-1">{p.name}</p>
          <PartnerHabits partner={p} />
        </div>
      )) : <p className="text-sm muted card p-4">{t('family.partnerHabitsHidden')}</p>}
    </section>
  );
}

export function HabitsPage() {
  const { habits, byHabit } = useHabitData();
  const { today, prefs, date } = useApp();
  const [form, setForm] = useState<{ habit?: Habit } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [view, setView] = useState<'today' | 'all' | 'archived'>('today');
  if (!habits) return null;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const names = weekdayNames(prefs.numberLocale, 'narrow');
  const shown = habits.filter((h) => (view === 'archived' ? h.archivedAt : !h.archivedAt && (view === 'all' || dueToday(h, today))));
  const detailHabit = habits.find((h) => h.id === detail);
  return (
    <div className="fade-in">
      <PageHeader
        title={t('module.habits.name')}
        accent="#3b82f6"
        subtitle={date(today, 'long')}
        actions={
          <Button variant="primary" onClick={() => setForm({})}>
            <Plus size={18} /> {t('habits.new')}
          </Button>
        }
      />
      {habits.length === 0 ? (
        <EmptyState icon={<Check size={28} />} title={t('habits.emptyTitle')} body={t('habits.emptyBody')} action={<Button variant="primary" onClick={() => setForm({})}>{t('habits.new')}</Button>} />
      ) : (
        <>
          <div className="mb-4">
            <Segmented label={t('habits.view')} value={view} onChange={setView} options={[{ value: 'today', label: t('habits.today') }, { value: 'all', label: t('habits.all') }, { value: 'archived', label: t('common.archived') }]} />
          </div>
          {shown.length === 0 && <p className="muted text-sm card p-4">{view === 'today' ? t('habits.noneToday') : t('habits.noneHere')}</p>}
          <ul className="space-y-2">
            {shown.map((h) => {
              const lm = toLogMap(byHabit.get(h.id) ?? []);
              const s = computeStreak(h, lm, today, prefs.weekStart);
              const sch = scheduleOn(h, today);
              return (
                <li key={h.id} className={cx('card p-3 sm:p-4 overflow-hidden relative', [7, 30, 100].includes(s.current) && 'shine')} style={{ borderLeftWidth: 3, borderLeftColor: h.color }}>
                  {[7, 30, 100].includes(s.current) && <Confetti key={s.current} count={8} />}
                  <div className="flex items-center gap-3">
                    <button type="button" className="flex-1 min-w-0 text-start" onClick={() => setDetail(h.id)}>
                      <span className="font-medium block truncate flex items-center gap-2">
                        {h.emoji ? (
                          <span className="h-7 w-7 rounded-lg flex items-center justify-center text-base shrink-0" style={{ background: h.color + '20' }}>{h.emoji}</span>
                        ) : (
                          <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: h.color + '20' }}>
                            <span className="h-2 w-2 rounded-full" style={{ background: h.color }} />
                          </span>
                        )}
                        {h.name}
                      </span>
                      <span className="text-xs muted flex items-center gap-2 mt-1.5 ms-9">
                        {s.current > 0 && (
                          <span className="flex items-center gap-0.5 font-medium" style={{ color: s.current >= 30 ? '#f59e0b' : s.current >= 7 ? '#f97316' : 'var(--muted)' }}>
                            <Flame size={12} /> {s.current} {t(`habits.unit.${s.unit}`)}
                          </span>
                        )}
                        <span>· {sch.type === 'weekly' ? t('habits.xPerWeek', { n: sch.perWeek }) : sch.days.length === 7 ? t('habits.daily') : sch.days.map((x) => names[x]).join(' ')}</span>
                        {h.reminder?.enabled && <Bell size={12} aria-label={t('habits.reminder')} />}
                      </span>
                    </button>
                    {!h.archivedAt && <CheckIn h={h} date={today} value={lm.get(today)} />}
                    {h.archivedAt && <Badge>{t('common.archived')}</Badge>}
                  </div>
                  {!h.archivedAt && (
                    <div className="flex gap-1 mt-3" role="group" aria-label={t('habits.lastWeek')}>
                      {week.map((d) => {
                        const met = isMet(h, lm.get(d));
                        const sched = isScheduled(h, d) && d >= h.startDate;
                        const isToday2 = d === today;
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-label={`${date(d)}: ${met ? t('habits.done') : t('habits.notDone')}`}
                            aria-pressed={met}
                            onClick={() => (h.kind === 'check' ? setLog(h.id, d, met ? null : 1) : setDetail(h.id))}
                            className={cx('flex-1 h-9 rounded-lg text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 press', met ? 'text-white' : sched ? 'surface-2 text-fg-2' : 'opacity-40')}
                            style={met ? { background: h.color } : isToday2 ? { outline: `2px solid ${h.color}`, outlineOffset: -2 } : undefined}
                          >
                            {names[weekday(d)]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-xs muted mt-4">{t('habits.streakRules')}</p>
        </>
      )}
      <FamilyHabits />
      {form && <HabitForm habit={form.habit} onClose={() => setForm(null)} />}
      {detailHabit && !form && <HabitDetail h={detailHabit} logs={byHabit.get(detailHabit.id) ?? []} onClose={() => setDetail(null)} onEdit={() => setForm({ habit: detailHabit })} />}
    </div>
  );
}
