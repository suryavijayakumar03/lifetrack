import { beforeEach, describe, expect, it } from 'vitest';
import { PACKS, LOCALIZED_PACKS, buildCatalogue, searchCatalogue, packFor, validatePack, displayName } from '../../src/modules/grocery/catalogue';
import { addItem, changeListCountry, completeTrip, createList, groceryTotals, listAsCSV, saveTripExpense, previewTripExpense, lastPrice, duplicateList } from '../../src/modules/grocery/repo';
import { db, LifeTrackDB, setDB } from '../../src/db/db';
import { isKnownUnit } from '../../src/core/units';
import type { GroceryItem } from '../../src/db/types';

beforeEach(async () => {
  setDB(new LifeTrackDB('test-' + Math.random()));
  await db.open();
});

describe('country packs', () => {
  it('ships IN, US, GB, JP, AE plus a generic fallback', () => {
    expect(Object.keys(PACKS).sort()).toEqual(['AE', 'GB', 'GENERIC', 'IN', 'JP', 'US']);
    expect(LOCALIZED_PACKS).toHaveLength(5);
  });
  it.each(Object.keys(PACKS))('pack %s is valid, versioned and uses known units', (id) => {
    const p = PACKS[id]!;
    expect(validatePack(p)).toBe(true);
    expect(p.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(p.items.length).toBeGreaterThan(30);
    for (const it of p.items) expect(isKnownUnit(it.unit)).toBe(true);
    // every pack covers the core staples with stable IDs
    for (const core of ['dairy.milk', 'dairy.eggs', 'veg.onion']) expect(buildCatalogue(id, []).some((s) => s.catalogueId === core)).toBe(true);
  });
  it('falls back to generic for countries without a pack', () => {
    expect(packFor('FR').packId).toBe('GENERIC');
    expect(searchCatalogue('milk', 'FR', [])[0]?.catalogueId).toBe('dairy.milk');
  });
  it('localises spelling per region', () => {
    expect(searchCatalogue('eggplant', 'GB', [])[0]?.name).toBe('Aubergine');
    expect(searchCatalogue('aubergine', 'US', [])[0]?.name).toBe('Eggplant');
    expect(searchCatalogue('cilantro', 'IN', [])[0]?.name).toBe('Coriander leaves');
  });
  it('searches native scripts and aliases', () => {
    expect(searchCatalogue('दूध', 'IN', [])[0]?.catalogueId).toBe('dairy.milk');
    expect(searchCatalogue('aloo', 'IN', [])[0]?.catalogueId).toBe('veg.potato');
    expect(searchCatalogue('牛乳', 'JP', [])[0]?.catalogueId).toBe('dairy.milk');
    expect(searchCatalogue('ぎゅうにゅう', 'JP', [])[0]?.catalogueId).toBe('dairy.milk');
    expect(searchCatalogue('ギュウニュウ', 'JP', [])[0]?.catalogueId).toBe('dairy.milk'); // katakana matches hiragana alias
    expect(searchCatalogue('حليب', 'AE', [])[0]?.catalogueId).toBe('dairy.milk');
    expect(searchCatalogue('khubz', 'AE', [])[0]?.catalogueId).toBe('bakery.bread');
    expect(displayName(searchCatalogue('milk', 'JP', [])[0]!, 'JP')).toBe('牛乳');
  });
  it('lets users add, alias and hide suggestions', () => {
    const custom = [
      { id: 'c1', country: '*', name: 'Oat milk', aliases: ['oatly'], category: 'dairy', unit: 'l' },
      { id: 'c2', country: 'US', name: 'Eggs', aliases: [], category: 'dairy', unit: 'dozen', catalogueId: 'dairy.eggs', hidden: true },
    ];
    expect(searchCatalogue('oatly', 'IN', custom)[0]?.name).toBe('Oat milk');
    expect(searchCatalogue('eggs', 'US', custom).some((s) => s.catalogueId === 'dairy.eggs')).toBe(false);
  });
});

describe('grocery lists', () => {
  const item = (o: Partial<GroceryItem> = {}) => ({ name: 'Milk', catalogueId: 'dairy.milk', qty: 1, unit: 'l', category: 'dairy', ...o });
  it('totals estimated and actual separately and counts unpriced items', () => {
    const t = groceryTotals([
      { ...item(), id: '1', listId: 'l', order: 1, createdAt: '', checked: true, estMinor: 300, actualMinor: 350 },
      { ...item(), id: '2', listId: 'l', order: 2, createdAt: '', checked: true, estMinor: 200 },
      { ...item(), id: '3', listId: 'l', order: 3, createdAt: '', checked: false },
    ]);
    expect(t).toMatchObject({ estMinor: 500, actualMinor: 350, unpricedEst: 1, unpricedActual: 1, checked: 2 });
  });
  it('keeps saved items when the region changes', async () => {
    const id = await createList({ name: 'Weekly', kind: 'week', country: 'IN', currency: 'INR' });
    await addItem(id, item({ name: 'दूध' }));
    await changeListCountry(id, 'JP');
    const items = await db.groceryItems.where('listId').equals(id).toArray();
    expect(items[0]).toMatchObject({ name: 'दूध', catalogueId: 'dairy.milk', qty: 1 });
  });
  it('saves a trip to Finance at most once and works without Finance', async () => {
    const id = await createList({ name: 'Costco', kind: 'store', country: 'US', currency: 'USD' });
    const iid = await addItem(id, item({ estMinor: 499 }));
    await db.groceryItems.update(iid, { checked: true, actualMinor: 529 });
    const trip = await completeTrip(id, '2026-12-06');
    expect(trip).toBeTruthy();
    expect((await db.groceryItems.get(iid))?.checked).toBe(false); // list reset for reuse
    expect((await lastPrice(item(), 'USD'))?.minor).toBe(529);
    // Finance inactive: no account → preview errors, grocery data intact
    expect(await previewTripExpense(trip!, 'missing')).toEqual({ error: 'account' });
    await db.accounts.add({ id: 'a', name: 'Card', type: 'card', currency: 'USD', openingMinor: 0, order: 0, createdAt: '' });
    const r1 = await saveTripExpense(trip!, 'a');
    const r2 = await saveTripExpense(trip!, 'a');
    await Promise.all([saveTripExpense(trip!, 'a'), saveTripExpense(trip!, 'a')]);
    expect(r1).toMatchObject({ created: true });
    expect(r2).toMatchObject({ created: false });
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.toArray())[0]).toMatchObject({ amountMinor: 529, currency: 'USD', type: 'expense' });
  });
  it('rejects saving to an account in another currency', async () => {
    const id = await createList({ name: 'x', kind: 'week', country: 'AE', currency: 'AED' });
    const iid = await addItem(id, item());
    await db.groceryItems.update(iid, { checked: true, actualMinor: 1000 });
    const trip = await completeTrip(id, '2026-12-06');
    await db.accounts.add({ id: 'u', name: 'USD', type: 'bank', currency: 'USD', openingMinor: 0, order: 0, createdAt: '' });
    expect(await saveTripExpense(trip!, 'u')).toEqual({ error: 'currency_mismatch' });
  });
  it('duplicates lists and exports CSV safely', async () => {
    const id = await createList({ name: 'Party', kind: 'occasion', country: 'GB', currency: 'GBP' });
    await addItem(id, item({ name: '=SUM(1)', estMinor: 150 }));
    const copy = await duplicateList(id, 'Party 2');
    expect(await db.groceryItems.where('listId').equals(copy).count()).toBe(1);
    const csv = listAsCSV((await db.groceryLists.get(id))!, await db.groceryItems.toArray());
    expect(csv).toContain("'=SUM(1)");
    expect(csv).toContain('1.50');
  });
});
