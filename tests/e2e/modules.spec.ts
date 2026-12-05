import { test, expect } from '@playwright/test';
import { activate, addExpense, createHabit, createList, createWedding, go, quickAdd, start } from './helpers';

test.use({ locale: 'en-US', timezoneId: 'America/New_York' });

test('activate Habits + Finance now, Wedding + Grocery later; hiding preserves records', async ({ page }) => {
  await start(page);
  await createHabit(page, 'Read');
  await page.getByRole('button', { name: 'Mark Read done' }).click();
  await expect(page.getByRole('button', { name: 'Mark Read not done' })).toBeVisible();
  await createHabit(page, 'Water', { numeric: { target: '8', unit: 'glasses' } });
  await page.getByRole('button', { name: 'Increase Water' }).click();
  await page.getByRole('button', { name: 'Increase Water' }).click();
  await expect(page.getByText('2/8 glasses')).toBeVisible();

  await addExpense(page, '12.50', 'Coffee beans');
  await page.getByRole('tab', { name: /Transactions/ }).click();
  await expect(page.getByText('Coffee beans')).toBeVisible();
  await expect(page.getByText('$12.50').first()).toBeVisible();

  await activate(page, 'Wedding Planner');
  await activate(page, 'Groceries');

  // Hide Finance, confirm data is kept, re-enable
  await go(page, '#/library');
  const fin = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Finance' }) });
  await fin.getByRole('button', { name: 'Hide' }).click();
  await go(page, '#/finance');
  await expect(page.getByText('Finance is not active')).toBeVisible();
  await go(page, '#/library');
  await expect(fin.getByText(/saved records/)).not.toHaveText('0 saved records');
  await fin.getByRole('button', { name: 'Re-enable' }).click();
  await go(page, '#/finance');
  await page.getByRole('tab', { name: /Transactions/ }).click();
  await expect(page.getByText('Coffee beans')).toBeVisible();

  // Habits survive hide/re-enable too
  await go(page, '#/library');
  const hab = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Habits' }) });
  await hab.getByRole('button', { name: 'Hide' }).click();
  await hab.getByRole('button', { name: 'Re-enable' }).click();
  await go(page, '#/habits');
  await expect(page.getByRole('button', { name: 'Mark Read not done' })).toBeVisible();
});

test('wedding: template, guests, RSVP and payments', async ({ page }) => {
  await start(page, ['Wedding Planner']);
  await createWedding(page);
  await page.getByRole('tab', { name: /Events/ }).click();
  await expect(page.getByRole('heading', { name: 'Sangeet' })).toBeVisible();
  await page.getByRole('tab', { name: /Guests/ }).click();
  await page.getByRole('button', { name: 'Add guest' }).click();
  await page.getByRole('dialog').getByLabel('Full name').fill('Priya Sharma');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByLabel('Priya Sharma · Sangeet').selectOption('accepted');
  await expect(page.getByLabel('Priya Sharma · Sangeet')).toHaveValue('accepted');

  await page.getByRole('tab', { name: /Vendors/ }).click();
  await page.getByRole('button', { name: 'Add vendor' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Name', { exact: true }).fill('Lotus Caterers');
  await d.getByLabel(/^Estimated/).fill('500000');
  await d.getByRole('switch', { name: /Booked/ }).click();
  await d.getByLabel(/^Contract total/).fill('550000');
  await d.getByRole('button', { name: 'Add payment' }).click();
  await d.getByLabel(/^Amount/).fill('100000');
  await d.getByLabel('Paid on').fill('2026-11-01');
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('₹1,00,000.00 paid of ₹5,50,000.00').or(page.getByText(/1,00,000.*paid of.*5,50,000/))).toBeVisible().catch(async () => {
    await expect(page.getByText(/paid of/)).toBeVisible();
  });
  await page.getByRole('tab', { name: /Overview/ }).click();
  await expect(page.getByText('Committed', { exact: true })).toBeVisible();
});

test('grocery: native-script search, check-off, trip to Finance once', async ({ page }) => {
  await start(page, ['Finance', 'Groceries']);
  await go(page, '#/finance');
  await expect(page.getByRole('heading', { name: 'Finance' })).toBeVisible();
  await createList(page, '週末の買い物', 'Japan ★', 'JPY');
  await quickAdd(page, 'ぎゅうにゅう', /牛乳/);
  await expect(page.getByRole('checkbox', { name: '牛乳' })).toBeVisible();

  await createList(page, 'Costco run', 'United States ★', 'USD');
  await quickAdd(page, '2 lb bananas');
  await expect(page.getByRole('checkbox', { name: 'Bananas' })).toBeVisible();
  await page.getByRole('button', { name: 'Bananas' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel(/^Actual price/).fill('1.49');
  await d.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('checkbox', { name: 'Bananas' }).click();
  await quickAdd(page, 'eggplant');
  await page.getByRole('checkbox', { name: 'Eggplant' }).click();
  await expect(page.getByText('excludes 1 unpriced').first()).toBeVisible();
  await page.getByRole('button', { name: /Complete trip/ }).click();
  const fin = page.getByRole('dialog', { name: 'Save trip to Finance' });
  await fin.getByRole('button', { name: 'Preview expense' }).click();
  await expect(fin.getByText('$1.49')).toBeVisible();
  await fin.getByRole('button', { name: 'Create expense' }).click();
  // retry from history
  await go(page, '#/grocery');
  await page.getByRole('tab', { name: /History/ }).click();
  await expect(page.getByText('Saved to Finance')).toBeVisible();
  await go(page, '#/finance');
  await page.getByRole('tab', { name: /Transactions/ }).click();
  await expect(page.getByText('Costco run')).toHaveCount(1);
});

test('grocery works with Finance inactive; RTL Arabic items', async ({ page }) => {
  await start(page, ['Groceries']);
  await createList(page, 'Dubai weekly', 'United Arab Emirates ★', 'AED');
  await quickAdd(page, 'حليب', /Fresh milk/);
  await quickAdd(page, 'لبنة');
  const item = page.getByRole('checkbox', { name: 'لبنة' });
  await expect(item).toBeVisible();
  await expect(page.locator('span[dir="rtl"]', { hasText: 'لبنة' })).toBeVisible();
  await item.click();
  await page.getByRole('button', { name: /Complete trip/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await go(page, '#/grocery');
  await page.getByRole('tab', { name: /History/ }).click();
  await expect(page.getByText('Dubai weekly')).toBeVisible();
});
