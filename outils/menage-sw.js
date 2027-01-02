'use strict';
/* La page vient du réseau (donc toujours la dernière), ou de la mémoire s'il tarde. Le reste ne change pas sans changer de nom.
 * Les modèles 3D arrivent par paquets : le premier demandé fait venir tout son paquet, qui reste ensuite dans le téléphone. */
const CACHE = 'menage', FICHIERS = ['{fichiers}'], PAQUETS = ['{paquets}'], OU = { '{ou}': 0 };
const ici = f => new URL(f, self.location).href, PAGE = ici('index.html'), ASSETS = new URL('assets/', self.location).pathname, MODELES = new URL('../../applis-modeles/', self.location).pathname;
const cle = f => self.location.origin + MODELES + f + '?' + PAQUETS[OU[f]];
const attendre = ms => new Promise(ok => setTimeout(ok, ms));

/* Le site demande parfois de ralentir (429) : on patiente et on redemande. */
async function prendre(u, options) {
  for (let n = 0; ; n++) {
    const r = await fetch(u, options).catch(e => { if (n >= 3) throw e; });
    if (r && (r.ok || n >= 5 || (r.status !== 429 && r.status < 500))) return r;
    await attendre(700 * 2 ** n);
  }
}
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FICHIERS.map(async f => {
    const u = ici(f);
    if (u !== PAGE && await cache.match(u)) return;
    const r = await prendre(u, u === PAGE ? { cache: 'no-cache' } : undefined);
    if (!r.ok) throw new Error(f);
    await cache.put(u, r);
  }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim();
  const cache = await caches.open(CACHE), garder = new Set([...FICHIERS.map(ici), ...Object.keys(OU).map(cle)]);
  for (const r of await cache.keys()) if (!garder.has(r.url)) await cache.delete(r);
})()));

const enRoute = {};
function paquet(nom) {
  return enRoute[nom] ??= (async () => {
    const r = await prendre(MODELES + nom);
    if (!r.ok) throw new Error(nom + ' ' + r.status);
    const o = await r.arrayBuffer(), t = new DataView(o).getUint32(0, true), liste = JSON.parse(new TextDecoder().decode(new Uint8Array(o, 4, t))), sortis = {};
    let d = 4 + t;
    for (const [f, n] of liste) { sortis[f] = o.slice(d, d + n); d += n; }
    const cache = await caches.open(CACHE);
    await Promise.all(liste.map(([f]) => cache.put(cle(f), reponse(f, sortis[f]))));
    return sortis;
  })().finally(() => setTimeout(() => delete enRoute[nom], 2000));
}
const reponse = (f, o) => new Response(o, { headers: { 'Content-Type': f.endsWith('.webp') ? 'image/webp' : 'model/gltf-binary', 'Content-Length': o.byteLength } });

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== location.origin) return;
  if (q.mode === 'navigate') {
    const reseau = fetch(PAGE, { cache: 'no-cache' }).then(async r => { if (r.ok) await (await caches.open(CACHE)).put(PAGE, r.clone()); return r; });
    e.waitUntil(reseau.catch(() => {}));
    e.respondWith((async () => {
      const garde = await (await caches.open(CACHE)).match(PAGE);
      if (!garde) return reseau;
      return Promise.race([reseau.then(r => r.ok ? r : garde, () => garde), attendre(1500).then(() => garde)]);
    })());
  } else if (u.pathname.startsWith(MODELES)) {
    const f = decodeURIComponent(u.pathname.slice(MODELES.length));
    if (!(f in OU)) return;
    e.respondWith((async () => await (await caches.open(CACHE)).match(cle(f)) ?? reponse(f, (await paquet(PAQUETS[OU[f]]))[f].slice(0)))());
  } else if (u.pathname.startsWith(ASSETS)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE), garde = await cache.match(u.href);
      if (garde) return garde;
      const r = await prendre(u.href);
      if (r.ok) e.waitUntil(cache.put(u.href, r.clone()));
      return r;
    })());
  }
});
