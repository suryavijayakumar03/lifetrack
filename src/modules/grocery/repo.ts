import { db } from '../../db/db';
import { newId, nowISO } from '../../core/ids';
import { addMinor, toDecimalString, formatMoney } from '../../core/money';
import { formatQuantity } from '../../core/units';
import { normalizeSearch, cleanText } from '../../core/text';
import { toCSV } from '../../core/csv';
import type { ISODate } from '../../core/dates';
import type { GroceryItem, GroceryList, GroceryTrip, Transaction } from '../../db/types';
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
    const prices = bought.filter((i) => i.actualMinor !== undefined).map((i) => ({ id: newId(), key: priceKey(i), currency: list.currency, minor: i.actualMinor!, qty: i.qty, unit: i.unit, date }));
    if (prices.length) await db.prices.bulkAdd(prices);
    await db.groceryItems.bulkPut(bought.map((i) => ({ ...i, checked: false, actualMinor: undefined })));
    return tripId;
  });
}

export async function lastPrice(item: Pick<GroceryItem, 'catalogueId' | 'name'>, currency: string) {
  const rows = await db.prices.where('key').equals(priceKey(item)).toArray();
  return rows.filter((r) => r.currency === currency).sort((a, b) => b.date.localeCompare(a.date))[0];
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
