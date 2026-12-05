import { db } from '../../db/db';
import { newId, nowISO } from '../../core/ids';
import { addMinor, toDecimalString, formatMoney } from '../../core/money';
import { formatQuantity } from '../../core/units';
import { normalizeSearch, cleanText } from '../../core/text';
import { toCSV } from '../../core/csv';
import type { ISODate } from '../../core/dates';
import type { GroceryItem, GroceryList, GroceryTrip, PriceRecord, Transaction } from '../../db/types';
import { convert } from '../../core/units';
import { addMonths, monthKey } from '../../core/dates';
import { groceryTxId } from '../finance/domain';

export interface GroceryTotals {
  estMinor: number;
  actualMinor: number;
  unpricedEst: number; // items with no estimated price
  unpricedActual: number; // checked items with no actual price
  count: number;
  checked: number;
}

/** Estimated total covers all items; actual total covers checked items. Unpriced items are counted, never guessed. */
export function groceryTotals(items: GroceryItem[]): GroceryTotals {
  const t: GroceryTotals = { estMinor: 0, actualMinor: 0, unpricedEst: 0, unpricedActual: 0, count: items.length, checked: 0 };
  for (const i of items) {
    if (i.estMinor !== undefined) t.estMinor = addMinor(t.estMinor, i.estMinor);
    else t.unpricedEst++;
    if (i.checked) {
      t.checked++;
      if (i.actualMinor !== undefined) t.actualMinor = addMinor(t.actualMinor, i.actualMinor);
      else t.unpricedActual++;
    }
  }
  return t;
}

export function priceKey(item: Pick<GroceryItem, 'catalogueId' | 'name'>): string {
  return item.catalogueId ?? 'name:' + normalizeSearch(item.name);
}

export async function createList(input: Pick<GroceryList, 'name' | 'kind' | 'country' | 'currency'>): Promise<string> {
  const id = newId();
  const order = (await db.groceryLists.count()) + 1;
  await db.groceryLists.add({ ...input, name: cleanText(input.name, 80).trim() || 'Groceries', id, order, createdAt: nowISO() });
  return id;
}

export async function addItem(listId: string, item: Omit<GroceryItem, 'id' | 'listId' | 'order' | 'createdAt' | 'checked'>): Promise<string> {
  const id = newId();
  const order = (await db.groceryItems.where('listId').equals(listId).count()) + 1;
  await db.groceryItems.add({ ...item, name: cleanText(item.name, 120).trim(), brand: item.brand ? cleanText(item.brand, 60) : undefined, notes: item.notes ? cleanText(item.notes, 300) : undefined, id, listId, order, checked: false, createdAt: nowISO() });
  return id;
}

export async function duplicateList(listId: string, name: string): Promise<string> {
  return db.transaction('rw', db.groceryLists, db.groceryItems, async () => {
    const src = await db.groceryLists.get(listId);
    if (!src) throw new Error('not found');
    const id = newId();
    await db.groceryLists.add({ ...src, id, name, order: (await db.groceryLists.count()) + 1, createdAt: nowISO(), archivedAt: undefined });
    const items = await db.groceryItems.where('listId').equals(listId).toArray();
    await db.groceryItems.bulkAdd(items.map((i) => ({ ...i, id: newId(), listId: id, checked: false, actualMinor: undefined, createdAt: nowISO() })));
    return id;
  });
}

/** Changing a list's region keeps every saved item exactly as it is. */
export async function changeListCountry(listId: string, country: string): Promise<void> {
  await db.groceryLists.update(listId, { country });
}

/**
 * Complete a shopping trip: snapshot checked items into history, record prices,
 * and reset the list for reuse (checked items unchecked, actual prices cleared).
 */
export async function completeTrip(listId: string, date: ISODate): Promise<string | null> {
  return db.transaction('rw', [db.groceryLists, db.groceryItems, db.groceryTrips, db.prices], async () => {
    const list = await db.groceryLists.get(listId);
    if (!list) return null;
    const items = await db.groceryItems.where('listId').equals(listId).toArray();
    const bought = items.filter((i) => i.checked);
    if (!bought.length) return null;
    const totals = groceryTotals(bought);
    const tripId = newId();
    const trip: GroceryTrip = {
      id: tripId, listId, listName: list.name, date, currency: list.currency, country: list.country,
      items: bought.map(({ listId: _l, order: _o, checked: _c, ...rest }) => rest),
      estMinor: totals.estMinor, actualMinor: totals.actualMinor, unpricedCount: totals.unpricedActual, completedAt: nowISO(),
    };
    await db.groceryTrips.add(trip);
    // Same deterministic ID as recordPrice(): a price entered earlier today is updated, never duplicated.
    const prices = bought.filter((i) => i.actualMinor !== undefined).map((i) => priceRecordFor(i, list, date)!);
    if (prices.length) await db.prices.bulkPut(prices);
    await db.groceryItems.bulkPut(bought.map((i) => ({ ...i, checked: false, actualMinor: undefined })));
    return tripId;
  });
}

export async function lastPrice(item: Pick<GroceryItem, 'catalogueId' | 'name'>, currency: string) {
  const rows = await db.prices.where('key').equals(priceKey(item)).toArray();
  return rows.filter((r) => r.currency === currency).sort((a, b) => b.date.localeCompare(a.date))[0];
}

// ---------- Price memory ----------

/** One price record per item per day: re-entering a price the same day updates it. */
export function priceRecordId(itemId: string, date: ISODate): string {
  return `item:${itemId}:${date}`;
}

export function priceRecordFor(item: GroceryItem, list: Pick<GroceryList, 'currency' | 'store' | 'name' | 'kind'>, date: ISODate): PriceRecord | null {
  if (item.actualMinor === undefined) return null;
  const store = list.store?.trim() || (list.kind === 'store' || list.kind === 'market' ? list.name : undefined);
  return { id: priceRecordId(item.id, date), key: priceKey(item), currency: list.currency, minor: item.actualMinor, qty: item.qty, unit: item.unit, date, store };
}

/** Save the actual price the user just entered, with date and store. */
export async function recordPrice(item: GroceryItem, list: GroceryList, date: ISODate): Promise<PriceRecord | null> {
  const rec = priceRecordFor(item, list, date);
  if (rec) await db.prices.put(rec);
  return rec;
}

/** All recorded prices for an item in one currency, newest first. */
export async function priceHistory(item: Pick<GroceryItem, 'catalogueId' | 'name'>, currency: string): Promise<PriceRecord[]> {
  const rows = await db.prices.where('key').equals(priceKey(item)).toArray();
  return rows.filter((r) => r.currency === currency).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

/** The latest price recorded before the one being entered now (excludes this item's own record for `date`). */
export async function previousPrice(item: GroceryItem, currency: string, date: ISODate): Promise<PriceRecord | undefined> {
  const own = priceRecordId(item.id, date);
  return (await priceHistory(item, currency)).find((r) => r.id !== own && r.date <= date);
}

export interface PriceChange {
  /** Previous price scaled to the new quantity/unit, so pack sizes compare fairly. */
  previousComparable: number;
  newMinor: number;
  /** +0.12 = 12% more */
  change: number;
  up: boolean;
  comparedPerUnit: boolean;
}

/**
 * Compare a new price with the previous record. When quantity or unit differ, compare the
 * price per unit (converting within the same dimension). Returns null when the two cannot
 * be compared honestly (e.g. kg vs pieces).
 */
export function comparePrice(newMinor: number, qty: number, unit: string, prev: Pick<PriceRecord, 'minor' | 'qty' | 'unit'>): PriceChange | null {
  if (prev.minor <= 0 || qty <= 0 || prev.qty <= 0) return null;
  let prevComparable: number;
  let perUnit = false;
  if (prev.unit === unit && prev.qty === qty) prevComparable = prev.minor;
  else {
    const prevQtyInNewUnit = prev.unit === unit ? prev.qty : convert(prev.qty, prev.unit, unit);
    if (prevQtyInNewUnit === null || prevQtyInNewUnit <= 0) return null;
    prevComparable = Math.round((prev.minor / prevQtyInNewUnit) * qty);
    perUnit = true;
  }
  const change = (newMinor - prevComparable) / prevComparable;
  return { previousComparable: prevComparable, newMinor, change, up: newMinor > prevComparable, comparedPerUnit: perUnit };
}

export interface MonthTotals {
  currency: string;
  thisMonth: number;
  lastMonth: number;
  /** null when last month had no spend */
  change: number | null;
  trips: number;
}

/** Month-over-month grocery spend from completed trips (actual prices), grouped by currency. */
export function monthOverMonth(trips: Pick<GroceryTrip, 'date' | 'currency' | 'actualMinor'>[], today: ISODate): MonthTotals[] {
  const cur = monthKey(today);
  const prev = monthKey(addMonths(cur + '-01', -1));
  const map = new Map<string, MonthTotals>();
  for (const tr of trips) {
    const mk = monthKey(tr.date);
    if (mk !== cur && mk !== prev) continue;
    const row = map.get(tr.currency) ?? { currency: tr.currency, thisMonth: 0, lastMonth: 0, change: null, trips: 0 };
    if (mk === cur) {
      row.thisMonth = addMinor(row.thisMonth, tr.actualMinor);
      row.trips++;
    } else row.lastMonth = addMinor(row.lastMonth, tr.actualMinor);
    map.set(tr.currency, row);
  }
  for (const r of map.values()) r.change = r.lastMonth > 0 ? (r.thisMonth - r.lastMonth) / r.lastMonth : null;
  return [...map.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export interface FinancePreview {
  txId: string;
  exists: boolean;
  tx: Omit<Transaction, 'createdAt' | 'updatedAt'>;
}

/** Build the expense that would be created — shown to the user before confirming. */
export async function previewTripExpense(tripId: string, accountId: string, categoryId?: string): Promise<FinancePreview | { error: string }> {
  const trip = await db.groceryTrips.get(tripId);
  if (!trip) return { error: 'trip_not_found' };
  if (trip.actualMinor <= 0) return { error: 'no_actual_total' };
  const acc = await db.accounts.get(accountId);
  if (!acc) return { error: 'account' };
  if (acc.currency !== trip.currency) return { error: 'currency_mismatch' };
  const txId = groceryTxId(tripId);
  const exists = !!(await db.transactions.get(txId));
  return {
    txId, exists,
    tx: { id: txId, type: 'expense', accountId, amountMinor: trip.actualMinor, currency: trip.currency, date: trip.date, categoryId, payee: trip.listName, note: `Grocery trip (${trip.items.length} items)`, tags: ['grocery'], source: { module: 'grocery', ref: tripId } },
  };
}

/** Save at most one linked expense per trip, no matter how often this is retried. */
export async function saveTripExpense(tripId: string, accountId: string, categoryId?: string): Promise<{ created: boolean; txId: string } | { error: string }> {
  const p = await previewTripExpense(tripId, accountId, categoryId);
  if ('error' in p) return p;
  return db.transaction('rw', db.transactions, db.groceryTrips, async () => {
    if (await db.transactions.get(p.txId)) {
      await db.groceryTrips.update(tripId, { financeTxId: p.txId });
      return { created: false, txId: p.txId };
    }
    const now = nowISO();
    await db.transactions.add({ ...p.tx, createdAt: now, updatedAt: now });
    await db.groceryTrips.update(tripId, { financeTxId: p.txId });
    return { created: true, txId: p.txId };
  });
}

export function listAsText(list: GroceryList, items: GroceryItem[], locale: string): string {
  const lines = [list.name, ''];
  for (const i of items) {
    const price = i.estMinor !== undefined ? ` — ${formatMoney(i.estMinor, list.currency, locale)}` : '';
    lines.push(`${i.checked ? '☑' : '☐'} ${i.name} · ${formatQuantity(i.qty, locale)} ${i.unit}${i.brand ? ` (${i.brand})` : ''}${price}`);
  }
  return lines.join('\n');
}

export function listAsCSV(list: GroceryList, items: GroceryItem[]): string {
  return toCSV(
    ['Item', 'Quantity', 'Unit', 'Category', 'Brand', 'Notes', 'Estimated price', 'Actual price', 'Currency', 'Checked'],
    items.map((i) => [i.name, i.qty, i.unit, i.category, i.brand ?? '', i.notes ?? '', i.estMinor !== undefined ? toDecimalString(i.estMinor, list.currency) : '', i.actualMinor !== undefined ? toDecimalString(i.actualMinor, list.currency) : '', list.currency, i.checked ? 'yes' : 'no']),
  );
}
