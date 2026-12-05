import { useLiveQuery } from 'dexie-react-hooks';
import { db, MODULE_TABLES } from '../db/db';
import { MODULE_IDS, type ModuleId, type ModuleState, type Prefs } from '../db/types';
import { deviceTimeZone } from '../core/dates';
import { isCurrencyCode } from '../core/money';
import { nowISO } from '../core/ids';

const REGION_CURRENCY: Record<string, string> = {
  IN: 'INR', US: 'USD', GB: 'GBP', JP: 'JPY', AE: 'AED', CA: 'CAD', AU: 'AUD', SG: 'SGD', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR',
  IE: 'EUR', SA: 'SAR', KW: 'KWD', BH: 'BHD', OM: 'OMR', CH: 'CHF', NZ: 'NZD', ZA: 'ZAR', MX: 'MXN', BR: 'BRL', KR: 'KRW', CN: 'CNY',
};
export const PACK_COUNTRIES = ['IN', 'US', 'GB', 'JP', 'AE'];

export function defaultPrefs(): Prefs {
  const locale = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
  let region = 'US';
  try {
    region = new Intl.Locale(locale).maximize().region ?? 'US';
  } catch {
    /* keep US */
  }
  const currency = REGION_CURRENCY[region] ?? 'USD';
  let weekStart = 1;
  try {
    const wi = (new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } });
    const fd = wi.getWeekInfo?.().firstDay ?? wi.weekInfo?.firstDay;
    if (fd) weekStart = fd % 7;
  } catch {
    /* default Monday */
  }
  return {
    language: 'en',
    numberLocale: locale,
    country: region,
    timeZone: deviceTimeZone(),
    currency: isCurrencyCode(currency) ? currency : 'USD',
    dateFormat: 'locale',
    weekStart,
    theme: 'system',
    dashboard: { hiddenWidgets: [] },
    groceryCountry: PACK_COUNTRIES.includes(region) ? region : 'GENERIC',
  };
}

export async function getPrefs(): Promise<Prefs> {
  const row = await db.kv.get('prefs');
  return { ...defaultPrefs(), ...((row?.value as Partial<Prefs>) ?? {}) };
}

export async function savePrefs(patch: Partial<Prefs>): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const cur = await getPrefs();
    await db.kv.put({ key: 'prefs', value: { ...cur, ...patch } });
  });
}

export function usePrefs(): Prefs | undefined {
  return useLiveQuery(getPrefs, []);
}

export async function getModules(): Promise<ModuleState[]> {
  const rows = await db.modules.toArray();
  const byId = new Map(rows.map((r) => [r.id, r]));
  return MODULE_IDS.map((id, i) => byId.get(id) ?? { id, status: 'inactive' as const, order: 100 + i }).sort((a, b) => a.order - b.order);
}

export function useModules(): ModuleState[] | undefined {
  return useLiveQuery(getModules, []);
}

export async function setModuleStatus(id: ModuleId, status: ModuleState['status']): Promise<void> {
  await db.transaction('rw', db.modules, async () => {
    const all = await getModules();
    const cur = all.find((m) => m.id === id)!;
    const maxOrder = Math.max(0, ...all.filter((m) => m.status !== 'inactive').map((m) => m.order));
    await db.modules.put({
      ...cur,
      status,
      order: cur.status === 'inactive' && status === 'active' ? maxOrder + 1 : cur.order,
      activatedAt: cur.activatedAt ?? (status === 'active' ? nowISO() : undefined),
    });
  });
}

export async function moveModule(id: ModuleId, dir: -1 | 1): Promise<void> {
  await db.transaction('rw', db.modules, async () => {
    const list = (await getModules()).filter((m) => m.status !== 'inactive');
    const i = list.findIndex((m) => m.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    await db.modules.bulkPut(list.map((m, k) => ({ ...m, order: k + 1 })));
  });
}

export async function moduleRecordCounts(id: ModuleId): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const tname of MODULE_TABLES[id]) out[tname] = await (db[tname] as unknown as { count(): Promise<number> }).count();
  return out;
}

/** Permanently delete a module's records. Does not change activation or access. */
export async function deleteModuleData(id: ModuleId): Promise<void> {
  const tables = MODULE_TABLES[id].map((n) => db.table(n));
  await db.transaction('rw', tables, async () => {
    for (const tb of tables) await tb.clear();
  });
  if (id === 'finance') await db.customFields.where('entity').equals('transaction').delete();
}
