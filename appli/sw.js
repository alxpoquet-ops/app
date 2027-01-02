'use strict';
/* L'accueil s'ouvre tout de suite, depuis la mémoire, puis se compare au site : s'il a changé, la page se recharge aussitôt. */
const CACHE = 'applis-accueil';
const ICI = new URL('./', self.location).pathname;
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), page = new URL('index.html', self.location).href, r = await fetch(page, { cache: 'no-cache' });
  const html = await r.clone().text();
  await cache.put(page, r);
  await cache.addAll([...html.matchAll(/(?:src|href)="([\w/-]+\.(?:svg|webp|png|css|js))"/g)].map(m => new Request(new URL(m[1], page), { cache: 'no-cache' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(ICI) || u.pathname.endsWith('.json')) return;
  const cle = u.origin + u.pathname;
  const suite = (async () => {
    const cache = await caches.open(CACHE), garde = await cache.match(cle);
    const frais = fetch(cle, { cache: 'no-cache' }).then(async r => {
      if (!r.ok) return r;
      const neuf = await r.clone().arrayBuffer();
      await cache.put(cle, r.clone());
      if (garde && !pareil(neuf, await garde.clone().arrayBuffer())) for (const c of await self.clients.matchAll()) c.postMessage('neuf');
      return r;
    });
    return { garde, frais };
  })();
  e.respondWith(suite.then(({ garde, frais }) => garde ? garde.clone() : frais));
  e.waitUntil(suite.then(({ frais }) => frais).catch(() => {}));
});
function pareil(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.every((o, i) => o === y[i]);
}
