import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { TrendingUp, Plus, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Download, Trash2, Pause, Play, Pencil, Repeat } from 'lucide-react';
import { db } from '../../db/db';
import type { Account, Category, Recurring, Transaction } from '../../db/types';
import { useApp, useDraft } from '../../app/context';
import { t } from '../../i18n';
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Progress, Segmented, Select, Stat, Tabs, Textarea, cx, currencyFlag } from '../../ui/kit';
import { useToast } from '../../ui/toast';
import { accountBalance, budgetStatus, convertedTotal, filterTx, inMonth, spendingByCategory, spendingPace, summarize, type TxFilter } from './domain';
import { deleteTransaction, ensureFinanceSeed, saveRecurring, saveTransaction, transactionsCSV, undoDeleteTransaction } from './repo';
import { allCurrencies, formatMoneyInput, parseRate, totalsByCurrency } from '../../core/money';
import { addMonths, monthLabel, type ISODate } from '../../core/dates';
import { newId, nowISO } from '../../core/ids';
import { download, cleanText } from '../../core/text';
import { CustomFieldsEditor } from '../../ui/custom';

function useFinance() {
  const accounts = useLiveQuery(() => db.accounts.orderBy('order').toArray(), []);
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []);
  const txs = useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), []);
  const budgets = useLiveQuery(() => db.budgets.toArray(), []);
  const recurring = useLiveQuery(() => db.recurring.toArray(), []);
  const rates = useLiveQuery(() => db.fxRates.toArray(), []);
  const accMap = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a])), [accounts]);
  const catMap = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);
  return { accounts, categories, txs, budgets, recurring, rates, accMap, catMap };
}

export function MoneyField({ label, currency, value, onChange, error }: { label: string; currency: string; value: string; onChange: (v: string) => void; error?: string }) {
  const { parse } = useApp();
  const r = value ? parse(value, currency) : null;
  const msg = error ?? (r && !r.ok ? t(`money.err.${r.error}`) : undefined);
  return (
    <Field label={`${label} (${currency})`} error={msg}>
      {(a) => <Input {...a} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" />}
    </Field>
  );
}

/** Warns when spending in budgeted categories is ahead of the calendar (needs ≥ 14 days of history). */
export function PaceBanner({ compact }: { compact?: boolean }) {
  const { txs, budgets, catMap } = useFinance();
  const { today, money } = useApp();
  if (!txs || !budgets) return null;
  const warn = spendingPace(txs, budgets, today).filter((p) => p.overPace);
  if (!warn.length) return null;
  return (
    <div className="space-y-2">
      {warn.map((p) => (
        <div key={p.currency} role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm flex gap-2.5">
          <TrendingUp size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">{t('finance.pace.warn', { spent: Math.round(p.spentRatio * 100), remaining: Math.round(p.remainingRatio * 100) })}{budgets.some((b) => b.currency !== p.currency) ? ` (${p.currency})` : ''}</p>
            {!compact && (
              <p className="muted mt-0.5">
                {t('finance.pace.projection', { projected: money(p.projected, p.currency), budget: money(p.budget, p.currency) })}
                {p.categories.length > 0 && ` ${t('finance.pace.categories', { list: p.categories.slice(0, 3).map((c) => catMap.get(c.categoryId)?.name ?? t('finance.uncategorized')).join(', ') })}`}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function FinanceWidget() {
  const { txs, budgets, catMap } = useFinance();
  const { today, money, prefs } = useApp();
  if (!txs) return null;
  const month = today.slice(0, 7);
  const sums = summarize(inMonth(txs, month));
  // 6-month spending bar chart
  const months6 = Array.from({ length: 6 }, (_, i) => addMonths(month + '-01', i - 5).slice(0, 7));
  const spendingByMonth = months6.map((m) => summarize(inMonth(txs, m)).find((s) => s.currency === prefs.currency)?.expense ?? 0);
  const maxSpend = Math.max(...spendingByMonth, 1);
  return (
    <div className="space-y-4">
      <PaceBanner compact />
      {sums.length === 0 && <p className="muted text-sm">{t('finance.widgetEmpty')}</p>}
      {sums.map((s) => (
        <div key={s.currency} className="grid grid-cols-3 gap-2">
          <Stat label={t('finance.income')} value={money(s.income, s.currency)} tone="success" icon={<TrendingUp size={14} />} />
          <Stat label={t('finance.expense')} value={money(s.expense, s.currency)} />
          <Stat label={t('finance.net')} value={money(s.net, s.currency, true)} tone={s.net < 0 ? 'danger' : 'success'} />
        </div>
      ))}
      {spendingByMonth.some((v) => v > 0) && (
        <div>
          <p className="text-xs muted mb-2" aria-label={t('finance.sixMonthSpend')}>{t('finance.sixMonthSpend')}</p>
          <div className="flex items-end gap-1 h-12" role="img" aria-label={t('finance.sixMonthSpend')}>
            {spendingByMonth.map((v, i) => (
              <div key={months6[i]} className="flex-1 flex flex-col justify-end h-full" title={money(v, prefs.currency)}>
                <div
                  className={cx('rounded-sm bar-fill grow-y', i === 5 ? 'opacity-100' : 'opacity-50')}
                  style={{ height: `${Math.round((v / maxSpend) * 100)}%`, background: i === 5 ? 'var(--finance)' : 'var(--surface-3)', minHeight: v > 0 ? 3 : 0 }}
                />
              </div>
            ))}
          </div>
        </div>
      )}
      {(budgets ?? []).slice(0, 3).map((b) => {
        const spent = spendingByCategory(inMonth(txs, month), b.currency).get(b.categoryId) ?? 0;
        const st = budgetStatus(b.amountMinor, spent);
        return (
          <div key={b.id}>
            <div className="flex justify-between text-xs mb-1">
              <span>{catMap.get(b.categoryId)?.name}</span>
              <span className="tabular-nums muted">
                {money(spent, b.currency)} / {money(b.amountMinor, b.currency)}
              </span>
            </div>
            <Progress value={st.ratio} shift color={catMap.get(b.categoryId)?.color} label={catMap.get(b.categoryId)?.name ?? ''} />
          </div>
        );
      })}
    </div>
  );
}

type TxDraft = { type: Transaction['type']; accountId: string; toAccountId: string; amount: string; toAmount: string; date: string; categoryId: string; payee: string; note: string; tags: string; custom: Transaction['custom'] };

function TxForm({ tx, onClose }: { tx?: Transaction; onClose: () => void }) {
  const { accounts, categories, accMap } = useFinance();
  const { today, parse, decimalSep } = useApp();
  const toast = useToast();
  const init: TxDraft = tx
    ? { type: tx.type, accountId: tx.accountId, toAccountId: tx.toAccountId ?? '', amount: formatMoneyInput(tx.amountMinor, tx.currency, decimalSep), toAmount: tx.toAmountMinor !== undefined && tx.toCurrency ? formatMoneyInput(tx.toAmountMinor, tx.toCurrency, decimalSep) : '', date: tx.date, categoryId: tx.categoryId ?? '', payee: tx.payee ?? '', note: tx.note ?? '', tags: tx.tags.join(', '), custom: tx.custom ?? {} }
    : { type: 'expense', accountId: '', toAccountId: '', amount: '', toAmount: '', date: today, categoryId: '', payee: '', note: '', tags: '', custom: {} };
  const [d, setD, clear] = useDraft<TxDraft>(tx ? `tx-${tx.id}` : 'tx-new', init);
  const [err, setErr] = useState<string[]>([]);
  const live = (accounts ?? []).filter((a) => !a.archivedAt || a.id === d.accountId || a.id === d.toAccountId);
  const acc = accMap.get(d.accountId) ?? live[0];
  const to = accMap.get(d.toAccountId);
  const cross = d.type === 'transfer' && to && acc && to.currency !== acc.currency;
  const cats = (categories ?? []).filter((c) => c.kind === (d.type === 'income' ? 'income' : 'expense') && (!c.archivedAt || c.id === d.categoryId));

  async function save() {
    if (!acc) return;
    const amt = parse(d.amount, acc.currency);
    const toAmt = cross && to ? parse(d.toAmount, to.currency) : null;
    if (!amt.ok || amt.minor <= 0 || (cross && (!toAmt?.ok || toAmt.minor <= 0))) {
      setErr([!amt.ok || amt.minor <= 0 ? 'amount' : 'toAmount']);
      return;
    }
    try {
      await saveTransaction({
        id: tx?.id, type: d.type, accountId: acc.id, toAccountId: d.type === 'transfer' ? d.toAccountId : undefined, amountMinor: amt.minor,
        toAmountMinor: toAmt?.ok ? toAmt.minor : undefined, currency: acc.currency, date: d.date, categoryId: d.categoryId || undefined,
        payee: d.payee, note: d.note, tags: d.tags.split(',').map((s) => s.trim()).filter(Boolean), recurringId: tx?.recurringId, source: tx?.source, custom: d.custom,
      });
      clear();
      toast(t('common.saved'));
      onClose();
    } catch (e) {
      setErr(String((e as Error).message).replace('invalid:', '').split(','));
    }
  }

  return (
    <Modal open onClose={onClose} title={tx ? t('finance.editTx') : t('finance.newTx')} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
      <div className="space-y-4">
        <Segmented label={t('finance.type')} value={d.type} onChange={(v) => setD({ ...d, type: v, categoryId: '' })} options={[{ value: 'expense', label: t('finance.expense') }, { value: 'income', label: t('finance.income') }, { value: 'transfer', label: t('finance.transfer') }]} />
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={d.type === 'transfer' ? t('finance.from') : t('finance.account')} error={err.includes('account') ? t('err.required') : undefined}>
            {(a) => (
              <Select {...a} value={acc?.id ?? ''} onChange={(e) => setD({ ...d, accountId: e.target.value })}>
                {live.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.currency}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {d.type === 'transfer' && (
            <Field label={t('finance.to')} error={err.includes('toAccount') ? t('finance.err.toAccount') : undefined}>
              {(a) => (
                <Select {...a} value={d.toAccountId} onChange={(e) => setD({ ...d, toAccountId: e.target.value })}>
                  <option value="">—</option>
                  {live.filter((x) => x.id !== acc?.id).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} · {x.currency}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {acc && <MoneyField label={t('finance.amount')} currency={acc.currency} value={d.amount} onChange={(v) => setD({ ...d, amount: v })} error={err.includes('amount') ? t('money.err.positive') : undefined} />}
          {cross && to && <MoneyField label={t('finance.received')} currency={to.currency} value={d.toAmount} onChange={(v) => setD({ ...d, toAmount: v })} error={err.includes('toAmount') ? t('money.err.positive') : undefined} />}
          <Field label={t('common.date')} error={err.includes('date') ? t('err.date') : undefined}>
            {(a) => <Input {...a} type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />}
          </Field>
          {d.type !== 'transfer' && (
            <Field label={t('finance.category')}>
              {(a) => (
                <Select {...a} value={d.categoryId} onChange={(e) => setD({ ...d, categoryId: e.target.value })}>
                  <option value="">{t('finance.uncategorized')}</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label={t('finance.payee')}>{(a) => <Input {...a} value={d.payee} maxLength={120} onChange={(e) => setD({ ...d, payee: e.target.value })} />}</Field>
          <Field label={t('finance.tags')} hint={t('finance.tagsHint')}>{(a) => <Input {...a} value={d.tags} onChange={(e) => setD({ ...d, tags: e.target.value })} />}</Field>
        </div>
        <Field label={t('common.note')}>{(a) => <Textarea {...a} value={d.note} maxLength={500} onChange={(e) => setD({ ...d, note: e.target.value })} />}</Field>
        <CustomFieldsEditor entity="transaction" values={d.custom ?? {}} onChange={(custom) => setD({ ...d, custom })} />
        {tx?.source && <Badge tone="amber">{t('finance.fromModule', { module: t(`module.${tx.source.module}.name`) })}</Badge>}
      </div>
    </Modal>
  );
}

function Overview({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { accounts, txs, budgets, catMap, rates } = useFinance();
  const { money, prefs, today, date, parse } = useApp();
  const [rateForm, setRateForm] = useState({ from: 'USD', to: prefs.currency, rate: '', date: today });
  if (!txs || !accounts) return null;
  const mtx = inMonth(txs, month);
  const sums = summarize(mtx);
  const live = accounts.filter((a) => !a.archivedAt);
  const balances = totalsByCurrency(live.map((a) => ({ minor: accountBalance(a, txs), currency: a.currency })));
  const conv = balances.size > 1 ? convertedTotal(balances, prefs.currency, rates ?? [], today) : null;
  void parse;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => setMonth(addMonths(month + '-01', -1).slice(0, 7))} aria-label={t('common.prevMonth')}>‹</Button>
        <span className="font-medium min-w-36 text-center">{monthLabel(month, prefs.numberLocale)}</span>
        <Button size="sm" onClick={() => setMonth(addMonths(month + '-01', 1).slice(0, 7))} aria-label={t('common.nextMonth')}>›</Button>
      </div>
      {month === today.slice(0, 7) && <PaceBanner />}
      {sums.length === 0 && <p className="muted text-sm">{t('finance.noMonth')}</p>}
      {sums.map((s) => (
        <div key={s.currency} className="grid grid-cols-3 gap-2">
          <Stat label={`${t('finance.income')} · ${s.currency}`} value={money(s.income, s.currency)} tone="#059669" />
          <Stat label={`${t('finance.expense')} · ${s.currency}`} value={money(s.expense, s.currency)} />
          <Stat label={`${t('finance.net')} · ${s.currency}`} value={money(s.net, s.currency, true)} tone={s.net < 0 ? '#dc2626' : undefined} />
        </div>
      ))}
      <p className="text-xs muted">{t('finance.transfersExcluded')}</p>
      {sums.map((s) => {
        const by = [...spendingByCategory(mtx, s.currency).entries()].sort((a, b) => b[1] - a[1]);
        if (!by.length) return null;
        return (
          <Card key={'c' + s.currency}>
            <h3 className="font-semibold mb-3">{t('finance.spendingBy', { currency: s.currency })}</h3>
            <ul className="space-y-2">
              {by.map(([cid, v]) => (
                <li key={cid}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{catMap.get(cid)?.name ?? t('finance.uncategorized')}</span>
                    <span className="tabular-nums">{money(v, s.currency)}</span>
                  </div>
                  <Progress value={s.expense ? v / s.expense : 0} color={catMap.get(cid)?.color} label={catMap.get(cid)?.name ?? ''} />
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      {(budgets ?? []).length > 0 && (
        <Card>
          <h3 className="font-semibold mb-3">{t('finance.budgets')}</h3>
          <ul className="space-y-3">
            {budgets!.map((b) => {
              const spent = spendingByCategory(mtx, b.currency).get(b.categoryId) ?? 0;
              const st = budgetStatus(b.amountMinor, spent);
              return (
                <li key={b.id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{catMap.get(b.categoryId)?.name}</span>
                    <span className={cx('tabular-nums', st.remaining < 0 && 'text-red-600')}>
                      {st.remaining >= 0 ? t('finance.left', { amount: money(st.remaining, b.currency) }) : t('finance.over', { amount: money(-st.remaining, b.currency) })}
                    </span>
                  </div>
                  <Progress value={st.ratio} color={catMap.get(b.categoryId)?.color} label={catMap.get(b.categoryId)?.name ?? ''} />
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card>
        <h3 className="font-semibold mb-2">{t('finance.balances')}</h3>
        <ul className="divide-y divide-[var(--border)]">
          {[...balances.entries()].map(([cur, v]) => (
            <li key={cur} className="flex justify-between py-2">
              <span className="muted">{cur}</span>
              <span className="font-semibold tabular-nums">{money(v, cur)}</span>
            </li>
          ))}
        </ul>
        {conv && (
          <div className="mt-3 rounded-xl surface-2 p-3 text-sm">
            <div className="flex justify-between">
              <span>{t('finance.convertedTotal', { currency: conv.target })}</span>
              <span className="font-semibold tabular-nums">≈ {money(conv.minor, conv.target)}</span>
            </div>
            <p className="text-xs muted mt-1">
              {conv.used.map((r) => t('finance.rateUsed', { from: r.from, to: r.to, rate: r.rate, date: date(r.effectiveDate) })).join(' · ')}
              {conv.missing.length > 0 && ` · ${t('finance.missingRates', { list: conv.missing.join(', ') })}`}
            </p>
          </div>
        )}
        <details className="mt-3">
          <summary className="text-sm cursor-pointer muted">{t('finance.rates')}</summary>
          <p className="text-xs muted my-2">{t('finance.ratesHint')}</p>
          <ul className="text-sm space-y-1 mb-2">
            {(rates ?? []).map((r) => (
              <li key={r.id} className="flex items-center justify-between">
                <span>
                  1 {r.from} = {r.rate} {r.to} · {date(r.effectiveDate)}
                </span>
                <IconButton label={t('common.delete')} onClick={() => db.fxRates.delete(r.id)}>
                  <Trash2 size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
          <form
            className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!parseRate(rateForm.rate) || rateForm.from === rateForm.to) return;
              await db.fxRates.add({ id: newId(), from: rateForm.from, to: rateForm.to, rate: rateForm.rate.replace(',', '.'), effectiveDate: rateForm.date });
              setRateForm({ ...rateForm, rate: '' });
            }}
          >
            <Field label={t('finance.from')}>{(a) => <Select {...a} value={rateForm.from} onChange={(e) => setRateForm({ ...rateForm, from: e.target.value })}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            <Field label={t('finance.to')}>{(a) => <Select {...a} value={rateForm.to} onChange={(e) => setRateForm({ ...rateForm, to: e.target.value })}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
            <Field label={t('finance.rate')} error={rateForm.rate && !parseRate(rateForm.rate) ? t('err.number') : undefined}>{(a) => <Input {...a} inputMode="decimal" value={rateForm.rate} onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })} />}</Field>
            <Field label={t('finance.effective')}>{(a) => <Input {...a} type="date" value={rateForm.date} onChange={(e) => setRateForm({ ...rateForm, date: e.target.value })} />}</Field>
            <Button type="submit">{t('common.add')}</Button>
          </form>
        </details>
      </Card>
    </div>
  );
}

function TxList({ onEdit }: { onEdit: (tx: Transaction) => void }) {
  const { txs, accounts, categories, accMap, catMap } = useFinance();
  const { money, date } = useApp();
  const toast = useToast();
  const [f, setF] = useState<TxFilter>({});
  const [limit, setLimit] = useState(100);
  if (!txs) return null;
  const list = filterTx(txs, f, (id) => (id ? catMap.get(id)?.name ?? '' : ''));
  const allTags = [...new Set(txs.flatMap((x) => x.tags))];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        <Input aria-label={t('common.search')} placeholder={t('common.search')} value={f.q ?? ''} onChange={(e) => setF({ ...f, q: e.target.value })} className="col-span-2" />
        <Select aria-label={t('finance.account')} value={f.accountId ?? ''} onChange={(e) => setF({ ...f, accountId: e.target.value || undefined })}>
          <option value="">{t('finance.allAccounts')}</option>
          {accounts?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
        <Select aria-label={t('finance.category')} value={f.categoryId ?? ''} onChange={(e) => setF({ ...f, categoryId: e.target.value || undefined })}>
          <option value="">{t('finance.allCategories')}</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select aria-label={t('finance.type')} value={f.type ?? ''} onChange={(e) => setF({ ...f, type: e.target.value as TxFilter['type'] })}>
          <option value="">{t('finance.allTypes')}</option>
          <option value="expense">{t('finance.expense')}</option>
          <option value="income">{t('finance.income')}</option>
          <option value="transfer">{t('finance.transfer')}</option>
        </Select>
        <Select aria-label={t('finance.tags')} value={f.tag ?? ''} onChange={(e) => setF({ ...f, tag: e.target.value || undefined })}>
          <option value="">{t('finance.allTags')}</option>
          {allTags.map((x) => <option key={x}>{x}</option>)}
        </Select>
        <Input type="date" aria-label={t('finance.fromDate')} value={f.from ?? ''} onChange={(e) => setF({ ...f, from: e.target.value || undefined })} />
        <Input type="date" aria-label={t('finance.toDate')} value={f.to ?? ''} onChange={(e) => setF({ ...f, to: e.target.value || undefined })} />
        <Button
          className="col-span-2 sm:col-span-2"
          onClick={() => {
            download(`lifetrack-transactions-${new Date().toISOString().slice(0, 10)}.csv`, transactionsCSV(list, accMap, catMap), 'text/csv;charset=utf-8');
            toast(t('export.sensitive'));
          }}
        >
          <Download size={16} /> {t('finance.exportCsv', { n: list.length })}
        </Button>
      </div>
      <p className="text-xs muted">{t('export.csvWarning')}</p>
      {list.length === 0 ? (
        <p className="muted text-sm card p-4">{t('finance.noTx')}</p>
      ) : (
        <ul className="card divide-y divide-[var(--border)]">
          {list.slice(0, limit).map((x) => {
            const Icon = x.type === 'income' ? ArrowDownLeft : x.type === 'expense' ? ArrowUpRight : ArrowLeftRight;
            const cat = x.categoryId ? catMap.get(x.categoryId) : undefined;
            return (
              <li key={x.id} className="flex items-center gap-3 px-3 sm:px-4 py-3">
                <span className="rounded-xl p-2 shrink-0" style={{ background: (cat?.color ?? '#71717a') + '1f', color: cat?.color ?? 'var(--muted)' }}>
                  <Icon size={16} />
                </span>
                <button type="button" className="flex-1 min-w-0 text-start" onClick={() => onEdit(x)}>
                  <span className="block truncate font-medium" dir="auto">
                    {x.type === 'transfer' ? `${accMap.get(x.accountId)?.name} → ${x.toAccountId ? accMap.get(x.toAccountId)?.name : ''}` : x.payee || cat?.name || t('finance.uncategorized')}
                  </span>
                  <span className="text-xs muted truncate block">
                    {date(x.date)} · {accMap.get(x.accountId)?.name}
                    {cat && x.payee ? ` · ${cat.name}` : ''}
                    {x.recurringId ? ' · ↻' : ''}
                    {x.tags.length ? ` · #${x.tags.join(' #')}` : ''}
                  </span>
                </button>
                <span className={cx('tabular-nums font-semibold text-sm text-end', x.type === 'income' && 'text-emerald-600 dark:text-emerald-400')}>
                  {x.type === 'expense' ? '−' : x.type === 'income' ? '+' : ''}
                  {money(x.amountMinor, x.currency)}
                  {x.toAmountMinor !== undefined && x.toCurrency && <span className="block text-xs muted font-normal">→ {money(x.toAmountMinor, x.toCurrency)}</span>}
                </span>
                <IconButton
                  label={t('common.delete')}
                  onClick={async () => {
                    const snap = await deleteTransaction(x.id);
                    if (snap) toast(t('finance.deleted'), { undo: () => undoDeleteTransaction(snap) });
                  }}
                >
                  <Trash2 size={16} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > limit && <Button onClick={() => setLimit((l) => l + 200)}>{t('common.showMore', { n: list.length - limit })}</Button>}
    </div>
  );
}

function Accounts() {
  const { accounts, txs } = useFinance();
  const { money, prefs, parse, decimalSep } = useApp();
  const [edit, setEdit] = useState<Partial<Account> & { opening?: string } | null>(null);
  if (!accounts || !txs) return null;
  const save = async () => {
    if (!edit?.name?.trim()) return;
    const cur = edit.currency ?? prefs.currency;
    const op = edit.opening ? parse(edit.opening, cur) : { ok: true as const, minor: 0 };
    if (!op.ok) return;
    const base = edit.id ? accounts.find((a) => a.id === edit.id)! : { id: newId(), order: accounts.length, createdAt: nowISO() };
    const hasTx = edit.id && txs.some((x) => x.accountId === edit.id || x.toAccountId === edit.id);
    await db.accounts.put({ ...base, name: cleanText(edit.name, 80), type: edit.type ?? 'bank', currency: hasTx ? (base as Account).currency : cur, openingMinor: op.minor } as Account);
    setEdit(null);
  };
  return (
    <div className="space-y-3">
      <Button variant="primary" onClick={() => setEdit({ type: 'bank', currency: prefs.currency })}>
        <Plus size={16} /> {t('finance.addAccount')}
      </Button>
      <ul className="card divide-y divide-[var(--border)]">
        {accounts.map((a) => {
          const bal = accountBalance(a, txs);
          return (
          <li key={a.id} className={cx('flex items-center gap-3 px-4 py-3', a.archivedAt && 'opacity-60')}>
            <span className="text-xl shrink-0 select-none" aria-hidden>{currencyFlag(a.currency)}</span>
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{a.name}</div>
              <div className="text-xs muted">
                {t(`finance.accType.${a.type}`)} · {a.currency} {a.archivedAt ? `· ${t('common.archived')}` : ''}
              </div>
            </div>
            <span className={cx('tabular-nums font-semibold', bal < 0 && 'text-danger-fg')}>{money(bal, a.currency)}</span>
            <IconButton label={t('common.edit')} onClick={() => setEdit({ ...a, opening: formatMoneyInput(a.openingMinor, a.currency, decimalSep) })}>
              <Pencil size={16} />
            </IconButton>
            <Button size="sm" variant="ghost" onClick={() => db.accounts.update(a.id, { archivedAt: a.archivedAt ? undefined : nowISO() })}>
              {a.archivedAt ? t('common.restore') : t('common.archive')}
            </Button>
          </li>
          );
        })}
      </ul>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('finance.editAccount') : t('finance.addAccount')} footer={<><Button onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('common.name')}>{(a) => <Input {...a} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />}</Field>
            <Field label={t('finance.accountType')}>
              {(a) => (
                <Select {...a} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as Account['type'] })}>
                  {(['bank', 'cash', 'card', 'wallet', 'savings', 'other'] as const).map((x) => <option key={x} value={x}>{t(`finance.accType.${x}`)}</option>)}
                </Select>
              )}
            </Field>
            <Field label={t('settings.currency')} hint={edit.id ? t('finance.currencyLocked') : undefined}>
              {(a) => (
                <Select {...a} disabled={!!edit.id && txs.some((x) => x.accountId === edit.id || x.toAccountId === edit.id)} value={edit.currency} onChange={(e) => setEdit({ ...edit, currency: e.target.value })}>
                  {allCurrencies().map((c) => <option key={c}>{c}</option>)}
                </Select>
              )}
            </Field>
            <MoneyField label={t('finance.opening')} currency={edit.currency ?? prefs.currency} value={edit.opening ?? ''} onChange={(v) => setEdit({ ...edit, opening: v })} />
          </div>
        </Modal>
      )}
    </div>
  );
}

function Budgets() {
  const { categories, budgets, catMap } = useFinance();
  const { prefs, money, parse } = useApp();
  const [form, setForm] = useState({ categoryId: '', currency: prefs.currency, amount: '' });
  const exp = (categories ?? []).filter((c) => c.kind === 'expense' && !c.archivedAt);
  return (
    <div className="space-y-3">
      <Card>
        <form
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            const p = parse(form.amount, form.currency);
            if (!form.categoryId || !p.ok || p.minor <= 0) return;
            await db.budgets.put({ id: `${form.categoryId}:${form.currency}`, categoryId: form.categoryId, currency: form.currency, amountMinor: p.minor });
            setForm({ ...form, amount: '' });
          }}
        >
          <Field label={t('finance.category')}>{(a) => <Select {...a} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}><option value="">—</option>{exp.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          <Field label={t('settings.currency')}>{(a) => <Select {...a} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{allCurrencies().map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
          <MoneyField label={t('finance.monthlyLimit')} currency={form.currency} value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} />
          <Button type="submit" variant="primary">{t('common.save')}</Button>
        </form>
      </Card>
      {(budgets ?? []).length === 0 ? (
        <p className="muted text-sm">{t('finance.noBudgets')}</p>
      ) : (
        <ul className="card divide-y divide-[var(--border)]">
          {budgets!.map((b) => (
            <li key={b.id} className="flex items-center justify-between px-4 py-3">
              <span>{catMap.get(b.categoryId)?.name ?? '—'}</span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{money(b.amountMinor, b.currency)} / {t('finance.month')}</span>
                <IconButton label={t('common.delete')} onClick={() => db.budgets.delete(b.id)}><Trash2 size={16} /></IconButton>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RecurringTab() {
  const { recurring, accounts, categories, catMap, accMap } = useFinance();
  const { today, money, date, parse } = useApp();
  const toast = useToast();
  const [form, setForm] = useState<{ name: string; type: Recurring['type']; accountId: string; amount: string; categoryId: string; frequency: Recurring['frequency']; interval: string; startDate: ISODate; endDate: string } | null>(null);
  const live = (accounts ?? []).filter((a) => !a.archivedAt);
  const save = async () => {
    if (!form) return;
    const acc = accMap.get(form.accountId) ?? live[0];
    if (!acc || !form.name.trim()) return;
    const p = parse(form.amount, acc.currency);
    if (!p.ok || p.minor <= 0) return;
    await saveRecurring({ name: form.name, type: form.type, accountId: acc.id, amountMinor: p.minor, currency: acc.currency, categoryId: form.categoryId || undefined, frequency: form.frequency, interval: Math.max(1, Number(form.interval) || 1), startDate: form.startDate, endDate: form.endDate || undefined });
    setForm(null);
    toast(t('finance.recurringSaved'));
  };
  return (
    <div className="space-y-3">
      <Button variant="primary" onClick={() => setForm({ name: '', type: 'expense', accountId: live[0]?.id ?? '', amount: '', categoryId: '', frequency: 'monthly', interval: '1', startDate: today, endDate: '' })}>
        <Plus size={16} /> {t('finance.addRecurring')}
      </Button>
      <p className="text-xs muted">{t('finance.recurringHint')}</p>
      {(recurring ?? []).length === 0 ? (
        <p className="muted text-sm">{t('finance.noRecurring')}</p>
      ) : (
        <ul className="card divide-y divide-[var(--border)]">
          {recurring!.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <Repeat size={16} className="muted" />
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{r.name} {r.paused && <Badge tone="amber">{t('finance.paused')}</Badge>}</div>
                <div className="text-xs muted">
                  {t(`finance.freq.${r.frequency}`, { n: r.interval })} · {t('finance.since', { date: date(r.startDate) })} · {accMap.get(r.accountId)?.name}
                  {r.categoryId ? ` · ${catMap.get(r.categoryId)?.name}` : ''}
                </div>
              </div>
              <span className="tabular-nums font-semibold">{money(r.amountMinor, r.currency)}</span>
              <IconButton label={r.paused ? t('finance.resume') : t('finance.pause')} onClick={() => db.recurring.update(r.id, { paused: !r.paused })}>
                {r.paused ? <Play size={16} /> : <Pause size={16} />}
              </IconButton>
              <IconButton label={t('common.delete')} onClick={() => db.recurring.delete(r.id).then(() => toast(t('finance.recurringDeleted')))}>
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {form && (
        <Modal open onClose={() => setForm(null)} title={t('finance.addRecurring')} footer={<><Button onClick={() => setForm(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={save}>{t('common.save')}</Button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t('common.name')}>{(a) => <Input {...a} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />}</Field>
            <Field label={t('finance.type')}>{(a) => <Select {...a} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Recurring['type'], categoryId: '' })}><option value="expense">{t('finance.expense')}</option><option value="income">{t('finance.income')}</option></Select>}</Field>
            <Field label={t('finance.account')}>{(a) => <Select {...a} value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>{live.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.currency}</option>)}</Select>}</Field>
            <MoneyField label={t('finance.amount')} currency={accMap.get(form.accountId)?.currency ?? 'USD'} value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} />
            <Field label={t('finance.category')}>{(a) => <Select {...a} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}><option value="">—</option>{(categories ?? []).filter((c) => c.kind === form.type && !c.archivedAt).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('finance.every')}>{(a) => <Input {...a} inputMode="numeric" value={form.interval} onChange={(e) => setForm({ ...form, interval: e.target.value.replace(/\D/g, '') })} />}</Field>
              <Field label={t('finance.frequency')}>{(a) => <Select {...a} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as Recurring['frequency'] })}>{(['daily', 'weekly', 'monthly', 'yearly'] as const).map((f) => <option key={f} value={f}>{t(`finance.freqUnit.${f}`)}</option>)}</Select>}</Field>
            </div>
            <Field label={t('finance.startDate')}>{(a) => <Input {...a} type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />}</Field>
            <Field label={t('finance.endDate')}>{(a) => <Input {...a} type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />}</Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Categories() {
  const { categories, txs } = useFinance();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Category['kind']>('expense');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  return (
    <div className="space-y-3">
      <Card>
        <form
          className="flex flex-wrap gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            await db.categories.add({ id: newId(), name: cleanText(name, 60).trim(), kind, color: ['#6366f1', '#14b8a6', '#e11d48', '#ca8a04'][Math.floor(Math.random() * 4)]!, order: categories?.length ?? 0 });
            setName('');
          }}
        >
          <Field label={t('common.name')} className="flex-1 min-w-40">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Segmented label={t('finance.type')} value={kind} onChange={setKind} options={[{ value: 'expense', label: t('finance.expense') }, { value: 'income', label: t('finance.income') }]} />
          <Button type="submit" variant="primary">{t('common.add')}</Button>
        </form>
        <p className="text-xs muted mt-2">{t('finance.categoryHint')}</p>
      </Card>
      <ul className="card divide-y divide-[var(--border)]">
        {(categories ?? []).map((c) => (
          <li key={c.id} className={cx('flex items-center gap-3 px-4 py-2.5', c.archivedAt && 'opacity-60')}>
            <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
            {editing?.id === c.id ? (
              <form
                className="flex-1 flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (editing.name.trim()) await db.categories.update(c.id, { name: cleanText(editing.name, 60).trim() });
                  setEditing(null);
                }}
              >
                <Input aria-label={t('common.name')} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
                <Button type="submit" size="sm">{t('common.save')}</Button>
              </form>
            ) : (
              <span className="flex-1">
                {c.name} <span className="text-xs muted">· {t(`finance.${c.kind}`)} · {t('finance.txCount', { n: (txs ?? []).filter((x) => x.categoryId === c.id).length })}</span>
              </span>
            )}
            <IconButton label={t('common.rename')} onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil size={16} /></IconButton>
            <Button size="sm" variant="ghost" onClick={() => db.categories.update(c.id, { archivedAt: c.archivedAt ? undefined : nowISO() })}>
              {c.archivedAt ? t('common.restore') : t('common.archive')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FinancePage() {
  const { prefs, today } = useApp();
  const [tab, setTab] = useState<'overview' | 'transactions' | 'accounts' | 'budgets' | 'recurring' | 'categories'>('overview');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [form, setForm] = useState<{ tx?: Transaction } | null>(null);
  const count = useLiveQuery(() => db.transactions.count(), []);
  useEffect(() => {
    void ensureFinanceSeed(prefs.currency);
  }, [prefs.currency]);
  return (
    <div className="fade-in">
      <PageHeader
        title={t('module.finance.name')}
        accent="#10b981"
        subtitle={t('finance.subtitle')}
        actions={
          <Button variant="primary" onClick={() => setForm({})}>
            <Plus size={18} /> {t('finance.newTx')}
          </Button>
        }
      />
      <Tabs
        label={t('module.finance.name')}
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: t('finance.tab.overview') },
          { value: 'transactions', label: t('finance.tab.transactions'), count },
          { value: 'accounts', label: t('finance.tab.accounts') },
          { value: 'budgets', label: t('finance.tab.budgets') },
          { value: 'recurring', label: t('finance.tab.recurring') },
          { value: 'categories', label: t('finance.tab.categories') },
        ]}
      />
      {count === 0 && tab === 'overview' && <EmptyState title={t('finance.emptyTitle')} body={t('finance.emptyBody')} action={<Button variant="primary" onClick={() => setForm({})}>{t('finance.newTx')}</Button>} />}
      {tab === 'overview' && count !== 0 && <Overview month={month} setMonth={setMonth} />}
      {tab === 'transactions' && <TxList onEdit={(tx) => setForm({ tx })} />}
      {tab === 'accounts' && <Accounts />}
      {tab === 'budgets' && <Budgets />}
      {tab === 'recurring' && <RecurringTab />}
      {tab === 'categories' && <Categories />}
      <p className="text-xs muted mt-6">{t('finance.disclaimer')}</p>
      {form && <TxForm tx={form.tx} onClose={() => setForm(null)} />}
    </div>
  );
}
