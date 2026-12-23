// Garde l'appli ouvrable sans réseau et affiche les notifications.
const CACHE = 'calecon-2';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icone-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const garder = (r, cle) => { if (r.ok) { const copie = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(cle, copie))); } return r; };
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => garder(r, '/')).catch(() => caches.match('/')));
  } else if (/^\/(assets|modeles)\//.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((x) => garder(x, e.request))));
  }
});
self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json(); } catch { /* message vide */ }
  e.waitUntil(self.registration.showNotification(n.titre || 'Caleçon & Balai', {
    body: n.corps || '', tag: n.tag, renotify: !!n.tag, icon: '/icone-192.png', badge: '/badge.png', data: { url: n.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (l) => {
    if (!l[0]) return self.clients.openWindow(url);
    await l[0].focus();
    return l[0].navigate(url).catch(() => undefined);
  }));
});
