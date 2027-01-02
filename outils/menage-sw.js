'use strict';
/* La page vient du réseau (donc toujours la dernière), ou de la mémoire s'il tarde. Le reste ne change pas sans changer de nom. */
const CACHE = 'menage-{modeles}', PAGE = new URL('./index.html', self.location).href, ICI = new URL('./', self.location).pathname, MODELES = new URL('../../applis-modeles/', self.location).pathname;
const FICHIERS = ['{fichiers}'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE); // l'essentiel est gardé dès la première ouverture ; les modèles au fur et à mesure
  await Promise.all(FICHIERS.map(async f => { const u = new URL(f, self.location).href; if (f === 'index.html' || !await cache.match(u)) await cache.add(f === 'index.html' ? new Request(u, { cache: 'no-cache' }) : u); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('menage-') && k !== CACHE) await caches.delete(k);
  const cache = await caches.open(CACHE), garder = new Set(FICHIERS.map(f => new URL(f, self.location).href));
  for (const r of await cache.keys()) if (r.url.includes('/assets/') && !garder.has(r.url)) await cache.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  const modele = u.pathname.startsWith(MODELES);
  if (q.method !== 'GET' || u.origin !== location.origin || !(modele || u.pathname.startsWith(ICI))) return;
  if (q.mode === 'navigate') {
    const reseau = fetch(PAGE, { cache: 'no-cache' }).then(async r => { if (r.ok) await (await caches.open(CACHE)).put(PAGE, r.clone()); return r; });
    e.waitUntil(reseau.catch(() => {}));
    e.respondWith((async () => {
      const garde = await (await caches.open(CACHE)).match(PAGE);
      if (!garde) return reseau;
      return Promise.race([reseau.then(r => r.ok ? r : garde, () => garde), new Promise(ok => setTimeout(ok, 1500, garde))]);
    })());
  } else if (modele || u.pathname.startsWith(ICI + 'assets/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE), garde = await cache.match(q);
      if (garde) return garde;
      const r = await fetch(q);
      if (r.ok) e.waitUntil(cache.put(q, r.clone()));
      return r;
    })());
  }
});
