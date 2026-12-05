import { test, expect } from '@playwright/test';

test('installable manifest, service worker and CSP', async ({ page, request }) => {
  const res = await page.goto('./');
  expect(res?.ok()).toBe(true);
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(new URL(manifestHref!, page.url()).toString())).json();
  expect(manifest.name).toBe('LifeTrack');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()))).toBe(true);
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
});
