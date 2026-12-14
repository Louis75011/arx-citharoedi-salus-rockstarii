/*
 * Service worker de Arx Citharoedi : Salus Rockstarii.
 * Coquille locale mise en cache à l'installation, la page demandée au réseau d'abord (nouvelle version dès
 * qu'elle existe), le reste servi depuis le cache. Pour forcer une mise à jour, changer VERSION.
 */
const VERSION = 'v1.2.0';
const CACHE = `arx-citharoedi-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/socle.js',
  'js/tactile.js',
  'js/donnees.js',
  'js/sauvegarde.js',
  'js/audio.js',
  'js/entrees.js',
  'js/moteur.js',
  'js/ennemis.js',
  'js/bastion.js',
  'js/camera.js',
  'js/rendu.js',
  'js/interface.js',
  'js/jeu.js',
  'js/extras.js',
  'manifest.webmanifest',
  'icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); return res; })
        .catch(() => caches.match('index.html'))
    );
    return;
  }
  // network first for every file (a new version shows at once), the cache only when offline
  event.respondWith(
    fetch(req)
      .then((res) => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req))
  );
});
