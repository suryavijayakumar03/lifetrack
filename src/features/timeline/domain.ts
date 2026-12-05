/**
 * Life milestone timeline: pure helpers. Milestones live in their own table and link to
 * habits (by id), a Finance account (savings progress) and optionally a Wedding plan.
 */
import { diffDays, type ISODate } from '../../core/dates';
import type { Account, Milestone, MilestoneKind, Transaction, Wedding } from '../../db/types';
import { accountBalance } from '../../modules/finance/domain';

export const MILESTONE_KINDS: { kind: MilestoneKind; emoji: string; color: string }[] = [
  { kind: 'wedding', emoji: '💍', color: '#f43f5e' },
  { kind: 'travel', emoji: '✈️', color: '#06b6d4' },
  { kind: 'home', emoji: '🏡', color: '#10b981' },
  { kind: 'baby', emoji: '👶', color: '#ec4899' },
  { kind: 'education', emoji: '🎓', color: '#8b5cf6' },
  { kind: 'career', emoji: '💼', color: '#3b82f6' },
  { kind: 'vehicle', emoji: '🚗', color: '#f59e0b' },
  { kind: 'health', emoji: '💪', color: '#84cc16' },
  { kind: 'retirement', emoji: '🌅', color: '#f97316' },
  { kind: 'custom', emoji: '⭐', color: '#71717a' },
];
export const kindMeta = (k: MilestoneKind) => MILESTONE_KINDS.find((x) => x.kind === k) ?? MILESTONE_KINDS[MILESTONE_KINDS.length - 1]!;

export interface SavingsProgress {
  saved: number;
  target: number;
  currency: string;
  ratio: number;
  /** Amount still needed (never negative). */
  remaining: number;
  /** Suggested monthly saving to reach the target by the milestone date (null when no future date). */
  perMonth: number | null;
  source: 'account' | 'manual';
}

/** Savings progress from the linked account balance (same currency only) or the manual amount. */
export function savingsProgress(m: Milestone, accounts: Map<string, Account>, txs: Transaction[], today: ISODate): SavingsProgress | null {
  const s = m.savings;
  if (!s || s.targetMinor <= 0) return null;
  const acc = s.accountId ? accounts.get(s.accountId) : undefined;
  const fromAccount = !!acc && acc.currency === s.currency;
  const saved = Math.max(0, fromAccount ? accountBalance(acc!, txs) : (s.savedMinor ?? 0));
  const remaining = Math.max(0, s.targetMinor - saved);
  let perMonth: number | null = null;
  if (m.date && m.date > today && remaining > 0) {
    const months = Math.max(1, Math.ceil(diffDays(m.date, today) / 30.4375));
    perMonth = Math.ceil(remaining / months);
  }
  return { saved, target: s.targetMinor, currency: s.currency, ratio: Math.min(1, saved / s.targetMinor), remaining, perMonth, source: fromAccount ? 'account' : 'manual' };
}

export interface TimelineEntry {
  id: string;
  title: string;
  date?: ISODate;
  emoji: string;
  color: string;
  kind: MilestoneKind;
  milestone?: Milestone;
  /** A wedding from the Wedding Planner that has no milestone of its own. */
  wedding?: Wedding;
  daysAway: number | null;
  done: boolean;
}

/** Merge milestones with Wedding Planner plans into one chronological list. Undated goals go last. */
export function buildTimeline(milestones: Milestone[], weddings: Wedding[], today: ISODate): TimelineEntry[] {
  const linked = new Set(milestones.map((m) => m.weddingId).filter(Boolean));
  const out: TimelineEntry[] = milestones.map((m) => {
    const meta = kindMeta(m.kind);
    return { id: m.id, title: m.title, date: m.date, emoji: m.emoji || meta.emoji, color: meta.color, kind: m.kind, milestone: m, daysAway: m.date ? diffDays(m.date, today) : null, done: !!m.doneAt };
  });
  for (const w of weddings) {
    if (linked.has(w.id)) continue;
    out.push({ id: 'wedding:' + w.id, title: w.name, date: w.date, emoji: '💍', color: '#f43f5e', kind: 'wedding', wedding: w, daysAway: w.date ? diffDays(w.date, today) : null, done: false });
  }
  return out.sort((a, b) => {
    if (a.date && b.date) return a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
    if (a.date) return -1;
    if (b.date) return 1;
    return (a.milestone?.order ?? 1e9) - (b.milestone?.order ?? 1e9);
  });
}

/** The next upcoming, not-done milestone (for the dashboard). */
export function nextMilestone(entries: TimelineEntry[]): TimelineEntry | undefined {
  return entries.find((e) => !e.done && e.daysAway !== null && e.daysAway >= 0);
}
