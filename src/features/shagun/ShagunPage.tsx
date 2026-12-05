import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Gift as GiftIcon, Trash2, Pencil, Cake, Heart, CalendarHeart, ArrowDownLeft, ArrowUpRight, Search } from 'lucide-react';
import { db } from '../../db/db';
import type { Contact, ContactDate, Gift } from '../../db/types';
import { useApp } from '../../app/context';
import { t } from '../../i18n';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, Segmented, Select, Stat, cx } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { allCurrencies } from '../../core/money';
import { isValidISODate } from '../../core/dates';
import { newId, nowISO } from '../../core/ids';
import { cleanText, normalizeSearch } from '../../core/text';
import { MoneyField } from '../../modules/finance/FinancePage';
import { OCCASIONS, reciprocity, suggestGift, upcomingEvents, type UpcomingEvent } from './domain';

export const SOON_DAYS = 7;

/** Count of birthdays/anniversaries within 7 days — drives the nav/dashboard badge. */
export function useShagunSoon(): UpcomingEvent[] {
  const { today } = useApp();
  const contacts = useLiveQuery(() => db.contacts.toArray(), []);
  return useMemo(() => upcomingEvents(contacts ?? [], today, SOON_DAYS), [contacts, today]);
}

const dateIcon = (k: ContactDate['kind']) => (k === 'birthday' ? Cake : k === 'anniversary' ? Heart : CalendarHeart);

export function eventLabel(e: UpcomingEvent): string {
  const base = e.date.kind === 'other' ? e.date.label || t('shagun.kind.other') : t(`shagun.kind.${e.date.kind}`);
  return e.years !== undefined && e.years > 0 ? `${base} (${e.years})` : base;
}

export function daysLabel(days: number): string {
  return days === 0 ? t('timeline.today') : days === 1 ? t('shagun.tomorrow') : t('timeline.inDays', { n: days });
}

function ContactEditor({ c, onClose }: { c?: Contact; onClose: () => void }) {
  const [name, setName] = useState(c?.name ?? '');
  const [relation, setRelation] = useState(c?.relation ?? '');
  const [dates, setDates] = useState<ContactDate[]>(c?.dates ?? []);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const n = cleanText(name, 100).trim();
    if (!n) return setErr(t('err.required'));
    for (const d of dates) if (!(d.month >= 1 && d.month <= 12 && d.day >= 1 && d.day <= 31)) return setErr(t('err.date'));
    const now = nowISO();
    await db.contacts.put({ id: c?.id ?? newId(), name: n, relation: relation ? cleanText(relation, 60) : undefined, notes: c?.notes, dates, createdAt: c?.createdAt ?? now, updatedAt: now });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={c ? t('shagun.editContact') : t('shagun.addContact')} footer={<><span className="me-auto text-sm text-red-600" role="alert">{err}</span><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={t('common.name')}>{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
        <Field label={t('shagun.relation')}>{(a) => <Input {...a} value={relation} placeholder={t('shagun.relationPlaceholder')} onChange={(e) => setRelation(e.target.value)} />}</Field>
      </div>
      <h3 className="text-sm font-medium mt-4 mb-2">{t('shagun.dates')}</h3>
      <ul className="space-y-2">
        {dates.map((d, i) => (
          <li key={d.id} className="grid grid-cols-[1fr_auto_auto] sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-end">
            <Field label={t('shagun.occasionType')}>{(a) => <Select {...a} value={d.kind} onChange={(e) => setDates(dates.map((x, j) => (j === i ? { ...x, kind: e.target.value as ContactDate['kind'] } : x)))}>{(['birthday', 'anniversary', 'other'] as const).map((k) => <option key={k} value={k}>{t(`shagun.kind.${k}`)}</option>)}</Select>}</Field>
            <Field label={t('shagun.dateField')} hint={t('shagun.yearOptional')} className="col-span-3 sm:col-span-1 order-last sm:order-none">
              {(a) => (
                <Input
                  {...a}
                  type="date"
                  value={`${String(d.year ?? 2000).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`}
                  onChange={(e) => {
                    if (!isValidISODate(e.target.value)) return;
                    const [y, m, dd] = e.target.value.split('-').map(Number);
                    setDates(dates.map((x, j) => (j === i ? { ...x, year: y === 2000 && !x.year ? undefined : y, month: m!, day: dd! } : x)));
                  }}
                />
              )}
            </Field>
            <Field label={t('shagun.label')}>{(a) => <Input {...a} value={d.label ?? ''} onChange={(e) => setDates(dates.map((x, j) => (j === i ? { ...x, label: cleanText(e.target.value, 40) || undefined } : x)))} />}</Field>
            <IconButton label={t('common.delete')} onClick={() => setDates(dates.filter((_, j) => j !== i))}><Trash2 size={16} /></IconButton>
          </li>
        ))}
      </ul>
      <Button size="sm" className="mt-2" onClick={() => setDates([...dates, { id: newId(), kind: dates.some((x) => x.kind === 'birthday') ? 'anniversary' : 'birthday', month: 1, day: 1 }])}><Plus size={14} /> {t('shagun.addDate')}</Button>
    </Modal>
  );
}

function GiftForm({ contact, onDone }: { contact: Contact; onDone: () => void }) {
  const { prefs, today, parse } = useApp();
  const [f, setF] = useState({ direction: 'given' as Gift['direction'], amount: '', currency: prefs.currency, occasion: OCCASIONS[0]!, date: today, item: '', note: '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="grid sm:grid-cols-2 gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const p = parse(f.amount || '0', f.currency);
        if (!p.ok || p.minor < 0) return setErr(t('money.err.invalid'));
        if (p.minor === 0 && !f.item.trim()) return setErr(t('shagun.err.amountOrItem'));
        if (!isValidISODate(f.date)) return setErr(t('err.date'));
        await db.gifts.add({ id: newId(), contactId: contact.id, direction: f.direction, amountMinor: p.minor, currency: f.currency, occasion: cleanText(f.occasion, 60), date: f.date, item: f.item ? cleanText(f.item, 120) : undefined, note: f.note ? cleanText(f.note, 300) : undefined, createdAt: nowISO() });
        setF({ ...f, amount: '', item: '', note: '' });
        setErr(null);
        onDone();
      }}
    >
      <div className="sm:col-span-2">
        <Segmented label={t('shagun.direction')} value={f.direction} onChange={(v) => setF({ ...f, direction: v })} options={[{ value: 'given', label: t('shagun.given') }, { value: 'received', label: t('shagun.received') }]} />
      </div>
      <MoneyField label={t('finance.amount')} currency={f.currency} value={f.amount} onChange={(v) => setF({ ...f, amount: v })} />
      <Field label={t('settings.currency')}>{(a) => <Select {...a} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
      <Field label={t('shagun.occasion')}>{(a) => <Select {...a} value={f.occasion} onChange={(e) => setF({ ...f, occasion: e.target.value })}>{OCCASIONS.map((o) => <option key={o} value={o}>{t(`shagun.occ.${o}`)}</option>)}</Select>}</Field>
      <Field label={t('common.date')}>{(a) => <Input {...a} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
      <Field label={t('shagun.item')} hint={t('shagun.itemHint')}>{(a) => <Input {...a} value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} />}</Field>
      <Field label={t('common.note')}>{(a) => <Input {...a} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field>
      <div className="sm:col-span-2 flex items-center gap-3">
        <Button type="submit" variant="primary">{t('shagun.recordGift')}</Button>
        <span className="text-sm text-red-600" role="alert">{err}</span>
      </div>
    </form>
  );
}

function Suggestion({ gifts, currency }: { gifts: Gift[]; currency: string }) {
  const { money } = useApp();
  const s = suggestGift(gifts, currency);
  if (s.basis === 'none') return <p className="text-sm muted">{t('shagun.noSuggestion')}</p>;
  return (
    <p className="text-sm">
      <span className="muted">{t('shagun.suggested')}: </span>
      <strong className="tabular-nums">{money(s.amountMinor, currency)}</strong>
      <span className="muted"> · {t(`shagun.basis.${s.basis}`)}{s.shagunOne ? ` · ${t('shagun.plusOne')}` : ''}</span>
    </p>
  );
}

function ContactDetail({ c, onClose, onEdit }: { c: Contact; onClose: () => void; onEdit: () => void }) {
  const gifts = useLiveQuery(() => db.gifts.where('contactId').equals(c.id).toArray(), [c.id]) ?? [];
  const { money, date } = useApp();
  const toast = useToast();
  const currencies = [...new Set(gifts.map((g) => g.currency))].sort();
  const sorted = [...gifts].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Modal open wide onClose={onClose} title={c.name}>
      <div className="flex items-center gap-2 mb-3">
        {c.relation && <Badge>{c.relation}</Badge>}
        <Button size="sm" variant="ghost" onClick={onEdit}><Pencil size={14} /> {t('shagun.editContact')}</Button>
      </div>
      {currencies.map((cur) => {
        const r = reciprocity(gifts, cur);
        return (
          <div key={cur} className="mb-3">
            <div className="grid grid-cols-3 gap-2">
              <Stat label={`${t('shagun.given')} · ${cur}`} value={money(r.given, cur)} />
              <Stat label={`${t('shagun.received')} · ${cur}`} value={money(r.received, cur)} />
              <Stat label={t('shagun.balance')} value={money(r.balance, cur, true)} hint={r.balance > 0 ? t('shagun.youOwe') : r.balance < 0 ? t('shagun.theyOwe') : t('shagun.even')} />
            </div>
            <div className="mt-2"><Suggestion gifts={gifts} currency={cur} /></div>
          </div>
        );
      })}
      <Card className="mb-3">
        <h3 className="font-semibold mb-3 flex items-center gap-2"><GiftIcon size={16} /> {t('shagun.recordGift')}</h3>
        <GiftForm contact={c} onDone={() => toast(t('common.saved'))} />
      </Card>
      <h3 className="font-semibold mb-2">{t('shagun.history')}</h3>
      {sorted.length === 0 ? <p className="text-sm muted">{t('shagun.noGifts')}</p> : (
        <ul className="divide-y divide-[var(--border)]">
          {sorted.map((g) => (
            <li key={g.id} className="flex items-center gap-3 py-2">
              {g.direction === 'given' ? <ArrowUpRight size={16} className="text-rose-600" aria-label={t('shagun.given')} /> : <ArrowDownLeft size={16} className="text-emerald-600" aria-label={t('shagun.received')} />}
              <span className="flex-1 min-w-0">
                <span className="block truncate">{t(`shagun.occ.${g.occasion}`) === `shagun.occ.${g.occasion}` ? g.occasion : t(`shagun.occ.${g.occasion}`)}{g.item ? ` · ${g.item}` : ''}</span>
                <span className="text-xs muted">{date(g.date)}{g.note ? ` · ${g.note}` : ''}</span>
              </span>
              <span className="tabular-nums font-medium">{money(g.amountMinor, g.currency)}</span>
              <IconButton label={t('common.delete')} onClick={async () => { await db.gifts.delete(g.id); toast(t('common.deleted'), { undo: () => db.gifts.put(g).then(() => {}) }); }}><Trash2 size={14} /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function ShagunPage() {
  const contacts = useLiveQuery(() => db.contacts.orderBy('name').toArray(), []);
  const gifts = useLiveQuery(() => db.gifts.toArray(), []);
  const { today, prefs, money, date } = useApp();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Contact | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Contact | null>(null);
  const upcoming = useMemo(() => upcomingEvents(contacts ?? [], today, 30), [contacts, today]);
  if (!contacts || !gifts) return null;
  const byContact = new Map<string, Gift[]>();
  for (const g of gifts) byContact.set(g.contactId, [...(byContact.get(g.contactId) ?? []), g]);
  const shown = contacts.filter((c) => !q || normalizeSearch(c.name + ' ' + (c.relation ?? '')).includes(normalizeSearch(q)));
  const openContact = contacts.find((c) => c.id === open);
  const curFor = (cid: string) => {
    const gs = byContact.get(cid) ?? [];
    return gs.length ? [...gs].sort((a, b) => b.date.localeCompare(a.date))[0]!.currency : prefs.currency;
  };
  return (
    <div className="fade-in space-y-5">
      <PageHeader title={t('shagun.title')} accent="#e11d48" subtitle={t('shagun.subtitle')} actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> {t('shagun.addContact')}</Button>} />
      <Card>
        <h2 className="font-semibold mb-2 flex items-center gap-2"><CalendarHeart size={18} /> {t('shagun.upcoming')}</h2>
        {upcoming.length === 0 ? <p className="text-sm muted">{t('shagun.noUpcoming')}</p> : (
          <ul className="divide-y divide-[var(--border)]">
            {upcoming.map((e) => {
              const I = dateIcon(e.date.kind);
              const cur = curFor(e.contact.id);
              const s = suggestGift(byContact.get(e.contact.id) ?? [], cur);
              return (
                <li key={e.contact.id + e.date.id}>
                  <button type="button" className="w-full text-start flex items-center gap-3 py-2.5" onClick={() => setOpen(e.contact.id)}>
                    <I size={18} className="text-rose-500 shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block truncate font-medium">{e.contact.name}</span>
                      <span className="text-xs muted">{eventLabel(e)} · {date(e.on)}</span>
                    </span>
                    <span className="text-end">
                      <Badge tone={e.days <= SOON_DAYS ? 'rose' : 'neutral'}>{daysLabel(e.days)}</Badge>
                      {s.basis !== 'none' && <span className="block text-xs muted mt-0.5 tabular-nums">{t('shagun.suggestedShort', { amount: money(s.amountMinor, cur) })}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {contacts.length === 0 ? (
        <EmptyState icon={<GiftIcon size={28} />} title={t('shagun.emptyTitle')} body={t('shagun.emptyBody')} action={<Button variant="primary" onClick={() => setEditing('new')}>{t('shagun.addContact')}</Button>} />
      ) : (
        <section aria-labelledby="contacts-h">
          <div className="flex items-center gap-2 mb-2">
            <h2 id="contacts-h" className="font-semibold flex-1">{t('shagun.contacts')} <span className="muted tabular-nums">{contacts.length}</span></h2>
            <label className="relative">
              <span className="sr-only">{t('common.search')}</span>
              <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 muted" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('common.search')} className="ps-8 h-9 w-44" />
            </label>
          </div>
          <ul className="grid sm:grid-cols-2 gap-3">
            {shown.map((c) => {
              const cur = curFor(c.id);
              const r = reciprocity(byContact.get(c.id) ?? [], cur);
              return (
                <li key={c.id} className="card p-4 flex items-start gap-3">
                  <button type="button" className="flex-1 min-w-0 text-start" onClick={() => setOpen(c.id)} aria-label={t('shagun.openContact', { name: c.name })}>
                    <span className="font-semibold block truncate">{c.name}</span>
                    <span className="text-xs muted block">{c.relation ?? ''}{c.relation && c.dates.length ? ' · ' : ''}{c.dates.map((d) => t(`shagun.kind.${d.kind}`)).join(', ')}</span>
                    {r.count > 0 && <span className={cx('text-xs tabular-nums', r.balance > 0 ? 'text-amber-700 dark:text-amber-400' : 'muted')}>{t('shagun.summary', { given: money(r.given, cur), received: money(r.received, cur) })}</span>}
                  </button>
                  <IconButton label={t('shagun.deleteNamed', { name: c.name })} onClick={() => setDeleting(c)}><Trash2 size={16} /></IconButton>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="text-xs muted">{t('shagun.suggestionHow')}</p>
      {editing && <ContactEditor c={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {openContact && !editing && <ContactDetail c={openContact} onClose={() => setOpen(null)} onEdit={() => setEditing(openContact)} />}
      <ConfirmDialog
        open={!!deleting}
        title={t('shagun.deleteTitle', { name: deleting?.name ?? '' })}
        body={t('shagun.deleteBody', { n: deleting ? (byContact.get(deleting.id) ?? []).length : 0 })}
        confirmLabel={t('common.delete')}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          const c = deleting!;
          await db.transaction('rw', db.contacts, db.gifts, async () => {
            await db.gifts.where('contactId').equals(c.id).delete();
            await db.contacts.delete(c.id);
          });
          setDeleting(null);
          toast(t('common.deleted'));
        }}
      />
    </div>
  );
}
