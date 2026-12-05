/* LifeTrack widget support, imported into the generated service worker (workbox importScripts).
 * Renders Windows 11 Widgets Board widgets (Microsoft Edge PWA widgets) from the snapshot the app
 * stores in Cache Storage. No network requests leave this origin. Browsers without `self.widgets`
 * ignore everything here except the local widget-data.json response. */
(() => {
  const CACHE = 'lifetrack-widgets';
  const DATA_URL = new URL('widget-data.json', self.registration.scope).href;
  const EMPTY = { updatedAt: '', habits: { done: 0, due: 0, summary: 'Open LifeTrack once to load your habits.', items: [] }, budget: { summary: 'Open LifeTrack once to load your budget.', items: [] }, shagunSoon: 0 };

  async function readData() {
    try {
      const c = await caches.open(CACHE);
      const r = await c.match(DATA_URL);
      if (r) return await r.text();
    } catch {
      /* fall through */
    }
    return JSON.stringify(EMPTY);
  }

  self.addEventListener('fetch', (event) => {
    if (event.request.url === DATA_URL) event.respondWith(readData().then((t) => new Response(t, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })));
  });

  async function render(widget) {
    if (!self.widgets || !widget || !widget.definition) return;
    const def = widget.definition;
    const tplUrl = new URL(def.msAcTemplate || def.ms_ac_template || def.template, self.registration.scope).href;
    const template = await (await caches.match(tplUrl) || await fetch(tplUrl)).text();
    const data = await readData();
    await self.widgets.updateByTag(def.tag, { template, data });
  }

  async function renderAll() {
    if (!self.widgets) return;
    for (const tag of ['habits-today', 'budget-status']) {
      try {
        const w = await self.widgets.getByTag(tag);
        if (w && w.instances && w.instances.length) await render(w);
      } catch {
        /* widget host unavailable */
      }
    }
  }

  self.addEventListener('widgetinstall', (e) => e.waitUntil(render(e.widget)));
  self.addEventListener('widgetresume', (e) => e.waitUntil(render(e.widget)));
  self.addEventListener('widgetclick', (e) => {
    const target = e.action === 'open-budget' ? '#/finance' : '#/today';
    e.waitUntil(self.clients.openWindow(new URL(target, self.registration.scope).href));
  });
  self.addEventListener('activate', (e) => e.waitUntil(renderAll()));
  self.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'widgets:refresh') e.waitUntil(renderAll());
  });
})();
