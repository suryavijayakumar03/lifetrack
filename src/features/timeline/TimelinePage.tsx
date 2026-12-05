import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Pencil, Trash2, CheckCircle2, RotateCcw, Flag, PiggyBank, LayoutList, GalleryHorizontal } from 'lucide-react';
import { db } from '../../db/db';
import type { Milestone, MilestoneKind } from '../../db/types';
import { useApp } from '../../app/context';
import { t } from '../../i18n';
import { Badge, Button, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, Progress, Segmented, Select, Textarea, cx } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { allCurrencies, formatMoneyInput } from '../../core/money';
import { isValidISODate } from '../../core/dates';
import { newId, nowISO } from '../../core/ids';
import { cleanText } from '../../core/text';
import { completionRate, dueToday, isMet, toLogMap } from '../../modules/habits/domain';
import { MoneyField } from '../../modules/finance/FinancePage';
import { buildTimeline, kindMeta, MILESTONE_KINDS, savingsProgress, type TimelineEntry } from './domain';

function useTimelineData() {
  const { today } = useApp();
  const milestones = useLiveQuery(() => db.milestones.toArray(), []);
  const weddings = useLiveQuery(() => db.weddings.toArray(), []);
  const habits = useLiveQuery(() => db.habits.toArray(), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), []);
  const txs = useLiveQuery(() => db.transactions.toArray(), []);
  const entries = useMemo(() => (milestones && weddings ? buildTimeline(milestones, weddings, today) : undefined), [milestones, weddings, today]);
  const accMap = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a])), [accounts]);
  return { entries, habits: habits ?? [], logs: logs ?? [], accounts: accounts ?? [], accMap, txs: txs ?? [], weddings: weddings ?? [] };
}

export function whenLabel(days: number | null): string {
  if (days === null) return t('timeline.noDate');
  if (days === 0) return t('timeline.today');
  return days > 0 ? t('timeline.inDays', { n: days }) : t('timeline.daysAgo', { n: -days });
}

type Draft = { title: string; kind: MilestoneKind; date: string; emoji: string; notes: string; habitIds: string[]; target: string; currency: string; accountId: string; saved: string; weddingId: string };

function MilestoneEditor({ m, onClose }: { m?: Milestone; onClose: () => void }) {
  const { prefs, parse, decimalSep } = useApp();
  const { habits, accounts, weddings } = useTimelineData();
  const cur = m?.savings?.currency ?? prefs.currency;
  const [d, setD] = useState<Draft>({
    title: m?.title ?? '', kind: m?.kind ?? 'travel', date: m?.date ?? '', emoji: m?.emoji ?? '', notes: m?.notes ?? '', habitIds: m?.habitIds ?? [],
    target: m?.savings ? formatMoneyInput(m.savings.targetMinor, cur, decimalSep) : '', currency: cur, accountId: m?.savings?.accountId ?? '',
    saved: m?.savings?.savedMinor !== undefined ? formatMoneyInput(m.savings.savedMinor, cur, decimalSep) : '', weddingId: m?.weddingId ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const liveHabits = habits.filter((h) => !h.archivedAt);
  const accs = accounts.filter((a) => !a.archivedAt && a.currency === d.currency);
  const save = async () => {
    const title = cleanText(d.title, 120).trim();
    if (!title) return setErr(t('err.required'));
    if (d.date && !isValidISODate(d.date)) return setErr(t('err.date'));
    let savings: Milestone['savings'];
    if (d.target.trim()) {
      const tp = parse(d.target, d.currency);
      if (!tp.ok || tp.minor <= 0) return setErr(t('money.err.positive'));
      const sp = d.saved.trim() ? parse(d.saved, d.currency) : null;
      if (sp && (!sp.ok || sp.minor < 0)) return setErr(t('money.err.invalid'));
      savings = { targetMinor: tp.minor, currency: d.currency, accountId: d.accountId || undefined, savedMinor: sp && sp.ok ? sp.minor : undefined };
    }
    const now = nowISO();
    const rec: Milestone = {
      id: m?.id ?? newId(), title, kind: d.kind, date: d.date || undefined, emoji: d.emoji.trim().slice(0, 8) || undefined, notes: d.notes ? cleanText(d.notes, 500) : undefined,
      habitIds: d.habitIds, savings, weddingId: d.weddingId || undefined, doneAt: m?.doneAt, order: m?.order ?? (await db.milestones.count()) + 1, createdAt: m?.createdAt ?? now, updatedAt: now,
    };
    await db.milestones.put(rec);
    onClose();
  };
  return (
    <Modal open wide onClose={onClose} title={m ? t('timeline.edit') : t('timeline.add')} footer={<><span className="me-auto text-sm text-red-600" role="alert">{err}</span><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={t('timeline.titleField')} className="sm:col-span-2">{(a) => <Input {...a} value={d.title} placeholder={t('timeline.titlePlaceholder')} onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />}</Field>
        <Field label={t('timeline.kind')}>{(a) => <Select {...a} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as MilestoneKind })}>{MILESTONE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.emoji} {t(`timeline.kind.${k.kind}`)}</option>)}</Select>}</Field>
        <Field label={t('timeline.targetDate')} hint={t('timeline.dateHint')}>{(a) => <Input {...a} type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />}</Field>
        <Field label={t('timeline.emoji')} hint={t('timeline.emojiHint')}>{(a) => <Input {...a} value={d.emoji} placeholder={kindMeta(d.kind).emoji} onChange={(e) => setD({ ...d, emoji: e.target.value })} />}</Field>
        {weddings.length > 0 && (
          <Field label={t('timeline.linkWedding')}>{(a) => <Select {...a} value={d.weddingId} onChange={(e) => setD({ ...d, weddingId: e.target.value })}><option value="">—</option>{weddings.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>}</Field>
        )}
        <fieldset className="sm:col-span-2 rounded-xl border hairline p-3">
          <legend className="text-sm font-medium px-1 flex items-center gap-1"><PiggyBank size={14} /> {t('timeline.savingsGoal')}</legend>
          <div className="grid sm:grid-cols-2 gap-3">
            <MoneyField label={t('timeline.target')} currency={d.currency} value={d.target} onChange={(v) => setD({ ...d, target: v })} />
            <Field label={t('settings.currency')}>{(a) => <Select {...a} value={d.currency} onChange={(e) => setD({ ...d, currency: e.target.value, accountId: '' })}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            <Field label={t('timeline.savingsAccount')} hint={t('timeline.savingsAccountHint')}>{(a) => <Select {...a} value={d.accountId} onChange={(e) => setD({ ...d, accountId: e.target.value })}><option value="">{t('timeline.manualAmount')}</option>{accs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
            {!d.accountId && <MoneyField label={t('timeline.savedSoFar')} currency={d.currency} value={d.saved} onChange={(v) => setD({ ...d, saved: v })} />}
          </div>
        </fieldset>
        {liveHabits.length > 0 && (
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium mb-1">{t('timeline.linkedHabits')}</legend>
            <div className="flex flex-wrap gap-2">
              {liveHabits.map((h) => {
                const on = d.habitIds.includes(h.id);
                return (
                  <button key={h.id} type="button" aria-pressed={on} onClick={() => setD({ ...d, habitIds: on ? d.habitIds.filter((x) => x !== h.id) : [...d.habitIds, h.id] })} className={cx('h-9 px-3 rounded-full border text-sm', on ? 'text-white border-transparent' : 'hairline')} style={on ? { background: h.color } : undefined}>
                    {h.emoji ? `${h.emoji} ` : ''}{h.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <Field label={t('common.note')} className="sm:col-span-2">{(a) => <Textarea {...a} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />}</Field>
      </div>
    </Modal>
  );
}

function MilestoneCard({ e, compact, onEdit, onDelete }: { e: TimelineEntry; compact?: boolean; onEdit: (m: Milestone) => void; onDelete: (m: Milestone) => void }) {
  const { today, date, money } = useApp();
  const { habits, logs, accMap, txs } = useTimelineData();
  const m = e.milestone;
  const sp = m ? savingsProgress(m, accMap, txs, today) : null;
  const linked = m ? habits.filter((h) => m.habitIds.includes(h.id)) : [];
  return (
    <article aria-label={e.title} className={cx('card p-4 flex flex-col gap-3', compact && 'w-72 shrink-0 snap-start', e.done && 'opacity-70')}>
      <header className="flex items-start gap-3">
        <span className="text-2xl leading-none rounded-xl p-2" style={{ background: e.color + '1f' }} aria-hidden>{e.emoji}</span>
        <div className="flex-1 min-w-0">
          <h3 className={cx('font-semibold truncate', e.done && 'line-through')}>{e.title}</h3>
          <p className="text-xs muted">{e.date ? `${date(e.date)} · ${e.done ? t('timeline.achieved') : whenLabel(e.daysAway)}` : e.done ? t('timeline.achieved') : t('timeline.noDate')}</p>
        </div>
        {e.wedding && <Badge tone="rose">{t('module.wedding.short')}</Badge>}
      </header>
      {sp && (
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>{money(sp.saved, sp.currency)} / {money(sp.target, sp.currency)}</span>
            <span className="muted">{Math.round(sp.ratio * 100)}%</span>
          </div>
          <Progress value={sp.ratio} color={e.color} label={t('timeline.savingsProgress', { name: e.title })} />
          <p className="text-xs muted mt-1">
            {sp.remaining === 0 ? t('timeline.funded') : sp.perMonth !== null ? t('timeline.perMonth', { amount: money(sp.perMonth, sp.currency) }) : t('timeline.remaining', { amount: money(sp.remaining, sp.currency) })}
            {sp.source === 'account' && m?.savings?.accountId ? ` · ${t('timeline.fromAccount', { name: accMap.get(m.savings.accountId)?.name ?? '' })}` : ''}
          </p>
        </div>
      )}
      {linked.length > 0 && (
        <ul className="space-y-1">
          {linked.map((h) => {
            const map = toLogMap(logs.filter((l) => l.habitId === h.id));
            const doneToday = isMet(h, map.get(today));
            return (
              <li key={h.id} className="flex items-center gap-2 text-sm">
                <span className="h-2 w-2 rounded-full" style={{ background: h.color }} />
                <span className="flex-1 truncate">{h.name}</span>
                <span className="text-xs muted tabular-nums">{Math.round(completionRate(h, map, today) * 100)}%</span>
                {dueToday(h, today) && (doneToday ? <Badge tone="green">{t('timeline.doneToday')}</Badge> : <Badge>{t('timeline.dueToday')}</Badge>)}
              </li>
            );
          })}
        </ul>
      )}
      {m?.notes && !compact && <p className="text-sm muted whitespace-pre-wrap">{m.notes}</p>}
      <footer className="flex gap-1 mt-auto">
        {m ? (
          <>
            <IconButton label={t('timeline.editNamed', { name: e.title })} onClick={() => onEdit(m)}><Pencil size={16} /></IconButton>
            <IconButton label={m.doneAt ? t('timeline.markNotDone') : t('timeline.markDone', { name: e.title })} onClick={() => db.milestones.update(m.id, { doneAt: m.doneAt ? undefined : nowISO(), updatedAt: nowISO() })}>{m.doneAt ? <RotateCcw size={16} /> : <CheckCircle2 size={16} />}</IconButton>
            <IconButton label={t('timeline.deleteNamed', { name: e.title })} onClick={() => onDelete(m)}><Trash2 size={16} /></IconButton>
          </>
        ) : (
          <Link to="/wedding" className="text-sm muted hover:text-[var(--text)]">{t('timeline.openWedding')} →</Link>
        )}
      </footer>
    </article>
  );
}

export function TimelinePage() {
  const { entries } = useTimelineData();
  const toast = useToast();
  const [view, setView] = useState<'cards' | 'list'>(() => (localStorage.getItem('timelineView') === 'list' ? 'list' : 'cards'));
  const [editing, setEditing] = useState<Milestone | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Milestone | null>(null);
  if (!entries) return null;
  const setV = (v: 'cards' | 'list') => {
    localStorage.setItem('timelineView', v);
    setView(v);
  };
  return (
    <div className="fade-in">
      <PageHeader title={t('timeline.title')} accent="#8b5cf6" subtitle={t('timeline.subtitle')} actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> {t('timeline.add')}</Button>} />
      {entries.length === 0 ? (
        <EmptyState icon={<Flag size={28} />} title={t('timeline.emptyTitle')} body={t('timeline.emptyBody')} action={<Button variant="primary" onClick={() => setEditing('new')}>{t('timeline.add')}</Button>} />
      ) : (
        <>
          <div className="flex items-center justify-between mb-3">
            <Segmented label={t('timeline.view')} value={view} onChange={setV} options={[{ value: 'cards', label: t('timeline.viewCards') }, { value: 'list', label: t('timeline.viewList') }]} />
            <span className="text-xs muted hidden sm:flex items-center gap-1">{view === 'cards' ? <GalleryHorizontal size={14} /> : <LayoutList size={14} />} {t('timeline.count', { n: entries.length })}</span>
          </div>
          {view === 'cards' ? (
            <div className="relative">
              <div className="absolute start-0 end-0 top-7 h-px bg-[var(--border)]" aria-hidden />
              <ol className="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-4 -mx-4 px-4" aria-label={t('timeline.title')}>
                {entries.map((e) => (
                  <li key={e.id} className="flex flex-col gap-2">
                    <span className="h-3 w-3 rounded-full ms-6 mt-5.5 ring-4 ring-[var(--bg)] relative" style={{ background: e.color }} aria-hidden />
                    <MilestoneCard e={e} compact onEdit={setEditing} onDelete={setDeleting} />
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <ol className="relative border-s-2 hairline ms-3 space-y-4" aria-label={t('timeline.title')}>
              {entries.map((e) => (
                <li key={e.id} className="ps-6 relative">
                  <span className="absolute -start-[9px] top-5 h-4 w-4 rounded-full ring-4 ring-[var(--bg)]" style={{ background: e.color }} aria-hidden />
                  <MilestoneCard e={e} onEdit={setEditing} onDelete={setDeleting} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {editing && <MilestoneEditor m={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        title={t('timeline.deleteTitle', { name: deleting?.title ?? '' })}
        body={t('timeline.deleteBody')}
        confirmLabel={t('common.delete')}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          const m = deleting!;
          await db.milestones.delete(m.id);
          setDeleting(null);
          toast(t('common.deleted'), { undo: () => db.milestones.put(m).then(() => {}) });
        }}
      />
    </div>
  );
}
