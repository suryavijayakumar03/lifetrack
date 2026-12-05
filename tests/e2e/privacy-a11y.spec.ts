import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { activate, addExpense, createHabit, createList, createWedding, go, quickAdd, start } from './helpers';

test('workflows make no third-party requests and send no records', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const requests: { url: string; body: string | null }[] = [];
  page.on('request', (r) => requests.push({ url: r.url(), body: r.postData() }));
  await start(page);
  await createHabit(page, 'SecretHabitName');
  await addExpense(page, '42', 'SecretPayee');
  await activate(page, 'Groceries');
  await createList(page, 'SecretList', 'India ★', 'INR');
  await quickAdd(page, 'aloo');
  const external = requests.filter((r) => !r.url.startsWith(origin) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
  expect(external).toEqual([]);
  expect(requests.filter((r) => r.body && /Secret/.test(r.body))).toEqual([]);
  expect(requests.every((r) => !/Secret/.test(r.url))).toBe(true);
});

test('no serious accessibility violations on main screens', async ({ page }) => {
  await start(page, ['Habits', 'Finance', 'Wedding Planner', 'Groceries']);
  await createHabit(page, 'Walk');
  await createWedding(page);
  await createList(page, 'Weekly', 'India ★', 'INR');
  for (const h of ['#/', '#/habits', '#/finance', '#/wedding', '#/grocery', '#/library', '#/settings', '#/backup', '#/install', '#/timeline', '#/shagun', '#/family', '#/today']) {
    await go(page, h);
    await page.waitForTimeout(300);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${h} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
});

test('keyboard: skip link and quick-add with arrow keys', async ({ page }) => {
  await start(page, ['Groceries']);
  await createList(page, 'Keys', 'United Kingdom ★', 'GBP');
  const input = page.getByLabel('Add an item');
  await input.fill('bis');
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.getByRole('checkbox').first()).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
});
