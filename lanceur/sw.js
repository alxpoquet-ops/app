/* Service worker du lanceur.
 * But : à chaque ouverture, montrer la dernière version si le réseau répond,
 * et rester ouvrable hors ligne. Changer VERSION à chaque modification des fichiers. */
const VERSION = "lanceur-v1";
const COQUILLE = ["./", "index.html", "manifeste.webmanifest", "icone.svg", "icone-192.png", "icone-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => { if (e.data === "saute") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // on ne touche pas aux autres sites (apps liées)

  // Réseau d'abord : l'ouverture montre toujours la dernière version quand il y a du réseau.
  e.respondWith(
    fetch(req)
      .then((rep) => {
        if (rep && rep.ok) { const copie = rep.clone(); caches.open(VERSION).then((c) => c.put(req, copie)); }
        return rep;
      })
      .catch(() => caches.match(req).then((c) => c || caches.match("index.html")))
  );
});
