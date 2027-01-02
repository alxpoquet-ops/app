'use strict';
/* L'accueil s'ouvre tout de suite, depuis la mémoire, pendant qu'on regarde sur le site. S'il a changé, la page,
 * qui pose la question dès qu'elle est prête, se recharge aussitôt. */
const CACHE = 'applis-accueil', PAGE = new URL('index.html', self.location).href;
let change = Promise.resolve(false);

self.addEventListener('install', e => e.waitUntil((async () => {
  const r = await fetch(PAGE, { cache: 'no-cache' });
  if (r.ok) await (await caches.open(CACHE)).put(PAGE, r);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  const suite = (async () => {
    const cache = await caches.open(CACHE), garde = await cache.match(PAGE), avant = garde && await garde.clone().text();
    const frais = fetch(PAGE, { cache: 'no-cache' });
    const neuf = frais.then(async r => {
      if (!r.ok) return false;
      const texte = await r.clone().text();
      if (texte === avant) return false;
      await cache.put(PAGE, r.clone());
      return !!garde;
    }).catch(() => false);
    return { garde, frais, neuf };
  })();
  change = suite.then(s => s.neuf);
  e.waitUntil(change);
  e.respondWith(suite.then(s => s.garde ?? s.frais.then(r => r.clone())));
});
self.addEventListener('message', e => { if (e.data === 'neuf ?') e.waitUntil(change.then(oui => { if (oui) { change = Promise.resolve(false); e.source.postMessage('neuf'); } })); });
