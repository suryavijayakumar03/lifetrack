import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { addExpense, createHabit, go, start } from './helpers';

test.use({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
const PASS = 'mango monsoon river 42';

test('encrypted backup restores into a fresh profile; wrong passphrase and corrupt files are safe', async ({ browser }, info) => {
  const a = await browser.newContext({ locale: 'en-IN' });
  const pa = await a.newPage();
  await start(pa);
  await createHabit(pa, 'Yoga');
  await addExpense(pa, '1,250.50', 'Sabzi mandi');
  await go(pa, '#/backup');
  await pa.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await pa.getByLabel('Confirm passphrase').fill(PASS);
  const [dl] = await Promise.all([pa.waitForEvent('download'), pa.getByRole('button', { name: 'Download backup' }).click()]);
  const file = info.outputPath('backup.ltbackup');
  await dl.saveAs(file);
  const raw = readFileSync(file, 'utf8');
  expect(raw).not.toContain('Sabzi');
  expect(JSON.parse(raw).format).toBe('lifetrack-backup');
  await a.close();

  const b = await browser.newContext({ locale: 'en-IN' });
  const pb = await b.newPage();
  await start(pb);
  await addExpense(pb, '99', 'Existing record');
  await go(pb, '#/backup');
  // corrupt file
  const bad = info.outputPath('bad.ltbackup');
  writeFileSync(bad, raw.slice(0, raw.length - 40) + 'AAAA"}');
  await pb.getByLabel('Backup file').setInputFiles(bad);
  await pb.getByLabel('Backup passphrase').fill(PASS);
  await pb.getByRole('button', { name: 'Unlock & preview' }).click();
  await expect(pb.getByText(/damaged|Wrong passphrase|not a LifeTrack/).first()).toBeVisible();
  // wrong passphrase
  await pb.getByLabel('Backup file').setInputFiles(file);
  await pb.getByLabel('Backup passphrase').fill('wrong passphrase!');
  await pb.getByRole('button', { name: 'Unlock & preview' }).click();
  await expect(pb.getByText('Wrong passphrase, or the file is damaged. Nothing was changed.')).toBeVisible();
  // correct
  await pb.getByLabel('Backup passphrase').fill(PASS);
  await pb.getByRole('button', { name: 'Unlock & preview' }).click();
  await expect(pb.getByText('Backup contents')).toBeVisible();
  await pb.getByRole('button', { name: 'Merge into this device' }).click();
  await expect(pb.getByText(/Restore complete/)).toBeVisible();
  // duplicate import is flagged and adds nothing
  await pb.getByLabel('Backup file').setInputFiles(file);
  await pb.getByLabel('Backup passphrase').fill(PASS);
  await pb.getByRole('button', { name: 'Unlock & preview' }).click();
  await expect(pb.getByText('This backup was already restored on this device')).toBeVisible();
  await pb.getByRole('button', { name: 'Merge into this device' }).click();
  await expect(pb.getByText('Restore complete — 0 records written.')).toBeVisible();

  await go(pb, '#/finance');
  await pb.getByRole('tab', { name: /Transactions/ }).click();
  await expect(pb.getByText('Sabzi mandi')).toBeVisible();
  await expect(pb.getByText('Existing record')).toBeVisible();
  await expect(pb.getByText('₹1,250.50').first()).toBeVisible();
  await go(pb, '#/habits');
  await expect(pb.getByText('Yoga')).toBeVisible();
  await b.close();
});
