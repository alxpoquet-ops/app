'use strict';
/* Le service worker : il garde en mémoire la coquille de l'appli (page, styles, code, police, icônes) pour qu'elle
 * s'ouvre comme une vraie appli, même hors réseau, et sans redemander ces fichiers au site à chaque fois.
 * Il ne touche jamais à l'API (qui change tout le temps) ni au signal (qui doit rester frais). */
const CACHE = 'travaux-{v}';
const FICHIERS = '{d}';                                 // le dossier des fichiers de l'appli
const RACINE = new URL('./', self.location).href;       // l'adresse de la page elle-même

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); // on jette les anciennes versions
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                     // l'API passe en POST : on la laisse filer
  const u = new URL(req.url);
  if (u.origin !== location.origin) return;
  if (u.pathname.includes('/uploads/')) return;         // le signal : toujours pris au réseau
  const page = req.mode === 'navigate';
  const fichier = u.pathname.startsWith(FICHIERS);
  if (!page && !fichier) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (fichier) { const garde = await cache.match(req); if (garde) return garde; } // fichiers datés : la mémoire d'abord
    try {
      const r = await fetch(req);                        // la page : le réseau d'abord, pour rester à jour
      if (r.ok) cache.put(page ? RACINE : req, r.clone());
      return r;
    } catch {
      const garde = await cache.match(page ? RACINE : req); // plus de réseau : on ressort ce qu'on a
      if (garde) return garde;
      throw new Error('hors ligne');
    }
  })());
});
