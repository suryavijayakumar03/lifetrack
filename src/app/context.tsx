import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Prefs } from '../db/types';
import { formatDate, todayISO, type ISODate } from '../core/dates';
import { formatMoney, separators, parseMoney } from '../core/money';
import { usePrefs, defaultPrefs } from './store';
import { setLanguage } from '../i18n';

export interface AppCtx {
  prefs: Prefs;
  today: ISODate;
  decimalSep: string;
  money: (minor: number, currency: string, sign?: boolean) => string;
  date: (iso: ISODate | undefined, style?: 'short' | 'medium' | 'long') => string;
  parse: (s: string, currency: string) => ReturnType<typeof parseMoney>;
}
const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const prefs = usePrefs();
  const [tick, setTick] = useState(0);
  // Re-evaluate "today" every minute and when the app becomes visible (timezone or midnight changes).
  useEffect(() => {
    const i = setInterval(() => setTick((x) => x + 1), 60_000);
    const v = () => document.visibilityState === 'visible' && setTick((x) => x + 1);
    document.addEventListener('visibilitychange', v);
    return () => {
      clearInterval(i);
      document.removeEventListener('visibilitychange', v);
    };
  }, []);
  const p = prefs ?? defaultPrefs();
  useEffect(() => {
    setLanguage(p.language);
  }, [p.language]);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', p.theme === 'dark' || (p.theme === 'system' && mq.matches));
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [p.theme]);
  const value = useMemo<AppCtx>(() => {
    const sep = separators(p.numberLocale).decimal;
    void tick;
    return {
      prefs: p,
      today: todayISO(p.timeZone),
      decimalSep: sep,
      money: (m, c, sign) => formatMoney(m, c, p.numberLocale, sign ? { signDisplay: 'exceptZero' } : {}),
      date: (iso, style) => (iso ? formatDate(iso, p.numberLocale, p.dateFormat, style) : '—'),
      parse: (s, c) => parseMoney(s, c, sep),
    };
  }, [p, tick]);
  if (!prefs) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppProvider missing');
  return c;
}

/** Persist a draft (e.g. a half-filled form) across routine interruptions like app switching. */
export function useDraft<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, () => void] {
  const storageKey = `draft:${key}`;
  const [v, setV] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      return raw ? { ...initial, ...JSON.parse(raw) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(v));
    } catch {
      /* storage full or unavailable: drafts are best-effort */
    }
  }, [storageKey, v]);
  const clear = () => {
    sessionStorage.removeItem(storageKey);
    setV(initial);
  };
  return [v, setV, clear];
}
