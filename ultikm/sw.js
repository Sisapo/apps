/* Service worker: la app funciona sin cobertura una vez abierta con conexión.
   Cambia VERSION en cada publicación para que los dispositivos reciban la nueva versión. */
const VERSION = 'ultikm-1.0.0'; // las cachés de esta app empiezan por «ultikm-»; las de otras apps del sitio no se tocan
const SHELL = ['./', './index.html', './manifest.webmanifest', './legal-datos.js',
  './privacidad.html', './aviso-legal.html', './condiciones.html', './licencias.html',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png',
  './vendor/zxing/index.min.js', './vendor/tesseract/tesseract.min.js', './vendor/tesseract/worker.min.js',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css',
  './vendor/fonts/archivo-latin-wdth-normal.woff2', './vendor/fonts/archivo-latin-ext-wdth-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ultikm-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Solo se guardan los ficheros propios de la app. Mapas, búsquedas y Google nunca pasan por la caché.
  if (url.origin !== location.origin || url.pathname.endsWith('/config.json')) return;
  e.respondWith(fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; })
    .catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
