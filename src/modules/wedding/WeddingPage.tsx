import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2, Download, CalendarDays, MapPin, Users, Pencil, Check, Clock } from 'lucide-react';
import { db } from '../../db/db';
import type { Guest, RSVP, Vendor, VendorPayment, Wedding, WeddingEvent } from '../../db/types';
import { useApp } from '../../app/context';
import { t } from '../../i18n';
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Progress, ProgressRing, Select, Stat, Tabs, Textarea, Toggle, cx } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { TEMPLATES, guestsCSVRows, rsvpSummary, vendorCommitted, vendorPaid, weddingBudget } from './domain';
import { createWedding, deleteEvent, deleteWedding } from './repo';
import { allCurrencies, formatMoneyInput, toDecimalString } from '../../core/money';
import { diffDays } from '../../core/dates';
import { newId } from '../../core/ids';
import { cleanText, download, safeFilename } from '../../core/text';
import { toCSV } from '../../core/csv';
import { MoneyField } from '../finance/FinancePage';
import { CustomFieldsEditor } from '../../ui/custom';

const RSVPS: RSVP[] = ['pending', 'accepted', 'maybe', 'declined'];
const rsvpTone = (r: RSVP) => (r === 'accepted' ? 'green' : r === 'declined' ? 'red' : r === 'maybe' ? 'amber' : 'neutral') as 'green';

function useWedding(id: string | undefined) {
  const wedding = useLiveQuery(() => (id ? db.weddings.get(id) : undefined), [id]);
  const events = useLiveQuery(() => (id ? db.weddingEvents.where('weddingId').equals(id).sortBy('order') : []), [id]) ?? [];
  const tasks = useLiveQuery(() => (id ? db.weddingTasks.where('weddingId').equals(id).toArray() : []), [id]) ?? [];
  const guests = useLiveQuery(() => (id ? db.guests.where('weddingId').equals(id).toArray() : []), [id]) ?? [];
  const households = useLiveQuery(() => (id ? db.households.where('weddingId').equals(id).toArray() : []), [id]) ?? [];
  const vendors = useLiveQuery(() => (id ? db.vendors.where('weddingId').equals(id).toArray() : []), [id]) ?? [];
  const timeline = useLiveQuery(() => db.timeline.where('eventId').anyOf(events.map((e) => e.id)).sortBy('time'), [events.map((e) => e.id).join()]) ?? [];
  return { wedding, events, tasks, guests, households, vendors, timeline };
}

export function WeddingWidget() {
  const weddings = useLiveQuery(() => db.weddings.toArray(), []);
  const w = weddings?.[0];
  const { tasks, guests, vendors } = useWedding(w?.id);
  const { today, money } = useApp();
  if (!weddings) return null;
  if (!w) return <p className="muted text-sm">{t('wedding.widgetEmpty')}</p>;
  const days = w.date ? diffDays(w.date, today) : null;
  const b = weddingBudget(vendors, today);
  const r = rsvpSummary(guests);
  const open = tasks.filter((x) => !x.done).sort((a, b2) => (a.dueDate ?? '9').localeCompare(b2.dueDate ?? '9'));
  const rsvpPct = r.invited ? (r.accepted / r.invited) * 100 : 0;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <ProgressRing value={rsvpPct} size={56} stroke={5} color="var(--wedding)" track="var(--wedding-soft)">
          <span className="text-[12px] font-semibold num" style={{ color: 'var(--wedding-fg)' }}>{r.accepted}/{r.invited}</span>
        </ProgressRing>
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums num">{days !== null ? Math.max(0, days) : '—'}</span>
            <span className="muted text-sm">{days !== null ? (days >= 0 ? t('wedding.daysToGo') : t('wedding.daysSince')) : t('wedding.noDate')}</span>
          </div>
          <div className="text-xs muted">{t('wedding.paid')}: {money(b.paid, w.currency)}</div>
        </div>
      </div>
      {open[0] && <p className="text-sm"><span className="muted">{t('wedding.next')}:</span> {open[0].title}</p>}
    </div>
  );
}

function CreateWedding({ onCreated }: { onCreated: (id: string) => void }) {
  const { prefs } = useApp();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [currency, setCurrency] = useState(prefs.currency);
  const [tpl, setTpl] = useState('blank');
  return (
    <Card className="max-w-2xl">
      <h2 className="font-semibold text-lg mb-1">{t('wedding.createTitle')}</h2>
      <p className="muted text-sm mb-4">{t('wedding.createBody')}</p>
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label={t('common.name')}>{(a) => <Input {...a} value={name} placeholder={t('wedding.namePlaceholder')} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t('wedding.date')}>{(a) => <Input {...a} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label={t('settings.currency')}>{(a) => <Select {...a} value={currency} onChange={(e) => setCurrency(e.target.value)}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-medium mb-2">{t('wedding.template')}</legend>
        <div className="grid sm:grid-cols-2 gap-2">
          {TEMPLATES.map((x) => (
            <label key={x.id} className={cx('card p-3 cursor-pointer flex gap-3 items-start', tpl === x.id && 'ring-2 ring-rose-500')}>
              <input type="radio" name="tpl" value={x.id} checked={tpl === x.id} onChange={() => setTpl(x.id)} className="mt-1 accent-rose-500" />
              <span>
                <span className="font-medium block">{x.name}</span>
                <span className="text-xs muted">{x.description}</span>
                <span className="text-xs muted block mt-1">{x.events.map((e) => e.name).join(' · ')}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="text-xs muted mt-2">{t('wedding.templateNote')}</p>
      </fieldset>
      <Button variant="primary" className="mt-4" onClick={async () => onCreated(await createWedding({ name, date: date || undefined, currency, templateId: tpl }))}>
        {t('wedding.create')}
      </Button>
    </Card>
  );
}

function Overview({ data }: { data: ReturnType<typeof useWedding> }) {
  const { today, money, date } = useApp();
  const w = data.wedding!;
  const b = weddingBudget(data.vendors, today);
  const r = rsvpSummary(data.guests);
  const done = data.tasks.filter((x) => x.done).length;
  const upcoming = data.tasks.filter((x) => !x.done).sort((a, c) => (a.dueDate ?? '9').localeCompare(c.dueDate ?? '9')).slice(0, 5);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label={t('wedding.countdown')} value={w.date ? Math.max(0, diffDays(w.date, today)) : '—'} hint={w.date ? date(w.date) : t('wedding.noDate')} tone="#e11d48" />
        <Stat label={t('wedding.guests')} value={`${r.accepted}/${r.invited}`} hint={t('wedding.rsvpHint', { pending: r.pending, declined: r.declined })} />
        <Stat label={t('wedding.checklist')} value={`${done}/${data.tasks.length}`} />
        <Stat label={t('wedding.events')} value={data.events.length} />
      </div>
      <Card>
        <h3 className="font-semibold mb-3">{t('wedding.budget')}</h3>
        <div className="flex items-center gap-4 mb-3">
          <ProgressRing value={b.committed ? (b.paid / b.committed) * 100 : 0} size={60} stroke={6} color="var(--wedding)" track="var(--wedding-soft)">
            <span className="text-[11px] muted text-center leading-tight">{b.committed ? Math.round(b.paid/b.committed*100) : 0}%</span>
          </ProgressRing>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm flex-1">
            {(['estimated', 'committed', 'paid', 'remaining'] as const).map((k) => (
              <div key={k}>
                <div className="muted text-xs">{t(`wedding.b.${k}`)}</div>
                <div className="font-semibold tabular-nums">{money(b[k], w.currency)}</div>
              </div>
            ))}
          </div>
        </div>
        <Progress value={b.committed ? b.paid / b.committed : 0} color="#f43f5e" label={t('wedding.b.paid')} />
        {b.overdue.length > 0 && <p className="text-sm text-red-600 mt-2">{t('wedding.overdue', { n: b.overdue.length })}</p>}
        <details className="mt-3 text-xs muted">
          <summary className="cursor-pointer">{t('wedding.definitions')}</summary>
          <ul className="mt-2 space-y-1 list-disc ps-4">
            {(['estimated', 'committed', 'paid', 'remaining', 'uncommitted'] as const).map((k) => <li key={k}>{t(`wedding.def.${k}`)}</li>)}
          </ul>
        </details>
      </Card>
      <Card>
        <h3 className="font-semibold mb-2">{t('wedding.upNext')}</h3>
        {upcoming.length === 0 ? <p className="muted text-sm">{t('wedding.allDone')}</p> : (
          <ul className="space-y-1.5 text-sm">
            {upcoming.map((x) => (
              <li key={x.id} className="flex justify-between gap-2">
                <span>{x.title}</span>
                <span className={cx('tabular-nums', x.dueDate && x.dueDate < today ? 'text-red-600' : 'muted')}>{date(x.dueDate)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Events({ data }: { data: ReturnType<typeof useWedding> }) {
  const { date } = useApp();
  const toast = useToast();
  const [edit, setEdit] = useState<Partial<WeddingEvent> | null>(null);
  const [tl, setTl] = useState<Record<string, { time: string; title: string }>>({});
  const r = (id: string) => rsvpSummary(data.guests, id);
  return (
    <div className="space-y-3">
      <Button variant="primary" onClick={() => setEdit({ name: '' })}><Plus size={16} /> {t('wedding.addEvent')}</Button>
      {data.events.map((e) => {
        const s = r(e.id);
        const items = data.timeline.filter((x) => x.eventId === e.id);
        const f = tl[e.id] ?? { time: '', title: '' };
        return (
          <Card key={e.id}>
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold">{e.name}</h3>
                <p className="text-sm muted flex flex-wrap gap-x-3 gap-y-1 mt-0.5">
                  <span className="flex items-center gap-1"><CalendarDays size={14} /> {date(e.date)} {e.startTime ?? ''}</span>
                  {e.venue && <span className="flex items-center gap-1"><MapPin size={14} /> {e.venue}</span>}
                  <span className="flex items-center gap-1"><Users size={14} /> {t('wedding.eventRsvp', { a: s.accepted, i: s.invited })}</span>
                </p>
              </div>
              <IconButton label={t('common.edit')} onClick={() => setEdit(e)}><Pencil size={16} /></IconButton>
              <IconButton label={t('common.delete')} onClick={async () => { await deleteEvent(e.id); toast(t('wedding.eventDeleted')); }}><Trash2 size={16} /></IconButton>
            </div>
            <ol className="mt-3 border-s-2 hairline ps-4 space-y-1.5">
              {items.map((x) => (
                <li key={x.id} className="text-sm flex items-center gap-2">
                  <span className="tabular-nums muted w-12">{x.time}</span>
                  <span className="flex-1">{x.title}</span>
                  <IconButton label={t('common.delete')} className="h-8 w-8" onClick={() => db.timeline.delete(x.id)}><Trash2 size={14} /></IconButton>
                </li>
              ))}
            </ol>
            <form
              className="flex gap-2 mt-2"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (!f.title.trim() || !/^\d{2}:\d{2}$/.test(f.time)) return;
                await db.timeline.add({ id: newId(), eventId: e.id, time: f.time, title: cleanText(f.title, 200), order: items.length });
                setTl({ ...tl, [e.id]: { time: '', title: '' } });
              }}
            >
              <Input aria-label={t('wedding.time')} type="time" className="w-28" value={f.time} onChange={(ev) => setTl({ ...tl, [e.id]: { ...f, time: ev.target.value } })} />
              <Input aria-label={t('wedding.timelineItem')} placeholder={t('wedding.timelineItem')} value={f.title} onChange={(ev) => setTl({ ...tl, [e.id]: { ...f, title: ev.target.value } })} />
              <IconButton label={t('common.add')} type="submit"><Plus size={18} /></IconButton>
            </form>
          </Card>
        );
      })}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('wedding.editEvent') : t('wedding.addEvent')} footer={<><Button onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={async () => {
          if (!edit.name?.trim()) return;
          await db.weddingEvents.put({ id: edit.id ?? newId(), weddingId: data.wedding!.id, name: cleanText(edit.name, 120), date: edit.date || undefined, startTime: edit.startTime || undefined, venue: edit.venue ? cleanText(edit.venue, 200) : undefined, notes: edit.notes, order: edit.order ?? data.events.length });
          setEdit(null);
        }}>{t('common.save')}</Button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('common.name')}>{(a) => <Input {...a} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />}</Field>
            <Field label={t('wedding.venue')}>{(a) => <Input {...a} value={edit.venue ?? ''} onChange={(e) => setEdit({ ...edit, venue: e.target.value })} />}</Field>
            <Field label={t('common.date')}>{(a) => <Input {...a} type="date" value={edit.date ?? ''} onChange={(e) => setEdit({ ...edit, date: e.target.value })} />}</Field>
            <Field label={t('wedding.time')}>{(a) => <Input {...a} type="time" value={edit.startTime ?? ''} onChange={(e) => setEdit({ ...edit, startTime: e.target.value })} />}</Field>
          </div>
          <Field label={t('common.note')} className="mt-3">{(a) => <Textarea {...a} value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />}</Field>
        </Modal>
      )}
    </div>
  );
}

function Checklist({ data }: { data: ReturnType<typeof useWedding> }) {
  const { today, date } = useApp();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [eventId, setEventId] = useState('');
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const sorted = [...data.tasks].filter((x) => filter === 'all' || !x.done).sort((a, b) => Number(a.done) - Number(b.done) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const evName = new Map(data.events.map((e) => [e.id, e.name]));
  return (
    <div className="space-y-3">
      <Card>
        <form
          className="grid sm:grid-cols-[1fr_10rem_12rem_auto] gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!title.trim()) return;
            await db.weddingTasks.add({ id: newId(), weddingId: data.wedding!.id, title: cleanText(title, 200), dueDate: due || undefined, eventId: eventId || undefined, done: false, order: data.tasks.length });
            setTitle('');
          }}
        >
          <Field label={t('wedding.task')}>{(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label={t('wedding.due')}>{(a) => <Input {...a} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
          <Field label={t('wedding.event')}>{(a) => <Select {...a} value={eventId} onChange={(e) => setEventId(e.target.value)}><option value="">{t('wedding.anyEvent')}</option>{data.events.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
          <Button type="submit" variant="primary">{t('common.add')}</Button>
        </form>
      </Card>
      <div className="flex gap-2">
        <Button size="sm" variant={filter === 'open' ? 'primary' : 'secondary'} onClick={() => setFilter('open')}>{t('wedding.open')}</Button>
        <Button size="sm" variant={filter === 'all' ? 'primary' : 'secondary'} onClick={() => setFilter('all')}>{t('habits.all')}</Button>
      </div>
      <ul className="card divide-y divide-[var(--border)]">
        {sorted.length === 0 && <li className="p-4 muted text-sm">{t('wedding.allDone')}</li>}
        {sorted.map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-4 py-2.5">
            <button type="button" role="checkbox" aria-checked={x.done} aria-label={x.title} onClick={() => db.weddingTasks.update(x.id, { done: !x.done })} className={cx('h-6 w-6 shrink-0 rounded-md border-2 flex items-center justify-center', x.done ? 'bg-rose-500 border-rose-500 text-white' : 'hairline')}>
              {x.done && <Check size={14} strokeWidth={3} />}
            </button>
            <span className={cx('flex-1', x.done && 'line-through muted')}>
              {x.title}
              {x.eventId && <span className="text-xs muted"> · {evName.get(x.eventId)}</span>}
            </span>
            {x.dueDate && <span className={cx('text-xs tabular-nums', !x.done && x.dueDate < today ? 'text-red-600' : 'muted')}>{date(x.dueDate)}</span>}
            <IconButton label={t('common.delete')} onClick={async () => { await db.weddingTasks.delete(x.id); toast(t('common.deleted'), { undo: () => db.weddingTasks.put(x).then(() => {}) }); }}><Trash2 size={14} /></IconButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Guests({ data }: { data: ReturnType<typeof useWedding> }) {
  const toast = useToast();
  const [edit, setEdit] = useState<Partial<Guest> | null>(null);
  const [hh, setHh] = useState('');
  const [q, setQ] = useState('');
  const hmap = new Map(data.households.map((h) => [h.id, h.name]));
  const list = data.guests.filter((g) => !q || g.name.toLocaleLowerCase().includes(q.toLocaleLowerCase())).sort((a, b) => (hmap.get(a.householdId ?? '') ?? '~').localeCompare(hmap.get(b.householdId ?? '') ?? '~') || a.name.localeCompare(b.name));
  const exportCSV = () => {
    const { headers, rows } = guestsCSVRows(data.guests, data.events, hmap);
    download(`${safeFilename(data.wedding!.name)}-guests.csv`, toCSV(headers, rows), 'text/csv;charset=utf-8');
    toast(t('export.sensitive'));
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {data.events.map((e) => {
          const s = rsvpSummary(data.guests, e.id);
          return <Stat key={e.id} label={e.name} value={`${s.accepted}/${s.invited}`} hint={t('wedding.rsvpHint', { pending: s.pending, declined: s.declined })} />;
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => setEdit({ name: '', rsvp: Object.fromEntries(data.events.map((e) => [e.id, 'pending' as RSVP])) })}><Plus size={16} /> {t('wedding.addGuest')}</Button>
        <Button onClick={exportCSV}><Download size={16} /> {t('wedding.exportGuests')}</Button>
        <Input aria-label={t('common.search')} placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-56" />
      </div>
      <Card>
        <h3 className="font-semibold mb-2">{t('wedding.households')}</h3>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!hh.trim()) return; await db.households.add({ id: newId(), weddingId: data.wedding!.id, name: cleanText(hh, 120) }); setHh(''); }}>
          <Input aria-label={t('wedding.householdName')} placeholder={t('wedding.householdName')} value={hh} onChange={(e) => setHh(e.target.value)} />
          <Button type="submit">{t('common.add')}</Button>
        </form>
        <ul className="mt-2 text-sm divide-y divide-[var(--border)]">
          {data.households.map((h) => (
            <li key={h.id} className="flex items-center gap-2 py-1.5">
              <span className="flex-1">{h.name} <span className="muted text-xs">· {data.guests.filter((g) => g.householdId === h.id).length}</span></span>
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" className="h-4 w-4 accent-rose-500" checked={!!h.invitationSent} onChange={(e) => db.households.update(h.id, { invitationSent: e.target.checked })} />
                {t('wedding.invitationSent')}
              </label>
              <IconButton label={t('common.delete')} className="h-8 w-8" onClick={async () => { await db.guests.where('householdId').equals(h.id).modify((g) => { delete g.householdId; }); await db.households.delete(h.id); }}><Trash2 size={14} /></IconButton>
            </li>
          ))}
        </ul>
      </Card>
      {list.length === 0 ? <p className="muted text-sm card p-4">{t('wedding.noGuests')}</p> : (
        <ul className="card divide-y divide-[var(--border)]">
          {list.map((g) => (
            <li key={g.id} className="px-4 py-3">
              <div className="flex items-center gap-2">
                <button type="button" className="flex-1 text-start min-w-0" onClick={() => setEdit(g)}>
                  <span className="font-medium block truncate" dir="auto">{g.name}</span>
                  <span className="text-xs muted">{[g.householdId ? hmap.get(g.householdId) : '', g.side, g.dietary].filter(Boolean).join(' · ')}</span>
                </button>
                <IconButton label={t('common.delete')} onClick={async () => { await db.guests.delete(g.id); toast(t('common.deleted'), { undo: () => db.guests.put(g).then(() => {}) }); }}><Trash2 size={16} /></IconButton>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                {data.events.filter((e) => g.rsvp[e.id]).map((e) => (
                  <label key={e.id} className="text-xs flex items-center gap-1.5 surface-2 rounded-lg ps-2">
                    <span className="max-w-28 truncate">{e.name}</span>
                    <select aria-label={`${g.name} · ${e.name}`} value={g.rsvp[e.id]} onChange={(ev) => db.guests.update(g.id, { rsvp: { ...g.rsvp, [e.id]: ev.target.value as RSVP } })} className="bg-transparent h-8 rounded-lg text-xs">
                      {RSVPS.map((r) => <option key={r} value={r}>{t(`rsvp.${r}`)}</option>)}
                    </select>
                    <Badge tone={rsvpTone(g.rsvp[e.id]!)}>{t(`rsvp.${g.rsvp[e.id]}`)}</Badge>
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('wedding.editGuest') : t('wedding.addGuest')} footer={<><Button onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={async () => {
          if (!edit.name?.trim()) return;
          await db.guests.put({ id: edit.id ?? newId(), weddingId: data.wedding!.id, name: cleanText(edit.name, 150), householdId: edit.householdId || undefined, email: edit.email ? cleanText(edit.email, 200) : undefined, phone: edit.phone ? cleanText(edit.phone, 50) : undefined, side: edit.side ? cleanText(edit.side, 60) : undefined, dietary: edit.dietary ? cleanText(edit.dietary, 200) : undefined, rsvp: edit.rsvp ?? {}, custom: edit.custom });
          setEdit(null);
        }}>{t('common.save')}</Button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('wedding.guestName')} hint={t('wedding.nameHint')}>{(a) => <Input {...a} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />}</Field>
            <Field label={t('wedding.household')}>{(a) => <Select {...a} value={edit.householdId ?? ''} onChange={(e) => setEdit({ ...edit, householdId: e.target.value })}><option value="">—</option>{data.households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select>}</Field>
            <Field label={t('wedding.email')}>{(a) => <Input {...a} type="email" value={edit.email ?? ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />}</Field>
            <Field label={t('wedding.phone')}>{(a) => <Input {...a} type="tel" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />}</Field>
            <Field label={t('wedding.side')}>{(a) => <Input {...a} value={edit.side ?? ''} placeholder={t('wedding.sidePlaceholder')} onChange={(e) => setEdit({ ...edit, side: e.target.value })} />}</Field>
            <Field label={t('wedding.dietary')}>{(a) => <Input {...a} value={edit.dietary ?? ''} onChange={(e) => setEdit({ ...edit, dietary: e.target.value })} />}</Field>
          </div>
          <fieldset className="mt-4">
            <legend className="text-sm font-medium mb-2">{t('wedding.invitedTo')}</legend>
            <div className="space-y-2">
              {data.events.map((e) => {
                const on = !!edit.rsvp?.[e.id];
                return (
                  <div key={e.id} className="flex items-center gap-3">
                    <Toggle label={e.name} checked={on} onChange={(v) => { const r = { ...(edit.rsvp ?? {}) }; if (v) r[e.id] = 'pending'; else delete r[e.id]; setEdit({ ...edit, rsvp: r }); }} />
                    {on && <Select aria-label={`RSVP ${e.name}`} className="w-36 ms-auto" value={edit.rsvp![e.id]} onChange={(ev) => setEdit({ ...edit, rsvp: { ...edit.rsvp, [e.id]: ev.target.value as RSVP } })}>{RSVPS.map((r) => <option key={r} value={r}>{t(`rsvp.${r}`)}</option>)}</Select>}
                  </div>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-3"><CustomFieldsEditor entity="guest" values={edit.custom ?? {}} onChange={(custom) => setEdit({ ...edit, custom })} /></div>
        </Modal>
      )}
    </div>
  );
}

type VDraft = { id?: string; name: string; category: string; contact: string; estimate: string; quote: string; contracted: boolean; contract: string; notes: string; payments: (VendorPayment & { amount: string })[]; custom: Vendor['custom'] };

function Vendors({ data }: { data: ReturnType<typeof useWedding> }) {
  const { money, today, date, parse, decimalSep } = useApp();
  const w = data.wedding!;
  const [edit, setEdit] = useState<VDraft | null>(null);
  const [err, setErr] = useState('');
  const b = weddingBudget(data.vendors, today);
  const fmt = (m?: number) => (m === undefined ? '' : formatMoneyInput(m, w.currency, decimalSep));
  const toDraft = (v: Vendor): VDraft => ({ id: v.id, name: v.name, category: v.category, contact: v.contact ?? '', estimate: fmt(v.estimateMinor), quote: fmt(v.quoteMinor), contracted: v.contracted, contract: fmt(v.contractMinor), notes: v.notes ?? '', payments: v.payments.map((p) => ({ ...p, amount: fmt(p.amountMinor) })), custom: v.custom });
  const save = async () => {
    if (!edit || !edit.name.trim()) return setErr(t('err.required'));
    const p = (s: string) => (s.trim() ? parse(s, w.currency) : { ok: true as const, minor: undefined });
    const est = p(edit.estimate), q = p(edit.quote), c = p(edit.contract);
    const pays = edit.payments.map((x) => ({ x, r: parse(x.amount, w.currency) }));
    if (!est.ok || !q.ok || !c.ok || pays.some((y) => !y.r.ok)) return setErr(t('money.err.invalid'));
    await db.vendors.put({
      id: edit.id ?? newId(), weddingId: w.id, name: cleanText(edit.name, 150), category: cleanText(edit.category, 80) || t('wedding.vendor'), contact: edit.contact ? cleanText(edit.contact, 200) : undefined,
      estimateMinor: est.minor ?? 0, quoteMinor: q.minor, contracted: edit.contracted, contractMinor: c.minor, notes: edit.notes ? cleanText(edit.notes, 1000) : undefined,
      payments: pays.map(({ x, r }) => ({ id: x.id, label: cleanText(x.label, 80) || t('wedding.payment'), amountMinor: r.ok ? r.minor : 0, dueDate: x.dueDate || undefined, paidDate: x.paidDate || undefined })), custom: edit.custom,
    });
    setEdit(null);
    setErr('');
  };
  const exportBudget = () => {
    const rows = data.vendors.map((v) => [v.category, v.name, toDecimalString(v.estimateMinor, w.currency), v.quoteMinor !== undefined ? toDecimalString(v.quoteMinor, w.currency) : '', v.contracted ? 'yes' : 'no', toDecimalString(vendorCommitted(v), w.currency), toDecimalString(vendorPaid(v), w.currency), toDecimalString(vendorCommitted(v) - vendorPaid(v), w.currency), w.currency]);
    rows.push(['TOTAL', '', toDecimalString(b.estimated, w.currency), '', '', toDecimalString(b.committed, w.currency), toDecimalString(b.paid, w.currency), toDecimalString(b.remaining, w.currency), w.currency]);
    download(`${safeFilename(w.name)}-budget.csv`, toCSV(['Category', 'Vendor', 'Estimated', 'Quote', 'Contracted', 'Committed', 'Paid', 'Remaining', 'Currency'], rows), 'text/csv;charset=utf-8');
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(['estimated', 'committed', 'paid', 'remaining'] as const).map((k) => <Stat key={k} label={t(`wedding.b.${k}`)} value={money(b[k], w.currency)} />)}
      </div>
      <p className="text-xs muted">{t('wedding.budgetIndependent')}</p>
      <div className="flex gap-2 flex-wrap">
        <Button variant="primary" onClick={() => setEdit({ name: '', category: '', contact: '', estimate: '', quote: '', contracted: false, contract: '', notes: '', payments: [], custom: {} })}><Plus size={16} /> {t('wedding.addVendor')}</Button>
        <Button onClick={exportBudget}><Download size={16} /> {t('wedding.exportBudget')}</Button>
      </div>
      {data.vendors.length === 0 ? <p className="muted text-sm card p-4">{t('wedding.noVendors')}</p> : (
        <ul className="card divide-y divide-[var(--border)]">
          {data.vendors.map((v) => {
            const paid = vendorPaid(v), com = vendorCommitted(v);
            const next = v.payments.filter((p) => !p.paidDate && p.dueDate).sort((a, c) => a.dueDate!.localeCompare(c.dueDate!))[0];
            return (
              <li key={v.id} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <button type="button" className="flex-1 min-w-0 text-start" onClick={() => setEdit(toDraft(v))}>
                    <span className="font-medium block truncate flex items-center gap-2 flex-wrap">{v.name} {v.contracted ? <Badge tone="green" dot>{t('wedding.booked')}</Badge> : <Badge dot>{t('wedding.notBooked')}</Badge>}</span>
                    <span className="text-xs muted">{v.category} · {t('wedding.b.estimated')} {money(v.estimateMinor, w.currency)}{v.quoteMinor !== undefined ? ` · ${t('wedding.quote')} ${money(v.quoteMinor, w.currency)}` : ''}</span>
                  </button>
                  <IconButton label={t('common.delete')} onClick={() => db.vendors.delete(v.id)}><Trash2 size={16} /></IconButton>
                </div>
                {v.contracted && (
                  <div className="mt-2">
                    <div className="flex justify-between text-xs mb-1"><span className="muted">{t('wedding.paidOf', { paid: money(paid, w.currency), total: money(com, w.currency) })}</span>{next && <span className={cx('flex items-center gap-1', next.dueDate! < today ? 'text-red-600' : 'muted')}><Clock size={12} /> {money(next.amountMinor, w.currency)} · {date(next.dueDate)}</span>}</div>
                    <Progress value={com ? paid / com : 0} color="#f43f5e" label={v.name} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {edit && (
        <Modal open wide onClose={() => setEdit(null)} title={edit.id ? t('wedding.editVendor') : t('wedding.addVendor')} footer={<><span className="text-sm text-red-600 me-auto" role="alert">{err}</span><Button onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('common.name')}>{(a) => <Input {...a} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />}</Field>
            <Field label={t('wedding.category')}>{(a) => <Input {...a} value={edit.category} placeholder={t('wedding.categoryPlaceholder')} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />}</Field>
            <Field label={t('wedding.contact')}>{(a) => <Input {...a} value={edit.contact} onChange={(e) => setEdit({ ...edit, contact: e.target.value })} />}</Field>
            <MoneyField label={t('wedding.b.estimated')} currency={w.currency} value={edit.estimate} onChange={(v) => setEdit({ ...edit, estimate: v })} />
            <MoneyField label={t('wedding.quote')} currency={w.currency} value={edit.quote} onChange={(v) => setEdit({ ...edit, quote: v })} />
            <div className="flex flex-col justify-end"><Toggle label={t('wedding.contracted')} description={t('wedding.contractedHint')} checked={edit.contracted} onChange={(v) => setEdit({ ...edit, contracted: v })} /></div>
            {edit.contracted && <MoneyField label={t('wedding.contractTotal')} currency={w.currency} value={edit.contract} onChange={(v) => setEdit({ ...edit, contract: v })} />}
          </div>
          <h3 className="font-semibold mt-5 mb-2">{t('wedding.payments')}</h3>
          <ul className="space-y-2">
            {edit.payments.map((p, i) => (
              <li key={p.id} className="grid grid-cols-2 sm:grid-cols-[1fr_8rem_9.5rem_9.5rem_auto] gap-2 items-end">
                <Field label={t('wedding.paymentLabel')}>{(a) => <Input {...a} value={p.label} onChange={(e) => { const ps = [...edit.payments]; ps[i] = { ...p, label: e.target.value }; setEdit({ ...edit, payments: ps }); }} />}</Field>
                <Field label={`${t('finance.amount')} (${w.currency})`}>{(a) => <Input {...a} inputMode="decimal" value={p.amount} onChange={(e) => { const ps = [...edit.payments]; ps[i] = { ...p, amount: e.target.value }; setEdit({ ...edit, payments: ps }); }} />}</Field>
                <Field label={t('wedding.due')}>{(a) => <Input {...a} type="date" value={p.dueDate ?? ''} onChange={(e) => { const ps = [...edit.payments]; ps[i] = { ...p, dueDate: e.target.value }; setEdit({ ...edit, payments: ps }); }} />}</Field>
                <Field label={t('wedding.paidOn')}>{(a) => <Input {...a} type="date" value={p.paidDate ?? ''} onChange={(e) => { const ps = [...edit.payments]; ps[i] = { ...p, paidDate: e.target.value }; setEdit({ ...edit, payments: ps }); }} />}</Field>
                <IconButton label={t('common.delete')} onClick={() => setEdit({ ...edit, payments: edit.payments.filter((x) => x.id !== p.id) })}><Trash2 size={16} /></IconButton>
              </li>
            ))}
          </ul>
          <Button size="sm" className="mt-2" onClick={() => setEdit({ ...edit, payments: [...edit.payments, { id: newId(), label: edit.payments.length ? t('wedding.final') : t('wedding.deposit'), amount: '', amountMinor: 0 }] })}><Plus size={14} /> {t('wedding.addPayment')}</Button>
          <Field label={t('common.note')} className="mt-4">{(a) => <Textarea {...a} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />}</Field>
          <div className="mt-3"><CustomFieldsEditor entity="vendor" values={edit.custom ?? {}} onChange={(custom) => setEdit({ ...edit, custom })} /></div>
        </Modal>
      )}
    </div>
  );
}

export function WeddingPage() {
  const weddings = useLiveQuery(() => db.weddings.toArray().then((ws) => ws.sort((a, b) => a.createdAt.localeCompare(b.createdAt))), []);
  const [sel, setSel] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<'overview' | 'events' | 'checklist' | 'guests' | 'budget'>('overview');
  const [editW, setEditW] = useState<Wedding | null>(null);
  const toast = useToast();
  const current = useMemo(() => weddings?.find((w) => w.id === sel) ?? weddings?.[0], [weddings, sel]);
  const data = useWedding(current?.id);
  const { date } = useApp();
  if (!weddings) return null;
  return (
    <div className="fade-in">
      <PageHeader
        title={t('module.wedding.name')}
        accent="#f43f5e"
        subtitle={current ? `${current.name}${current.date ? ' · ' + date(current.date, 'long') : ''}` : undefined}
        actions={
          current && (
            <>
              {weddings.length > 1 && <Select aria-label={t('wedding.select')} value={current.id} onChange={(e) => setSel(e.target.value)} className="w-44">{weddings.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>}
              <Button onClick={() => setEditW(current)}><Pencil size={16} /> {t('common.edit')}</Button>
              <Button onClick={() => setCreating(true)}><Plus size={16} /> {t('wedding.another')}</Button>
            </>
          )
        }
      />
      {(!current || creating) && (
        <>
          {!current && <EmptyState title={t('wedding.emptyTitle')} body={t('wedding.emptyBody')} />}
          <div className="mt-4"><CreateWedding onCreated={(id) => { setSel(id); setCreating(false); setTab('overview'); }} /></div>
          {creating && <Button variant="ghost" className="mt-2" onClick={() => setCreating(false)}>{t('common.cancel')}</Button>}
        </>
      )}
      {current && !creating && data.wedding && (
        <>
          <Tabs label={t('module.wedding.name')} value={tab} onChange={setTab} tabs={[{ value: 'overview', label: t('wedding.tab.overview') }, { value: 'events', label: t('wedding.tab.events'), count: data.events.length }, { value: 'checklist', label: t('wedding.tab.checklist'), count: data.tasks.filter((x) => !x.done).length }, { value: 'guests', label: t('wedding.tab.guests'), count: data.guests.length }, { value: 'budget', label: t('wedding.tab.budget') }]} />
          {tab === 'overview' && <Overview data={data} />}
          {tab === 'events' && <Events data={data} />}
          {tab === 'checklist' && <Checklist data={data} />}
          {tab === 'guests' && <Guests data={data} />}
          {tab === 'budget' && <Vendors data={data} />}
        </>
      )}
      {editW && (
        <Modal open onClose={() => setEditW(null)} title={t('wedding.editWedding')} footer={<>
          <Button variant="ghost" className="text-red-600 me-auto" onClick={async () => { if (confirm(t('wedding.deleteConfirm', { name: editW.name }))) { await deleteWedding(editW.id); setEditW(null); setSel(undefined); toast(t('common.deleted')); } }}><Trash2 size={16} /> {t('common.delete')}</Button>
          <Button onClick={() => setEditW(null)}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={async () => { await db.weddings.put({ ...editW, name: cleanText(editW.name, 100) || current!.name }); setEditW(null); }}>{t('common.save')}</Button>
        </>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('common.name')}>{(a) => <Input {...a} value={editW.name} onChange={(e) => setEditW({ ...editW, name: e.target.value })} />}</Field>
            <Field label={t('wedding.date')} hint={t('wedding.dateHint')}>{(a) => <Input {...a} type="date" value={editW.date ?? ''} onChange={(e) => setEditW({ ...editW, date: e.target.value || undefined })} />}</Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
