/* Caché para uso sin conexión. Sube VERSION al publicar cambios. */
const VERSION = 'v1';
const CORE = ['./', 'index.html', 'app.js', 'core.js', 'pdf.min.js', 'pdf.worker.min.js', 'pdf-lib.min.js', 'forge.min.js',
  'tesseract/tesseract.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Gemini y fuentes externas: red directa
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok) c.put(e.request, r.clone());
    return r;
  }).catch(() => caches.match('index.html')));
});
