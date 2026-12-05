import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHabit, createList, go, quickAdd, start } from './helpers';

test.use({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
const FAMILY_PASS = 'monsoon family 2027';

async function at(page: Page, iso: string) {
  await page.clock.setFixedTime(new Date(`${iso}T12:00:00+05:30`));
}

test('life timeline with linked habit and savings, Shagun reminders, badge and suggestion, Today view', async ({ page }) => {
  await at(page, '2026-11-18');
  await start(page);
  await createHabit(page, 'Walk');

  await go(page, '#/timeline');
  await expect(page.getByText('Map out your life milestones')).toBeVisible();
  await page.getByRole('button', { name: 'Add milestone' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Milestone').fill('Trip to Japan');
  await dlg.getByLabel('Type').selectOption({ label: '✈️ Travel' });
  await dlg.getByLabel('Target date').fill('2027-05-18');
  await dlg.getByLabel(/^Target \(INR\)/).fill('300000');
  await dlg.getByLabel(/^Saved so far/).fill('60000');
  await dlg.getByRole('button', { name: 'Walk' }).click();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  const card = page.getByRole('article', { name: 'Trip to Japan' });
  await expect(card).toContainText('in 181 days');
  await expect(card).toContainText('20%');
  await expect(card).toContainText('Save ₹40,000.00/month');
  await expect(card).toContainText('Walk');
  await page.getByRole('radio', { name: 'List' }).click();
  await expect(page.getByRole('article', { name: 'Trip to Japan' })).toBeVisible();

  await go(page, '#/shagun');
  await page.getByRole('button', { name: 'Add person' }).first().click();
  const c = page.getByRole('dialog');
  await c.getByLabel('Name', { exact: true }).fill('Asha Mehta');
  await c.getByLabel('Relation').fill('Cousin');
  await c.getByRole('button', { name: 'Add date' }).click();
  await c.getByLabel('Date', { exact: true }).fill('1990-11-21');
  await c.getByRole('button', { name: 'Save' }).click();
  await expect(c).toBeHidden();
  await expect(page.getByRole('button', { name: /Asha Mehta.*Birthday \(36\)/ })).toContainText('in 3 days');
  await expect(page.getByLabel('1 occasion within 7 days').filter({ visible: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Open Asha Mehta' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('radio', { name: 'Received' }).click();
  await d.getByLabel(/^Amount/).fill('1100');
  await d.getByRole('button', { name: 'Record gift' }).click();
  await expect(d.getByText('₹1,101.00')).toBeVisible();
  await expect(d.getByText(/they gave last/)).toBeVisible();
  await d.getByRole('button', { name: 'Close' }).click();

  await go(page, '#/');
  const up = page.getByRole('region', { name: /Coming up/ });
  await expect(up).toContainText('Asha Mehta');
  await expect(up).toContainText('Trip to Japan');

  await go(page, '#/today');
  await expect(page.getByText('0 of 1 done')).toBeVisible();
  await page.getByRole('button', { name: 'Mark Walk done' }).click();
  await expect(page.getByText('1 of 1 done')).toBeVisible();
  await expect(page.getByText('1 birthday or anniversary this week')).toBeVisible();
  // Widget snapshot is written to Cache Storage for the service worker / widgets.
  await expect.poll(() => page.evaluate(async () => {
    const r = await (await caches.open('lifetrack-widgets')).match(new URL('widget-data.json', document.baseURI).href);
    return r ? (await r.json()).habits.summary : null;
  })).toBe('1 of 1 done');
});

test('finance warns when spending runs ahead of the month', async ({ page }) => {
  await at(page, '2026-11-18');
  await start(page);
  await go(page, '#/finance');
  await page.getByRole('tab', { name: /Budgets/ }).click();
  await page.getByLabel('Category').selectOption({ label: 'Groceries' });
  await page.getByLabel(/^Monthly limit/).fill('20000');
  await page.getByRole('button', { name: 'Save' }).click();
  for (const [amount, day] of [['5000', '2026-11-01'], ['8000', '2026-11-15']] as const) {
    await page.getByRole('button', { name: 'Add transaction' }).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel(/^Amount/).fill(amount);
    await dlg.getByLabel('Date').fill(day);
    await dlg.getByLabel('Category').selectOption({ label: 'Groceries' });
    await dlg.getByRole('button', { name: 'Save' }).click();
    await expect(dlg).toBeHidden();
  }
  await page.getByRole('tab', { name: /Overview/ }).click();
  await expect(page.getByText('You’re 65% through your budget with 40% of the month remaining.')).toBeVisible();
  await expect(page.getByText(/Running ahead: Groceries/)).toBeVisible();
  await go(page, '#/');
  await expect(page.getByText('You’re 65% through your budget').first()).toBeVisible();
});

test('grocery remembers prices with store, alerts on increases, and compares months', async ({ page }) => {
  await at(page, '2026-11-10');
  await start(page, ['Habits', 'Groceries']);
  await createList(page, 'Weekly', 'India ★', 'INR');
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('dialog').getByLabel('Store').fill('DMart');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('India · INR · DMart')).toBeVisible();
  await quickAdd(page, 'onion', /Onion/);
  const item = page.getByRole('checkbox', { name: /Onion/ });
  await expect(item).toBeVisible();
  const edit = async (price: string) => {
    await page.locator('li', { has: item }).getByRole('button').first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel(/^Actual price/).fill(price);
    return dlg;
  };
  let dlg = await edit('40');
  await expect(dlg.getByText(/Actual prices are remembered with today’s date and “DMart”/)).toBeVisible();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await item.click();
  await expect(item).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /Complete trip/ }).click();
  await expect(page.getByText('Trip saved to history')).toBeVisible();
  await expect(item).toHaveAttribute('aria-checked', 'false');

  await at(page, '2026-12-06');
  await page.reload();
  dlg = await edit('48');
  await expect(dlg.getByRole('alert').filter({ hasText: '20% more than last time' })).toBeVisible();
  await dlg.getByRole('button', { name: 'Price history' }).click();
  const hist = page.getByRole('dialog', { name: /Price history/ });
  await expect(hist.getByRole('row')).toHaveCount(2);
  await expect(hist).toContainText('DMart');
  await hist.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('costs 20% more than last time')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  await item.click();
  await expect(item).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /Complete trip/ }).click();
  await expect(page.getByText('Trip saved to history')).toBeVisible();
  await go(page, '#/grocery');
  const mom = page.getByLabel('Spending this month vs last');
  await expect(mom).toContainText('₹48.00');
  await expect(mom).toContainText('₹40.00');
  await expect(mom).toContainText('20% more');
});

test('family mode: encrypted packet by file shares lists and habits; QR codes render', async ({ browser }, info) => {
  const a = await browser.newContext({ locale: 'en-IN' });
  const pa = await a.newPage();
  await start(pa, ['Habits', 'Groceries']);
  await createHabit(pa, 'Yoga');
  await pa.getByRole('button', { name: 'Mark Yoga done' }).click();
  await createList(pa, 'Family shop', 'India ★', 'INR');
  await quickAdd(pa, 'milk', /Milk/);
  await go(pa, '#/family');
  await pa.getByLabel('Your name').fill('Asha');
  await pa.getByRole('button', { name: 'Save', exact: true }).click();
  await pa.getByRole('switch', { name: /Share my habits/ }).click();
  await pa.getByLabel('Family passphrase').fill(FAMILY_PASS);
  await pa.getByLabel('Confirm passphrase').fill(FAMILY_PASS);
  await pa.getByRole('button', { name: 'Create sync packet' }).click();
  await pa.getByRole('button', { name: 'Show QR codes' }).click();
  await expect(pa.getByRole('img', { name: /Code 1 of \d+/ })).toBeVisible();
  const [dl] = await Promise.all([pa.waitForEvent('download'), pa.getByRole('button', { name: 'Download file' }).click()]);
  const file = info.outputPath('family.ltfamily');
  await dl.saveAs(file);
  const raw = readFileSync(file, 'utf8');
  expect(raw).not.toContain('Family shop');
  expect(raw).not.toContain('Yoga');
  await a.close();

  const b = await browser.newContext({ locale: 'en-IN' });
  const pb = await b.newPage();
  await start(pb, ['Habits', 'Groceries']);
  await go(pb, '#/family');
  await pb.getByLabel('Sync file').setInputFiles(file);
  await pb.getByLabel('Passphrase to unlock').fill('not the passphrase');
  await pb.getByRole('button', { name: 'Unlock & preview' }).click();
  await expect(pb.getByText(/Wrong family passphrase/)).toBeVisible();
  await pb.getByLabel('Passphrase to unlock').fill(FAMILY_PASS);
  await pb.getByRole('button', { name: 'Unlock & preview' }).click();
  await expect(pb.getByText('From Asha')).toBeVisible();
  await expect(pb.getByText('Shared habits: 1')).toBeVisible();
  await pb.getByRole('button', { name: 'Apply update' }).click();
  await expect(pb.getByText(/Updated from Asha/)).toBeVisible();
  await go(pb, '#/grocery');
  await expect(pb.getByRole('heading', { name: 'Family shop' })).toBeVisible();
  await go(pb, '#/habits');
  const fam = pb.getByRole('region', { name: 'Family habits' });
  await expect(fam).toContainText('Asha');
  await expect(fam).toContainText('Yoga');
  await expect(fam).toContainText('1 streak');
  await go(pb, '#/family');
  await pb.getByRole('switch', { name: /Show family members’ habits/ }).click();
  await go(pb, '#/habits');
  await expect(pb.getByText(/Family habits are hidden/)).toBeVisible();
  await b.close();
});

test('manifest declares widgets and shortcuts; widget templates are served', async ({ page }) => {
  await page.goto('./');
  const m = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json());
  expect(m.widgets.map((w: { tag: string }) => w.tag)).toEqual(['habits-today', 'budget-status']);
  expect(m.shortcuts.map((s: { short_name: string }) => s.short_name)).toEqual(['Today', 'Timeline', 'Shagun']);
  for (const w of m.widgets) {
    const tpl = await page.evaluate(async (u) => (await fetch(u)).json(), w.ms_ac_template);
    expect(tpl.type).toBe('AdaptiveCard');
    expect((await page.request.get(w.screenshots[0].src)).ok()).toBe(true);
  }
});
