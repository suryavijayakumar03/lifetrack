import { test, expect } from '@playwright/test';
import { addExpense, createHabit, createList, createWedding, go, quickAdd } from './helpers';

test.use({ locale: 'en-GB', timezoneId: 'Europe/London' });

test('cold start in airplane mode, create/edit in all four modules, settings persist', async ({ context, page }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(page.getByText('Offline setup finished')).toBeVisible();

  await context.setOffline(true);
  await page.close();
  const p = await context.newPage();
  await p.goto('./');
  await expect(p.getByRole('button', { name: 'Get started' })).toBeVisible();
  for (const m of ['Wedding Planner', 'Groceries']) await p.getByRole('button', { name: new RegExp(m) }).click();
  await p.getByRole('button', { name: 'Get started' }).click();
  await expect(p.getByText('You are offline')).toBeVisible();

  await createHabit(p, 'Stretch');
  await p.getByRole('button', { name: 'Mark Stretch done' }).click();
  await addExpense(p, '3.20', 'Bus fare');
  await createWedding(p, 'Civil ceremony');
  await createList(p, 'Tesco', 'United Kingdom ★', 'GBP');
  await quickAdd(p, 'courgette');
  await expect(p.getByRole('checkbox', { name: 'Courgette' })).toBeVisible();

  // edit: rename the habit
  await go(p, '#/habits');
  await p.getByRole('button', { name: /Stretch/ }).first().click();
  await p.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await p.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Stretch 10 min');
  await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click();

  await go(p, '#/settings');
  await p.getByRole('radio', { name: 'Dark' }).click();
  await expect(p.locator('html')).toHaveClass(/dark/);

  // restart offline
  await p.close();
  const q = await context.newPage();
  await q.goto('./#/habits');
  await expect(q.getByText('Stretch 10 min')).toBeVisible();
  await expect(q.getByRole('button', { name: 'Mark Stretch 10 min not done' })).toBeVisible();
  await expect(q.locator('html')).toHaveClass(/dark/);
  await go(q, '#/finance');
  await q.getByRole('tab', { name: /Transactions/ }).click();
  await expect(q.getByText('Bus fare')).toBeVisible();
  await expect(q.getByText('£3.20').first()).toBeVisible();
  await go(q, '#/wedding');
  await expect(q.getByText('Asha & Sam').first()).toBeVisible();
  await go(q, '#/grocery');
  await expect(q.getByText('Tesco')).toBeVisible();
});
