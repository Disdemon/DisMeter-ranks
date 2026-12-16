// The site's service worker. It sits beside index.html (a worker only sees the pages under it) but answers only
// requests under assets/: pages, feeds and combat logs always go to the network as before.
// Game pictures and fonts: answered from the browser's cache at once, and refreshed behind it (stale-while-revalidate),
// so the 2,800 icons and portraits load instantly on a second visit. Scripts and styles: the network first, the cache
// only when offline, so a new version of the site is always what runs.
const PICS = "dm-pics-v1", CODE = "dm-code-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (![PICS, CODE].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (/\/assets\/(game|fonts|brand)\//.test(url.pathname)) e.respondWith(stale(req, e));
  else if (/\/assets\/[^/]+\.(js|css)$/.test(url.pathname)) e.respondWith(fresh(req));
});
async function stale(req, e) {
  const cache = await caches.open(PICS), hit = await cache.match(req);
  const net = fetch(req).then((r) => { if (r.ok) cache.put(req, r.clone()); return r; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}
async function fresh(req) {
  const cache = await caches.open(CODE);
  try { const r = await fetch(req); if (r.ok) cache.put(req, r.clone()); return r; }
  catch (err) { const hit = await cache.match(req); if (hit) return hit; throw err; }
}
// a boss alarm's notification (assets/alarms.js): clicking it brings a DisMeter tab forward, else opens one
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "#/field", self.registration.scope).href;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const t of tabs) if (t.url.startsWith(self.registration.scope)) { await t.focus(); if ("navigate" in t) t.navigate(url).catch(() => {}); return; }
    await self.clients.openWindow(url);
  })());
});
