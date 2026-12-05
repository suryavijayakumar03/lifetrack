import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Copy, Archive, Share2, Download, Trash2, Check, ShoppingCart, History, Wallet, ChevronLeft, Pencil, Tags, Globe, TrendingUp, TrendingDown, LineChart, Store } from 'lucide-react';
import { db } from '../../db/db';
import type { GroceryItem, GroceryList, GroceryTrip } from '../../db/types';
import { useApp } from '../../app/context';
import { useModules, PACK_COUNTRIES } from '../../app/store';
import { t } from '../../i18n';
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressRing, Select, Tabs, Textarea, cx } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { buildCatalogue, categoryName, displayName, packFor, searchCatalogue, PACKS, type Suggestion } from './catalogue';

const CAT_COLORS: Record<string, string> = { produce: '#22c55e', dairy: '#3b82f6', meat: '#ef4444', bakery: '#f97316', beverages: '#06b6d4', snacks: '#f59e0b', frozen: '#818cf8', household: '#94a3b8', personal: '#ec4899', pantry: '#a16207', other: '#71717a' };
function catDot(cat: string) { return CAT_COLORS[cat] ?? CAT_COLORS.other!; }
import { addItem, changeListCountry, comparePrice, completeTrip, createList, duplicateList, groceryTotals, lastPrice, listAsCSV, listAsText, monthOverMonth, previewTripExpense, previousPrice, priceHistory, recordPrice, saveTripExpense, type FinancePreview } from './repo';
import { allCurrencies, formatMoneyInput } from '../../core/money';
import { UNIT_IDS, canConvert, convert, formatQuantity, parseQuantity, UNITS } from '../../core/units';
import { newId, nowISO } from '../../core/ids';
import { cleanText, download, safeFilename, isRTLText, normalizeSearch } from '../../core/text';
import { regionName } from '../../app/pages/Settings';
import { MoneyField } from '../finance/FinancePage';

const KINDS: GroceryList['kind'][] = ['week', 'household', 'store', 'market', 'occasion', 'other'];
const REGIONS = ['GENERIC', ...PACK_COUNTRIES, 'FR', 'DE', 'AU', 'CA', 'SG', 'SA', 'NG'];

/** Month-over-month grocery spend from completed trips. */
export function MonthComparison({ compact }: { compact?: boolean }) {
  const trips = useLiveQuery(() => db.groceryTrips.toArray(), []);
  const { today, money } = useApp();
  if (!trips) return null;
  const rows = monthOverMonth(trips, today);
  if (!rows.length) return null;
  return (
    <div className={cx(!compact && 'card p-4 mb-4')} aria-label={t('grocery.mom.title')}>
      {!compact && <h2 className="font-semibold mb-2">{t('grocery.mom.title')}</h2>}
      <ul className="space-y-1.5">
        {rows.map((r) => {
          const up = r.change !== null && r.change > 0;
          const Icon = up ? TrendingUp : TrendingDown;
          return (
            <li key={r.currency} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
              <span><span className="muted">{t('grocery.mom.thisMonth')}</span> <strong className="tabular-nums">{money(r.thisMonth, r.currency)}</strong></span>
              <span><span className="muted">{t('grocery.mom.lastMonth')}</span> <span className="tabular-nums">{money(r.lastMonth, r.currency)}</span></span>
              {r.change !== null && (
                <span className={cx('inline-flex items-center gap-1 tabular-nums', up ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400')}>
                  <Icon size={14} /> {t(up ? 'grocery.mom.up' : 'grocery.mom.down', { pct: Math.abs(Math.round(r.change * 100)) })}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {!compact && <p className="text-xs muted mt-2">{t('grocery.mom.hint')}</p>}
    </div>
  );
}

export function GroceryWidget() {
  const lists = useLiveQuery(() => db.groceryLists.orderBy('order').toArray(), []);
  const items = useLiveQuery(() => db.groceryItems.toArray(), []);
  if (!lists || !items) return null;
  const live = lists.filter((l) => !l.archivedAt);
  if (!live.length) return <p className="muted text-sm">{t('grocery.widgetEmpty')}</p>;
  return (
    <>
    <div className="mb-3"><MonthComparison compact /></div>
    <ul className="space-y-2">
      {live.slice(0, 4).map((l) => {
        const its = items.filter((i) => i.listId === l.id);
        const left = its.filter((i) => !i.checked).length;
        return (
          <li key={l.id}>
            <Link to={`/grocery/${l.id}`} className="flex items-center gap-3 rounded-xl surface-2 px-3 py-2.5 hover:opacity-90 press">
              <div className="flex-1 min-w-0">
                <span className="truncate text-sm font-medium block">{l.name}</span>
                <div className="mt-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--grocery-soft)' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${its.length ? Math.round((its.length - left) / its.length * 100) : 0}%`, background: 'var(--grocery)' }} />
                </div>
              </div>
              <span className="text-xs tabular-nums text-muted shrink-0">{left > 0 ? t('grocery.left', { n: left }) : '✓'}</span>
            </Link>
          </li>
        );
      })}
    </ul>
    </>
  );
}

function NewList({ onClose }: { onClose: () => void }) {
  const { prefs } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', kind: 'week' as GroceryList['kind'], country: prefs.groceryCountry, currency: packFor(prefs.groceryCountry).currency ?? prefs.currency });
  return (
    <Modal open onClose={onClose} title={t('grocery.newList')} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={async () => { const id = await createList({ ...f, name: f.name || t('grocery.defaultName') }); onClose(); nav(`/grocery/${id}`); }}>{t('common.create')}</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={t('common.name')}>{(a) => <Input {...a} value={f.name} placeholder={t('grocery.defaultName')} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />}</Field>
        <Field label={t('grocery.kind')}>{(a) => <Select {...a} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as GroceryList['kind'] })}>{KINDS.map((k) => <option key={k} value={k}>{t(`grocery.kind.${k}`)}</option>)}</Select>}</Field>
        <Field label={t('grocery.region')} hint={t('grocery.regionHint')}>{(a) => <Select {...a} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>{REGIONS.map((c) => <option key={c} value={c}>{regionName(c)}{PACKS[c] && c !== 'GENERIC' ? ' ★' : ''}</option>)}</Select>}</Field>
        <Field label={t('settings.currency')} hint={t('grocery.currencyHint')}>{(a) => <Select {...a} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
      </div>
      <p className="text-xs muted mt-3">{t('grocery.packsNote')}</p>
    </Modal>
  );
}

function SaveToFinance({ trip, onClose }: { trip: GroceryTrip; onClose: () => void }) {
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];
  const cats = useLiveQuery(() => db.categories.where('kind').equals('expense').toArray(), []) ?? [];
  const { money, date } = useApp();
  const toast = useToast();
  const match = accounts.filter((a) => a.currency === trip.currency && !a.archivedAt);
  const [acc, setAcc] = useState('');
  const [cat, setCat] = useState('');
  const [preview, setPreview] = useState<FinancePreview | { error: string } | null>(null);
  const accountId = acc || match[0]?.id || '';
  const categoryId = cat || cats.find((c) => /grocer/i.test(c.name))?.id || '';
  return (
    <Modal open onClose={onClose} title={t('grocery.saveToFinance')} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button>{!preview ? <Button variant="primary" disabled={!accountId} onClick={async () => setPreview(await previewTripExpense(trip.id, accountId, categoryId || undefined))}>{t('grocery.previewExpense')}</Button> : 'tx' in preview ? <Button variant="primary" onClick={async () => { const r = await saveTripExpense(trip.id, accountId, categoryId || undefined); toast('error' in r ? t('grocery.saveFailed') : r.created ? t('grocery.expenseCreated') : t('grocery.expenseExists')); onClose(); }}>{preview.exists ? t('grocery.linkExisting') : t('grocery.createExpense')}</Button> : null}</>}>
      {match.length === 0 ? <p className="text-sm">{t('grocery.noAccount', { currency: trip.currency })}</p> : (
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('finance.account')}>{(a) => <Select {...a} value={accountId} onChange={(e) => { setAcc(e.target.value); setPreview(null); }}>{match.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
            <Field label={t('finance.category')}>{(a) => <Select {...a} value={categoryId} onChange={(e) => { setCat(e.target.value); setPreview(null); }}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          </div>
          {preview && ('error' in preview ? <p className="text-sm text-red-600" role="alert">{t(`grocery.err.${preview.error}`)}</p> : (
            <div className="rounded-xl surface-2 p-3 text-sm space-y-1" aria-live="polite">
              <p className="font-medium">{t('grocery.willCreate')}</p>
              <p>{t('finance.expense')}: <strong>{money(preview.tx.amountMinor, preview.tx.currency)}</strong> · {date(preview.tx.date)} · {preview.tx.payee}</p>
              <p className="muted">{preview.tx.note}{trip.unpricedCount ? ` · ${t('grocery.excludesUnpriced', { n: trip.unpricedCount })}` : ''}</p>
              {preview.exists && <Badge tone="amber">{t('grocery.alreadyLinked')}</Badge>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function HistoryList() {
  const trips = useLiveQuery(() => db.groceryTrips.orderBy('date').reverse().toArray(), []);
  const mods = useModules();
  const financeActive = mods?.some((m) => m.id === 'finance' && m.status === 'active');
  const { money, date } = useApp();
  const [save, setSave] = useState<GroceryTrip | null>(null);
  if (!trips) return null;
  if (!trips.length) return <p className="muted text-sm card p-4">{t('grocery.noHistory')}</p>;
  return (
    <>
      <ul className="card divide-y divide-[var(--border)]">
        {trips.map((tr) => (
          <li key={tr.id} className="px-4 py-3">
            <details>
              <summary className="flex items-center gap-3 cursor-pointer list-none">
                <span className="flex-1 min-w-0">
                  <span className="font-medium block truncate">{tr.listName}</span>
                  <span className="text-xs muted">{date(tr.date)} · {t('grocery.items', { n: tr.items.length })} · {regionName(tr.country)}</span>
                </span>
                <span className="text-end text-sm tabular-nums">
                  <span className="font-semibold block">{money(tr.actualMinor, tr.currency)}</span>
                  <span className="text-xs muted">{t('grocery.est')} {money(tr.estMinor, tr.currency)}</span>
                </span>
              </summary>
              <ul className="mt-2 text-sm muted space-y-0.5 ps-1">
                {tr.items.map((i) => <li key={i.id} dir="auto">{i.name} · {i.qty} {i.unit}{i.actualMinor !== undefined ? ` · ${money(i.actualMinor, tr.currency)}` : ''}</li>)}
              </ul>
              {tr.unpricedCount > 0 && <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">{t('grocery.excludesUnpriced', { n: tr.unpricedCount })}</p>}
            </details>
            <div className="mt-2 flex gap-2">
              {tr.financeTxId ? <Badge tone="green">{t('grocery.savedToFinance')}</Badge> : financeActive && tr.actualMinor > 0 ? <Button size="sm" onClick={() => setSave(tr)}><Wallet size={14} /> {t('grocery.saveToFinance')}</Button> : null}
            </div>
          </li>
        ))}
      </ul>
      {save && <SaveToFinance trip={save} onClose={() => setSave(null)} />}
    </>
  );
}

function CustomItems() {
  const custom = useLiveQuery(() => db.groceryCustom.toArray(), []) ?? [];
  const { prefs } = useApp();
  const [f, setF] = useState({ name: '', aliases: '', category: 'other', unit: 'pc', country: '*' });
  return (
    <div className="space-y-3">
      <p className="text-sm muted">{t('grocery.customHint')}</p>
      <Card>
        <form className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end" onSubmit={async (e) => { e.preventDefault(); if (!f.name.trim()) return; await db.groceryCustom.add({ id: newId(), country: f.country, name: cleanText(f.name, 100).trim(), aliases: f.aliases.split(',').map((s) => cleanText(s, 60).trim()).filter(Boolean), category: f.category, unit: f.unit }); setF({ ...f, name: '', aliases: '' }); }}>
          <Field label={t('common.name')} className="col-span-2">{(a) => <Input {...a} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          <Field label={t('grocery.aliases')} className="col-span-2">{(a) => <Input {...a} value={f.aliases} placeholder="a, b" onChange={(e) => setF({ ...f, aliases: e.target.value })} />}</Field>
          <Field label={t('grocery.unit')}>{(a) => <Select {...a} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{UNIT_IDS.map((u) => <option key={u} value={u}>{t(`unit.${u}`)}</option>)}</Select>}</Field>
          <Field label={t('grocery.region')}>{(a) => <Select {...a} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}><option value="*">{t('grocery.allRegions')}</option>{REGIONS.map((c) => <option key={c} value={c}>{regionName(c)}</option>)}</Select>}</Field>
          <Field label={t('grocery.category')} className="col-span-2">{(a) => <Select {...a} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{packFor(prefs.groceryCountry).categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          <Button type="submit" variant="primary">{t('common.add')}</Button>
        </form>
      </Card>
      <ul className="card divide-y divide-[var(--border)]">
        {custom.length === 0 && <li className="p-4 text-sm muted">{t('grocery.noCustom')}</li>}
        {custom.map((c) => (
          <li key={c.id} className="flex items-center gap-2 px-4 py-2 text-sm">
            <span className="flex-1" dir="auto">{c.hidden ? <s>{c.name}</s> : c.name} <span className="muted text-xs">{c.aliases.join(', ')} · {c.country === '*' ? t('grocery.allRegions') : regionName(c.country)}</span></span>
            {c.hidden && <Badge>{t('grocery.hiddenSuggestion')}</Badge>}
            <IconButton label={t('common.delete')} onClick={() => db.groceryCustom.delete(c.id)}><Trash2 size={14} /></IconButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GroceryPage() {
  const lists = useLiveQuery(() => db.groceryLists.orderBy('order').toArray(), []);
  const items = useLiveQuery(() => db.groceryItems.toArray(), []);
  const [tab, setTab] = useState<'lists' | 'history' | 'catalogue'>(() => {
    const v = sessionStorage.getItem('groceryTab');
    sessionStorage.removeItem('groceryTab');
    return v === 'catalogue' || v === 'history' ? v : 'lists';
  });
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const { money } = useApp();
  const toast = useToast();
  if (!lists || !items) return null;
  const shown = lists.filter((l) => (showArchived ? l.archivedAt : !l.archivedAt));
  return (
    <div className="fade-in">
      <PageHeader title={t('module.grocery.name')} accent="#f59e0b" subtitle={t('grocery.subtitle')} actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus size={18} /> {t('grocery.newList')}</Button>} />
      <Tabs label={t('module.grocery.name')} value={tab} onChange={setTab} tabs={[{ value: 'lists', label: t('grocery.tab.lists'), count: lists.filter((l) => !l.archivedAt).length }, { value: 'history', label: t('grocery.tab.history') }, { value: 'catalogue', label: t('grocery.tab.catalogue') }]} />
      {tab === 'lists' && (lists.length === 0 ? (
        <EmptyState icon={<ShoppingCart size={28} />} title={t('grocery.emptyTitle')} body={t('grocery.emptyBody')} action={<Button variant="primary" onClick={() => setCreating(true)}>{t('grocery.newList')}</Button>} />
      ) : (
        <>
          <MonthComparison />
          <div className="grid sm:grid-cols-2 gap-3">
            {shown.map((l) => {
              const its = items.filter((i) => i.listId === l.id);
              const tot = groceryTotals(its);
              return (
                <article key={l.id} className="card p-4 flex flex-col gap-2">
                  <Link to={`/grocery/${l.id}`} className="block">
                    <h2 className="font-semibold text-lg truncate" dir="auto">{l.name}</h2>
                    <p className="text-xs muted">{t(`grocery.kind.${l.kind}`)} · {regionName(l.country)} · {l.currency}{l.store ? ` · ${l.store}` : ''}</p>
                  </Link>
                  <p className="text-sm">{t('grocery.progress', { done: tot.checked, total: tot.count })} · {t('grocery.est')} {money(tot.estMinor, l.currency)}</p>
                  <div className="flex gap-1 mt-auto">
                    <IconButton label={t('grocery.duplicate')} onClick={async () => { await duplicateList(l.id, t('grocery.copyOf', { name: l.name })); toast(t('grocery.duplicated')); }}><Copy size={16} /></IconButton>
                    <IconButton label={l.archivedAt ? t('common.restore') : t('common.archive')} onClick={() => db.groceryLists.update(l.id, { archivedAt: l.archivedAt ? undefined : nowISO() })}><Archive size={16} /></IconButton>
                  </div>
                </article>
              );
            })}
          </div>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowArchived((s) => !s)}>{showArchived ? t('grocery.showActive') : t('grocery.showArchived')}</Button>
        </>
      ))}
      {tab === 'history' && <HistoryList />}
      {tab === 'catalogue' && <CustomItems />}
      {creating && <NewList onClose={() => setCreating(false)} />}
    </div>
  );
}

function ItemEditor({ item, list, onClose }: { item: GroceryItem; list: GroceryList; onClose: () => void }) {
  const { decimalSep, parse, money, date, prefs } = useApp();
  const fmt = (m?: number) => (m === undefined ? '' : formatMoneyInput(m, list.currency, decimalSep));
  const [d, setD] = useState({ name: item.name, qty: formatQuantity(item.qty, prefs.numberLocale), unit: item.unit, category: item.category, brand: item.brand ?? '', notes: item.notes ?? '', est: fmt(item.estMinor), actual: fmt(item.actualMinor), packQty: item.packSize ? String(item.packSize.qty) : '', packUnit: item.packSize?.unit ?? 'g' });
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const toast = useToast();
  const { today } = useApp();
  const last = useLiveQuery(() => previousPrice(item, list.currency, today), [item.id, today]);
  const actualParsed = d.actual ? parse(d.actual, list.currency) : null;
  const qty = parseQuantity(d.qty, decimalSep);
  const packQty = d.packQty ? parseQuantity(d.packQty, decimalSep) : null;
  const pack = packQty && !UNITS[d.packUnit]?.dim.includes('package') ? { qty: packQty, unit: d.packUnit } : undefined;
  const altUnits = UNIT_IDS.filter((u) => u !== d.unit && (canConvert(d.unit, u) || (pack && convert(1, d.unit, u, pack) !== null)));
  const save = async () => {
    const est = d.est ? parse(d.est, list.currency) : { ok: true as const, minor: undefined };
    const act = d.actual ? parse(d.actual, list.currency) : { ok: true as const, minor: undefined };
    if (!d.name.trim()) return setErr(t('err.required'));
    if (qty === null) return setErr(t('grocery.err.qty'));
    if (!est.ok || !act.ok || (est.minor ?? 0) < 0 || (act.minor ?? 0) < 0) return setErr(t('money.err.invalid'));
    const patch = { name: cleanText(d.name, 120).trim(), qty, unit: d.unit, category: d.category, brand: d.brand ? cleanText(d.brand, 60) : undefined, notes: d.notes ? cleanText(d.notes, 300) : undefined, estMinor: est.minor, actualMinor: act.minor, packSize: pack };
    await db.groceryItems.update(item.id, patch);
    // Price memory: remember the actual price with today's date and the list's store.
    if (act.minor !== undefined && act.minor !== item.actualMinor) {
      await recordPrice({ ...item, ...patch }, list, today);
      const ch = last ? comparePrice(act.minor, qty, d.unit, last) : null;
      if (ch?.up) toast(t('grocery.priceUpToast', { name: patch.name, pct: Math.max(1, Math.round(ch.change * 100)) }), { tone: 'error' });
    }
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={t('grocery.editItem')} footer={<><span className="me-auto text-sm text-red-600" role="alert">{err}</span><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('common.name')} className="col-span-2">{(a) => <Input {...a} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />}</Field>
        <Field label={t('grocery.qty')} hint={t('grocery.qtyHint')} error={d.qty && qty === null ? t('grocery.err.qty') : undefined}>{(a) => <Input {...a} inputMode="decimal" value={d.qty} onChange={(e) => setD({ ...d, qty: e.target.value })} />}</Field>
        <Field label={t('grocery.unit')}>{(a) => <Select {...a} value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })}>{UNIT_IDS.map((u) => <option key={u} value={u}>{t(`unit.${u}`)}</option>)}</Select>}</Field>
        {qty !== null && altUnits.length > 0 && (
          <p className="col-span-2 text-xs muted">≈ {altUnits.slice(0, 4).map((u) => `${formatQuantity(convert(qty, d.unit, u, pack)!, prefs.numberLocale)} ${t(`unit.${u}`)}`).join(' · ')}</p>
        )}
        {UNITS[d.unit]?.dim === 'package' && (
          <>
            <Field label={t('grocery.packSize')} hint={t('grocery.packSizeHint')}>{(a) => <Input {...a} inputMode="decimal" value={d.packQty} onChange={(e) => setD({ ...d, packQty: e.target.value })} />}</Field>
            <Field label={t('grocery.packUnit')}>{(a) => <Select {...a} value={d.packUnit} onChange={(e) => setD({ ...d, packUnit: e.target.value })}>{UNIT_IDS.filter((u) => UNITS[u]!.dim !== 'package').map((u) => <option key={u} value={u}>{t(`unit.${u}`)}</option>)}</Select>}</Field>
          </>
        )}
        <Field label={t('grocery.category')}>{(a) => <Select {...a} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>{[...packFor(list.country).categories, ...(!packFor(list.country).categories.some((c) => c.id === d.category) ? [{ id: d.category, name: categoryName(list.country, d.category) }] : [])].map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
        <Field label={t('grocery.brand')}>{(a) => <Input {...a} value={d.brand} onChange={(e) => setD({ ...d, brand: e.target.value })} />}</Field>
        <MoneyField label={t('grocery.estPrice')} currency={list.currency} value={d.est} onChange={(v) => setD({ ...d, est: v })} />
        <MoneyField label={t('grocery.actualPrice')} currency={list.currency} value={d.actual} onChange={(v) => setD({ ...d, actual: v })} />
        {last && (
          <div className="col-span-2 text-sm rounded-xl surface-2 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span>{t('grocery.lastPaid', { price: money(last.minor, last.currency), date: date(last.date), qty: `${formatQuantity(last.qty, prefs.numberLocale)} ${t(`unit.${last.unit}`)}` })}{last.store ? ` · ${last.store}` : ''}</span>
            <span className="flex gap-1">
              <Button size="sm" onClick={() => setD({ ...d, est: fmt(last.minor) })}>{t('grocery.useAsEstimate')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setHistory(true)}><LineChart size={14} /> {t('grocery.priceHistory')}</Button>
            </span>
          </div>
        )}
        {(() => {
          if (!last || !actualParsed?.ok || qty === null) return null;
          const ch = comparePrice(actualParsed.minor, qty, d.unit, last);
          if (!ch?.up) return null;
          return (
            <p role="alert" className="col-span-2 text-sm rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 flex items-center gap-2">
              <TrendingUp size={16} className="text-red-600 shrink-0" />
              {t(ch.comparedPerUnit ? 'grocery.priceUpUnit' : 'grocery.priceUp', { pct: Math.max(1, Math.round(ch.change * 100)), price: money(ch.previousComparable, list.currency), date: date(last.date) })}
            </p>
          );
        })()}
        <Field label={t('common.note')} className="col-span-2">{(a) => <Textarea {...a} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />}</Field>
        {!last && <p className="col-span-2 text-xs muted flex items-center gap-1"><Store size={12} /> {list.store ? t('grocery.priceMemoryStore', { store: list.store }) : t('grocery.priceMemoryHint')}</p>}
      </div>
      {history && <PriceHistory item={item} list={list} onClose={() => setHistory(false)} />}
    </Modal>
  );
}

function PriceHistory({ item, list, onClose }: { item: GroceryItem; list: GroceryList; onClose: () => void }) {
  const rows = useLiveQuery(() => priceHistory(item, list.currency), [item.id, list.currency]);
  const { money, date, prefs } = useApp();
  return (
    <Modal open onClose={onClose} title={t('grocery.priceHistoryFor', { name: item.name })}>
      {!rows?.length ? <p className="text-sm muted">{t('grocery.noPriceHistory')}</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-start muted text-xs"><th className="text-start font-medium py-1">{t('common.date')}</th><th className="text-start font-medium">{t('grocery.store')}</th><th className="text-end font-medium">{t('grocery.qty')}</th><th className="text-end font-medium">{t('grocery.price')}</th><th className="text-end font-medium"><span className="sr-only">{t('grocery.change')}</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const older = rows[i + 1];
              const ch = older ? comparePrice(r.minor, r.qty, r.unit, older) : null;
              return (
                <tr key={r.id} className="border-t hairline">
                  <td className="py-1.5">{date(r.date)}</td>
                  <td>{r.store ?? '—'}</td>
                  <td className="text-end tabular-nums">{formatQuantity(r.qty, prefs.numberLocale)} {t(`unit.${r.unit}`)}</td>
                  <td className="text-end tabular-nums font-medium">{money(r.minor, r.currency)}</td>
                  <td className={cx('text-end tabular-nums text-xs', ch?.up ? 'text-red-600' : 'text-emerald-600')}>{ch && Math.round(ch.change * 100) !== 0 ? `${ch.up ? '+' : ''}${Math.round(ch.change * 100)}%` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

export function GroceryListPage() {
  const { listId } = useParams();
  const list = useLiveQuery(() => db.groceryLists.get(listId ?? ''), [listId]);
  const items = useLiveQuery(() => db.groceryItems.where('listId').equals(listId ?? '').sortBy('order'), [listId]);
  const customRaw = useLiveQuery(() => db.groceryCustom.toArray(), []);
  const custom = useMemo(() => customRaw ?? [], [customRaw]);
  const mods = useModules();
  const financeActive = mods?.some((m) => m.id === 'finance' && m.status === 'active');
  const { money, today, prefs, decimalSep } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [editing, setEditing] = useState<GroceryItem | null>(null);
  const [tripForFinance, setTripForFinance] = useState<GroceryTrip | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [hideChecked, setHideChecked] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestions = useMemo(() => (list && q.trim() ? searchCatalogue(q.replace(/^[\d.,/½¼¾\s]+(?=\p{L})/u, ''), list.country, custom, 6) : []), [q, list, custom]);
  if (list === undefined || items === undefined) return null;
  if (!list) return <EmptyState title={t('notFound.title')} action={<Link to="/grocery" className="underline">{t('module.grocery.name')}</Link>} />;
  const tot = groceryTotals(items);
  const pack = packFor(list.country);

  const add = async (s?: Suggestion) => {
    const raw = q.trim();
    if (!raw && !s) return;
    // Quick entry: "2 kg onions", "1/2 l milk", "3 eggs"
    const m = raw.match(/^([\d.,/½¼¾⅓⅔\s]+?)\s*([a-z_]+)?\s+(.+)$/iu);
    let qty = s?.qty ?? 1;
    let unit = s?.unit ?? 'pc';
    let name = s ? (s.local && normalizeSearch(raw) === normalizeSearch(s.local) ? s.local : displayName(s, list.country)) : raw;
    if (m) {
      const pq = parseQuantity(m[1]!.trim(), decimalSep);
      if (pq) {
        qty = pq;
        if (m[2] && UNITS[m[2].toLowerCase()]) unit = m[2].toLowerCase();
        else if (!s) name = (m[2] ? m[2] + ' ' : '') + m[3];
        if (!s) {
          const auto = searchCatalogue(m[2] && UNITS[m[2].toLowerCase()] ? m[3]! : name, list.country, custom, 1)[0];
          if (auto && !m[2]) unit = auto.unit;
        }
      }
    }
    const match = s ?? searchCatalogue(name, list.country, custom, 1).find((x) => x.name.toLocaleLowerCase() === name.toLocaleLowerCase() || x.local === name);
    const prev = match ? await lastPrice({ catalogueId: match.catalogueId, name }, list.currency) : undefined;
    await addItem(list.id, { name: cleanText(name, 120), catalogueId: match?.catalogueId, qty, unit: s || !m ? (match?.unit ?? unit) : unit, category: match?.category ?? 'other', estMinor: prev?.minor });
    setQ('');
    setHi(0);
    inputRef.current?.focus();
  };

  const toggle = async (i: GroceryItem) => {
    await db.groceryItems.update(i.id, { checked: !i.checked });
    if (!i.checked) toast(t('grocery.checked', { name: i.name }), { undo: () => db.groceryItems.update(i.id, { checked: false }).then(() => {}) });
  };

  const groups = new Map<string, GroceryItem[]>();
  for (const i of items.filter((x) => !hideChecked || !x.checked)) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  const order = [...pack.categories.map((c) => c.id), ...groups.keys()];
  const groupKeys = [...new Set(order)].filter((k) => groups.has(k));

  const share = async () => {
    const text = listAsText(list, items, prefs.numberLocale);
    if (navigator.share) {
      try {
        await navigator.share({ title: list.name, text });
        return;
      } catch {
        /* cancelled */
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast(t('grocery.copied'));
    } catch {
      download(`${safeFilename(list.name)}.txt`, text);
    }
  };

  return (
    <div className="fade-in">
      <Link to="/grocery" className="inline-flex items-center gap-1 text-sm muted mb-2 hover:text-[var(--text)]"><ChevronLeft size={16} /> {t('module.grocery.name')}</Link>
      <PageHeader
        title={list.name}
        accent="#f59e0b"
        subtitle={<span className="flex items-center gap-1"><Globe size={14} /> {regionName(list.country)}{pack.packId === 'GENERIC' && list.country !== 'GENERIC' ? ` · ${t('grocery.genericPackUsed')}` : ''} · {list.currency}{list.store ? ` · ${list.store}` : ''}</span>}
        actions={
          <>
            <IconButton label={t('common.rename')} onClick={() => setRenaming(true)}><Pencil size={18} /></IconButton>
            <IconButton label={t('grocery.share')} onClick={share}><Share2 size={18} /></IconButton>
            <IconButton label={t('grocery.exportCsv')} onClick={() => { download(`${safeFilename(list.name)}.csv`, listAsCSV(list, items), 'text/csv;charset=utf-8'); toast(t('export.sensitive')); }}><Download size={18} /></IconButton>
            <IconButton label={t('grocery.duplicate')} onClick={async () => nav(`/grocery/${await duplicateList(list.id, t('grocery.copyOf', { name: list.name }))}`)}><Copy size={18} /></IconButton>
          </>
        }
      />
      <div className="relative mb-4">
        <form onSubmit={(e) => { e.preventDefault(); void add(suggestions[hi]); }} role="search">
          <label htmlFor="quick-add" className="sr-only">{t('grocery.quickAdd')}</label>
          <div className="flex gap-2">
            <Input
              id="quick-add"
              ref={inputRef}
              value={q}
              onChange={(e) => { setQ(e.target.value); setHi(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, suggestions.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                if (e.key === 'Escape') setQ('');
              }}
              placeholder={t('grocery.quickAddPlaceholder')}
              autoComplete="off"
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="suggestions"
              aria-activedescendant={suggestions[hi] ? `sug-${hi}` : undefined}
              className="h-12 text-base"
            />
            <Button type="submit" variant="primary" className="h-12" aria-label={t('common.add')}><Plus size={20} /></Button>
          </div>
        </form>
        {suggestions.length > 0 && (
          <ul id="suggestions" role="listbox" className="absolute z-20 inset-x-0 mt-1 card shadow-xl overflow-hidden">
            {suggestions.map((s, i) => (
              <li key={s.key} id={`sug-${i}`} role="option" aria-selected={i === hi}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)} className={cx('w-full text-start px-4 py-2.5 flex items-center gap-3', i === hi && 'surface-2')}>
                  <span className="flex-1">
                    <span dir="auto">{displayName(s, list.country)}</span>
                    {s.local && displayName(s, list.country) !== s.local && <span className="muted ms-2" dir="auto" lang={pack.locale}>{s.local}</span>}
                    {s.local && displayName(s, list.country) === s.local && <span className="muted ms-2">{s.name}</span>}
                  </span>
                  <span className="text-xs muted">{categoryName(list.country, s.category)}</span>
                  {s.source === 'custom' && <Badge tone="amber">{t('grocery.mine')}</Badge>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card p-3 mb-4 flex items-center gap-3 sticky top-2 z-10 backdrop-blur-xl bg-[var(--surface)]/90">
        <ProgressRing value={tot.count ? (tot.checked / tot.count) * 100 : 0} size={44} stroke={4} color="var(--grocery)" track="var(--grocery-soft)">
          <span className="text-[11px] font-semibold num" style={{ color: 'var(--grocery-fg)' }}>{tot.checked}</span>
        </ProgressRing>
        <div className="flex-1 grid grid-cols-3 gap-x-3 gap-y-0.5 text-sm">
          <div><div className="muted text-xs">{t('grocery.progressLabel')}</div><div className="font-semibold tabular-nums">{tot.checked}/{tot.count}</div></div>
          <div><div className="muted text-xs">{t('grocery.estimated')}</div><div className="font-semibold tabular-nums">{money(tot.estMinor, list.currency)}</div>{tot.unpricedEst > 0 && <div className="text-[11px] text-amber-700 dark:text-amber-400">{t('grocery.excludesUnpriced', { n: tot.unpricedEst })}</div>}</div>
          <div><div className="muted text-xs">{t('grocery.actual')}</div><div className="font-semibold tabular-nums">{money(tot.actualMinor, list.currency)}</div>{tot.unpricedActual > 0 && <div className="text-[11px] text-amber-700 dark:text-amber-400">{t('grocery.excludesUnpriced', { n: tot.unpricedActual })}</div>}</div>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState icon={<ShoppingCart size={28} />} title={t('grocery.listEmpty')} body={t('grocery.listEmptyBody', { region: regionName(list.country) })} />
      ) : (
        <div className="space-y-4">
          {groupKeys.map((k) => (
            <section key={k} aria-labelledby={`cat-${k}`}>
              <h2 id={`cat-${k}`} className="text-xs font-semibold uppercase tracking-wider muted mb-1.5 px-1">{categoryName(list.country, k)}</h2>
              <ul className="card divide-y divide-[var(--border)]">
                {groups.get(k)!.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-3 py-2.5">
                    <button type="button" role="checkbox" aria-checked={i.checked} aria-label={i.name} onClick={() => toggle(i)} className={cx('h-7 w-7 shrink-0 rounded-full border-2 flex items-center justify-center transition', i.checked ? 'border-transparent text-white pop' : 'hairline')} style={i.checked ? { background: catDot(i.category) } : undefined}>
                      {i.checked && <Check size={14} strokeWidth={3} />}
                    </button>
                    <button type="button" className="flex-1 min-w-0 text-start py-0.5" onClick={() => setEditing(i)}>
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: catDot(i.category) }} />
                        <span className={cx('truncate', i.checked && 'line-through text-muted')} dir={isRTLText(i.name) ? 'rtl' : 'auto'}>{i.name}</span>
                        <span className="text-xs rounded-md px-1.5 py-0.5 surface-2 text-muted tabular-nums shrink-0">{formatQuantity(i.qty, prefs.numberLocale)} {t(`unit.${i.unit}`)}</span>
                      </span>
                      {(i.brand || i.notes) && <span className="text-xs muted block mt-0.5 ms-4">{[i.brand, i.notes].filter(Boolean).join(' · ')}</span>}
                    </button>
                    {(i.actualMinor !== undefined || i.estMinor !== undefined) && (
                      <span className="text-xs tabular-nums text-end shrink-0 muted">
                        {i.actualMinor !== undefined ? money(i.actualMinor, list.currency) : <span>~{money(i.estMinor!, list.currency)}</span>}
                      </span>
                    )}
                    <IconButton label={t('common.delete')} onClick={async () => { await db.groceryItems.delete(i.id); toast(t('common.deleted'), { undo: () => db.groceryItems.put(i).then(() => {}) }); }}><Trash2 size={16} /></IconButton>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-5">
        <Button
          variant="primary"
          disabled={!tot.checked}
          onClick={async () => {
            const id = await completeTrip(list.id, today);
            if (!id) return;
            const trip = (await db.groceryTrips.get(id))!;
            toast(t('grocery.tripSaved'));
            if (financeActive && trip.actualMinor > 0) setTripForFinance(trip);
          }}
        >
          <History size={16} /> {t('grocery.completeTrip', { n: tot.checked })}
        </Button>
        <Button onClick={() => setHideChecked((h) => !h)} aria-pressed={hideChecked}>{hideChecked ? t('grocery.showChecked') : t('grocery.hideChecked')}</Button>
        <Select aria-label={t('grocery.region')} className="w-auto" value={list.country} onChange={async (e) => { await changeListCountry(list.id, e.target.value); toast(t('grocery.regionChanged')); }}>
          {REGIONS.map((c) => <option key={c} value={c}>{regionName(c)}{PACKS[c] && c !== 'GENERIC' ? ' ★' : ''}</option>)}
        </Select>
        <Link to="/grocery" onClick={() => sessionStorage.setItem('groceryTab', 'catalogue')}><Button variant="ghost"><Tags size={16} /> {t('grocery.customize')}</Button></Link>
      </div>
      <p className="text-xs muted mt-3">{t('grocery.regionNote')} {buildCatalogue(list.country, custom).length} {t('grocery.suggestionsAvailable')}</p>
      {editing && <ItemEditor item={editing} list={list} onClose={() => setEditing(null)} />}
      {tripForFinance && <SaveToFinance trip={tripForFinance} onClose={() => setTripForFinance(null)} />}
      {renaming && <RenameList list={list} onClose={() => setRenaming(false)} />}
    </div>
  );
}

function RenameList({ list, onClose }: { list: GroceryList; onClose: () => void }) {
  const [name, setName] = useState(list.name);
  const [currency, setCurrency] = useState(list.currency);
  const [store, setStore] = useState(list.store ?? '');
  const hasPrices = useLiveQuery(() => db.groceryItems.where('listId').equals(list.id).filter((i) => i.estMinor !== undefined || i.actualMinor !== undefined).count(), [list.id]);
  return (
    <Modal open onClose={onClose} title={t('grocery.listSettings')} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={async () => { await db.groceryLists.update(list.id, { name: cleanText(name, 80).trim() || list.name, currency: hasPrices ? list.currency : currency, store: cleanText(store, 60).trim() || undefined }); onClose(); }}>{t('common.save')}</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={t('common.name')}>{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t('settings.currency')} hint={hasPrices ? t('grocery.currencyLocked') : undefined}>{(a) => <Select {...a} disabled={!!hasPrices} value={currency} onChange={(e) => setCurrency(e.target.value)}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
        <Field label={t('grocery.store')} hint={t('grocery.storeHint')} className="sm:col-span-2">{(a) => <Input {...a} value={store} placeholder={t('grocery.storePlaceholder')} onChange={(e) => setStore(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}
