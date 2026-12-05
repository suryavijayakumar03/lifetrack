/**
 * Country catalogues are versioned JSON files in ./packs. Adding a country means
 * adding a JSON file — no code changes. Item IDs are stable across packs
 * (e.g. "dairy.milk"), so lists keep their references when a list's region changes.
 */
import { normalizeSearch } from '../../core/text';
import { isKnownUnit } from '../../core/units';
import type { GroceryCustomItem } from '../../db/types';

export interface PackItem {
  id: string;
  name: string;
  local?: string;
  aliases: string[];
  category: string;
  unit: string;
  qty: number;
}
export interface Pack {
  packId: string;
  version: string;
  country: string;
  name: string;
  locale: string;
  units: 'metric' | 'us';
  currency?: string;
  localizedNames: boolean;
  preferLocal?: boolean;
  nativeScript?: string;
  categories: { id: string; name: string }[];
  items: PackItem[];
}

export function validatePack(p: unknown): p is Pack {
  const x = p as Pack;
  if (!x || typeof x !== 'object' || typeof x.packId !== 'string' || !/^\d+\.\d+\.\d+$/.test(x.version ?? '')) return false;
  if (!Array.isArray(x.categories) || !Array.isArray(x.items)) return false;
  const cats = new Set(x.categories.map((c) => c.id));
  const ids = new Set<string>();
  for (const it of x.items) {
    if (typeof it.id !== 'string' || ids.has(it.id) || typeof it.name !== 'string' || !cats.has(it.category) || !isKnownUnit(it.unit) || !(it.qty > 0) || !Array.isArray(it.aliases)) return false;
    ids.add(it.id);
  }
  return true;
}

const modules = import.meta.glob('./packs/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
export const PACKS: Record<string, Pack> = {};
for (const raw of Object.values(modules)) if (validatePack(raw)) PACKS[raw.packId] = raw;

export const LOCALIZED_PACKS = Object.values(PACKS).filter((p) => p.packId !== 'GENERIC');

/** Region code -> pack. Unknown regions fall back to the generic pack. */
export function packFor(country: string): Pack {
  return PACKS[country] ?? PACKS.GENERIC!;
}

export interface Suggestion {
  key: string;
  catalogueId?: string;
  customId?: string;
  name: string;
  local?: string;
  category: string;
  unit: string;
  qty: number;
  source: 'pack' | 'generic' | 'custom';
}

/** Merge: country pack, then generic items not covered, then user custom items. */
export function buildCatalogue(country: string, custom: GroceryCustomItem[]): Suggestion[] {
  const pack = packFor(country);
  const out = new Map<string, Suggestion>();
  for (const it of pack.items) out.set(it.id, { key: it.id, catalogueId: it.id, name: it.name, local: it.local, category: it.category, unit: it.unit, qty: it.qty, source: pack.packId === 'GENERIC' ? 'generic' : 'pack' });
  if (pack.packId !== 'GENERIC') {
    const cats = new Set(pack.categories.map((c) => c.id));
    for (const it of PACKS.GENERIC!.items)
      if (!out.has(it.id)) out.set(it.id, { key: it.id, catalogueId: it.id, name: it.name, category: cats.has(it.category) ? it.category : 'other', unit: it.unit, qty: it.qty, source: 'generic' });
  }
  for (const c of custom) {
    if (c.country !== '*' && c.country !== country) continue;
    const k = c.catalogueId ?? `custom:${c.id}`;
    if (c.hidden) {
      out.delete(k);
      continue;
    }
    const base = c.catalogueId ? out.get(c.catalogueId) : undefined;
    out.set(k, { ...(base ?? { source: 'custom', qty: 1 }), key: k, catalogueId: c.catalogueId, customId: c.id, name: c.name, category: c.category, unit: c.unit, source: 'custom' } as Suggestion);
  }
  return [...out.values()];
}

function searchTerms(s: Suggestion, country: string, custom: GroceryCustomItem[]): string[] {
  const pack = packFor(country);
  const packItem = s.catalogueId ? pack.items.find((i) => i.id === s.catalogueId) ?? PACKS.GENERIC!.items.find((i) => i.id === s.catalogueId) : undefined;
  const cust = custom.filter((c) => (c.catalogueId && c.catalogueId === s.catalogueId) || c.id === s.customId);
  return [s.name, s.local ?? '', ...(packItem?.aliases ?? []), packItem?.name ?? '', ...cust.flatMap((c) => c.aliases)].filter(Boolean);
}

/** Search names, native-script names and aliases. Prefix matches rank first. */
export function searchCatalogue(query: string, country: string, custom: GroceryCustomItem[], limit = 8): Suggestion[] {
  const q = normalizeSearch(query);
  if (!q) return [];
  const scored: { s: Suggestion; score: number }[] = [];
  for (const s of buildCatalogue(country, custom)) {
    let best = -1;
    for (const term of searchTerms(s, country, custom)) {
      const n = normalizeSearch(term);
      if (n === q) best = Math.max(best, 3);
      else if (n.startsWith(q)) best = Math.max(best, 2);
      else if (n.includes(q)) best = Math.max(best, 1);
    }
    if (best >= 0) scored.push({ s, score: best + (s.source === 'custom' ? 0.5 : s.source === 'pack' ? 0.2 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score || a.s.name.localeCompare(b.s.name)).slice(0, limit).map((x) => x.s);
}

export function categoryName(country: string, id: string): string {
  return packFor(country).categories.find((c) => c.id === id)?.name ?? PACKS.GENERIC!.categories.find((c) => c.id === id)?.name ?? id;
}

export function displayName(s: Pick<Suggestion, 'name' | 'local'>, country: string, preferLocal?: boolean): string {
  const usesLocal = preferLocal ?? packFor(country).preferLocal ?? false;
  return usesLocal && s.local ? s.local : s.name;
}
