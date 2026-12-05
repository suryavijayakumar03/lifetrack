import { beforeEach, describe, expect, it } from 'vitest';
import { db, LifeTrackDB, setDB } from '../../src/db/db';
import { deleteModuleData, getModules, moduleRecordCounts, moveModule, setModuleStatus, savePrefs, getPrefs } from '../../src/app/store';
import { SimulatedStoreProvider, FreeEditionProvider, OFFLINE_GRACE_DAYS } from '../../src/platform/entitlements';
import { detectOS, detectBrowser } from '../../src/platform/platform';

beforeEach(async () => {
  setDB(new LifeTrackDB('test-' + Math.random()));
  await db.open();
});

describe('module activation', () => {
  it('activates now, adds later, and hiding preserves data', async () => {
    await setModuleStatus('habits', 'active');
    await setModuleStatus('finance', 'active');
    await db.habits.add({ id: 'h', name: 'x', kind: 'check', target: 1, startDate: '2026-01-01', schedules: [], color: '', order: 1, createdAt: '' });
    await db.accounts.add({ id: 'a', name: 'x', type: 'cash', currency: 'USD', openingMinor: 0, order: 0, createdAt: '' });
    await setModuleStatus('wedding', 'active');
    await setModuleStatus('grocery', 'active');
    let mods = await getModules();
    expect(mods.map((m) => m.id)).toEqual(['habits', 'finance', 'wedding', 'grocery']);
    await setModuleStatus('finance', 'hidden');
    expect(await db.accounts.count()).toBe(1);
    await setModuleStatus('finance', 'active');
    expect(await db.accounts.count()).toBe(1);
    await moveModule('grocery', -1);
    mods = await getModules();
    expect(mods.map((m) => m.id)).toEqual(['habits', 'finance', 'grocery', 'wedding']);
    expect(await moduleRecordCounts('habits')).toMatchObject({ habits: 1 });
    await deleteModuleData('habits');
    expect(await db.habits.count()).toBe(0);
    expect((await getModules()).find((m) => m.id === 'habits')?.status).toBe('active'); // deleting data ≠ deactivating
    expect(await db.accounts.count()).toBe(1);
  });
  it('persists preferences independently', async () => {
    await savePrefs({ language: 'en', country: 'AE', currency: 'INR', timeZone: 'Asia/Tokyo', weekStart: 6 });
    const p = await getPrefs();
    expect(p).toMatchObject({ country: 'AE', currency: 'INR', timeZone: 'Asia/Tokyo', weekStart: 6 });
  });
});

describe('entitlements', () => {
  it('free edition grants every module', async () => {
    expect((await new FreeEditionProvider().getAccess('wedding')).status).toBe('granted');
  });
  it('simulated store covers pending, cancelled, granted, refund and offline rules', async () => {
    let now = new Date('2026-12-01T00:00:00Z');
    const s = new SimulatedStoreProvider(() => now);
    s.next = 'cancelled';
    expect(await s.purchase('finance')).toBe('cancelled');
    expect((await s.getAccess('finance')).status).toBe('not_owned');
    s.next = 'pending';
    expect(await s.purchase('finance')).toBe('pending');
    expect(s.isAcknowledged('finance')).toBe(false);
    s.storeEvent('finance', 'purchased');
    expect((await s.getAccess('finance')).status).toBe('granted');
    expect(s.isAcknowledged('finance')).toBe(true);
    s.online = false;
    expect(await s.purchase('wedding')).toBe('offline');
    now = new Date(now.getTime() + (OFFLINE_GRACE_DAYS - 1) * 86_400_000);
    expect((await s.getAccess('finance')).status).toBe('granted');
    now = new Date(now.getTime() + 5 * 86_400_000);
    expect((await s.getAccess('finance')).status).toBe('pending');
    s.online = true;
    s.storeEvent('finance', 'refunded');
    expect((await s.getAccess('finance')).status).toBe('revoked');
    s.storeEvent('finance', 'purchased');
    s.clearLocalCache();
    expect((await s.restore()).find((a) => a.module === 'finance')?.status).toBe('granted');
  });
});

describe('platform detection', () => {
  it('detects platforms for install instructions', () => {
    expect(detectOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Safari/604.1')).toBe('ios');
    expect(detectOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', 'MacIntel', 5)).toBe('ipados');
    expect(detectOS('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile')).toBe('android');
    expect(detectOS('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(detectBrowser('Mozilla/5.0 Chrome/140 Safari/537.36 Edg/140')).toBe('edge');
    expect(detectBrowser('Mozilla/5.0 (Linux; Android 15) SamsungBrowser/27 Chrome/130')).toBe('samsung');
    expect(detectBrowser('Mozilla/5.0 (iPhone) Version/18 Mobile Safari/604.1')).toBe('safari');
  });
});
