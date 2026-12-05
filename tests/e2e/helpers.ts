import { expect, type Page } from '@playwright/test';

export async function start(page: Page, modules: string[] = ['Habits', 'Finance']) {
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  // Habits + Finance are preselected; toggle others as requested
  for (const m of ['Wedding Planner', 'Groceries']) if (modules.includes(m)) await page.getByRole('button', { name: new RegExp(m) }).click();
  for (const m of ['Habits', 'Finance']) if (!modules.includes(m)) await page.getByRole('button', { name: new RegExp('^' + m) }).click();
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
}

export async function go(page: Page, hash: string) {
  await page.evaluate((h) => (location.hash = h), hash);
}

export async function createHabit(page: Page, name: string, opts: { numeric?: { target: string; unit: string } } = {}) {
  await go(page, '#/habits');
  await page.getByRole('button', { name: 'New habit' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Name', { exact: true }).fill(name);
  if (opts.numeric) {
    await dlg.getByRole('radio', { name: 'Number' }).click();
    await dlg.getByLabel('Daily target').fill(opts.numeric.target);
    await dlg.getByLabel('Unit').fill(opts.numeric.unit);
  }
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
}

export async function addExpense(page: Page, amount: string, payee: string) {
  await go(page, '#/finance');
  await page.getByRole('button', { name: 'Add transaction' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Amount/).fill(amount);
  await dlg.getByLabel('Payee / description').fill(payee);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
}

export async function activate(page: Page, name: string) {
  await go(page, '#/library');
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name }) });
  await card.getByRole('button', { name: /Activate|Re-enable/ }).click();
  await expect(card.getByText('Active', { exact: true })).toBeVisible();
}

export async function createWedding(page: Page, template = 'Hindu multi-day wedding') {
  await go(page, '#/wedding');
  await page.getByLabel('Name', { exact: true }).fill('Asha & Sam');
  await page.getByLabel('Main wedding date').fill('2027-02-14');
  await page.getByRole('radio', { name: new RegExp(template) }).check();
  await page.getByRole('button', { name: 'Create plan' }).click();
  await expect(page.getByRole('tab', { name: /Overview/ })).toBeVisible();
}

export async function createList(page: Page, name: string, region: string, currency: string) {
  await go(page, '#/grocery');
  await page.getByRole('button', { name: 'New list' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Name', { exact: true }).fill(name);
  await dlg.getByLabel('Shopping region').selectOption({ label: region });
  await dlg.getByLabel('Currency').selectOption(currency);
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

export async function quickAdd(page: Page, text: string, pick?: RegExp) {
  const input = page.getByLabel('Add an item');
  await input.fill(text);
  if (pick) await page.getByRole('option', { name: pick }).first().click();
  else await input.press('Enter');
}
