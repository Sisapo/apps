/* Caché para uso sin conexión. Sube VERSION al publicar cambios. */
const VERSION = 'v8';
const CORE = ['./', 'index.html', 'app.js', 'core.js', 'docs.js', 'comic.js', 'pdf.min.js', 'pdf.worker.min.js', 'pdf-lib.min.js', 'forge.min.js',
  'tesseract/tesseract.min.js', 'lib/jszip.min.js', 'lib/purify.min.js', 'lib/marked.umd.js', 'lib/docx-preview.min.js', 'lib/xlsx.full.min.js',
  'lib/pptx-preview.umd.js', 'libarchive/libarchive.js', 'libarchive/worker-bundle.js', 'libarchive/libarchive.wasm',
  'convert.js', 'calc.js', 'office.js', 'pdfedit.js', 'reflow.js', 'agl.json', 'lib/fontkit.umd.min.js', 'sync.js', 'lib/html2canvas.min.js', 'lib/hyperformula.full.min.js', 'lib/hf-esES.js', 'lib/docx.iife.js', 'lib/mammoth.browser.min.js', 'lib/pptxgen.bundle.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== 'kpdf-shared').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // «Compartir con…» desde otras apps (Android)
  if (e.request.method === 'POST' && u.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData(); const f = fd.get('file');
        if (f) { const c = await caches.open('kpdf-shared'); await c.put('shared-file', new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'compartido') } })); }
      } catch (err) {}
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Gemini: red directa
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok) c.put(e.request, r.clone());
    return r;
  }).catch(() => caches.match('index.html')));
});
