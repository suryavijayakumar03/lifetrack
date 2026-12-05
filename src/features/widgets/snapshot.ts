/**
 * Home-screen widget data. The app writes a small JSON snapshot to Cache Storage whenever
 * habits, budgets or contacts change; the service worker (public/widget-sw.js) reads it to
 * render widgets without opening the app. Nothing leaves the device.
 *
 * Where widgets run today: Windows 11 Widgets Board (Microsoft Edge, manifest `widgets`).
 * Android Chrome and iOS Safari do not render PWA widgets; there we use app shortcuts,
 * the app badge (where supported) and the in-app Today view. See docs/PLATFORMS.md.
 */
import { db } from '../../db/db';
import { formatMoney } from '../../core/money';
import type { ISODate } from '../../core/dates';
import { dueToday, isMet, toLogMap } from '../../modules/habits/domain';
import { spendingPace, inMonth, spendingByCategory } from '../../modules/finance/domain';
import { upcomingEvents } from '../shagun/domain';
import { t } from '../../i18n';

export const WIDGET_CACHE = 'lifetrack-widgets';
export const WIDGET_DATA_PATH = 'widget-data.json';

export interface WidgetData {
  updatedAt: string;
  habits: { done: number; due: number; summary: string; items: { name: string; done: boolean; mark: string }[] };
  budget: { summary: string; items: { currency: string; line: string; pct: number; warn: boolean }[] };
  shagunSoon: number;
}

export async function computeWidgetData(today: ISODate, locale: string): Promise<WidgetData> {
  const [habits, logs, budgets, txs, contacts] = await Promise.all([db.habits.toArray(), db.habitLogs.where('date').equals(today).toArray(), db.budgets.toArray(), db.transactions.toArray(), db.contacts.toArray()]);
  const due = habits.filter((h) => dueToday(h, today)).sort((a, b) => a.order - b.order);
  const items = due.map((h) => {
    const done = isMet(h, toLogMap(logs.filter((l) => l.habitId === h.id)).get(today));
    return { name: h.name, done, mark: done ? '✓' : '○' };
  });
  const done = items.filter((i) => i.done).length;
  const pace = spendingPace(txs, budgets, today);
  const month = today.slice(0, 7);
  const mtx = inMonth(txs, month);
  const budgetItems = [...new Set(budgets.map((b) => b.currency))].sort().map((cur) => {
    const p = pace.find((x) => x.currency === cur);
    const limit = budgets.filter((b) => b.currency === cur).reduce((s, b) => s + b.amountMinor, 0);
    const byCat = spendingByCategory(mtx, cur);
    const spent = budgets.filter((b) => b.currency === cur).reduce((s, b) => s + (byCat.get(b.categoryId) ?? 0), 0);
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    return { currency: cur, pct, warn: !!p?.overPace, line: t('widget.budgetLine', { spent: formatMoney(spent, cur, locale), limit: formatMoney(limit, cur, locale), pct }) };
  });
  return {
    updatedAt: new Date().toISOString(),
    habits: { done, due: items.length, summary: items.length ? t('widget.habitsSummary', { done, due: items.length }) : t('widget.noHabits'), items: items.slice(0, 6) },
    budget: { summary: budgetItems.length ? (budgetItems.some((b) => b.warn) ? t('widget.budgetWarn') : t('widget.budgetOk')) : t('widget.noBudget'), items: budgetItems },
    shagunSoon: upcomingEvents(contacts, today, 7).length,
  };
}

function dataURL(): string {
  return new URL(WIDGET_DATA_PATH, document.baseURI).href;
}

let last = '';
/** Store the snapshot for the service worker, ask it to refresh widgets, and update the app badge. */
export async function publishWidgetData(data: WidgetData): Promise<void> {
  const body = JSON.stringify({ ...data, updatedAt: '' });
  if (body === last) return;
  last = body;
  try {
    if ('caches' in globalThis) {
      const c = await caches.open(WIDGET_CACHE);
      await c.put(dataURL(), new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } }));
    }
    navigator.serviceWorker?.controller?.postMessage({ type: 'widgets:refresh' });
  } catch {
    /* widgets are best-effort */
  }
  // App badge (installed apps on desktop Chromium, iOS/iPadOS 16.4+ Home Screen apps): occasions within 7 days.
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (data.shagunSoon > 0) await nav.setAppBadge?.(data.shagunSoon);
    else await nav.clearAppBadge?.();
  } catch {
    /* not supported or not installed */
  }
}
