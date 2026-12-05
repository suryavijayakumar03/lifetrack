import en from './en.json';

export type Dict = Record<string, string>;
const dictionaries: Record<string, Dict> = { en: en as Dict };

/** Languages that ship in this release. Add a JSON file and register it here to add one. */
export const SHIPPED_LANGUAGES = [{ code: 'en', name: 'English', dir: 'ltr' as const }];

let current: Dict = dictionaries.en!;
let currentCode = 'en';

export function setLanguage(code: string): void {
  current = dictionaries[code] ?? dictionaries.en!;
  currentCode = dictionaries[code] ? code : 'en';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentCode;
    document.documentElement.dir = SHIPPED_LANGUAGES.find((l) => l.code === currentCode)?.dir ?? 'ltr';
  }
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = current[key] ?? dictionaries.en![key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Plural helper using Intl.PluralRules: keys `${key}.one`, `${key}.other` */
export function tp(key: string, count: number, vars?: Record<string, string | number>): string {
  const rule = new Intl.PluralRules(currentCode).select(count);
  const k = current[`${key}.${rule}`] !== undefined ? `${key}.${rule}` : `${key}.other`;
  return t(k, { count, ...vars });
}
