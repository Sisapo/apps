{
'use strict';
const $ = id => document.getElementById(id);
const C = window.PDFCore;
pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
const MM = 72 / 25.4;

const S = { bytes: null, name: '', pdf: null, pages: [], scale: 1, fit: true, history: [], sigs: [], tool: null,
  p12: null, p12bytes: null, sigPng: null, ocr: {}, texts: {}, editMode: false, cur: 0, caps: {}, renderGen: 0 };

/* ---------- utilidades de interfaz ---------- */
function status(t, kind) { const f = $('status'); f.textContent = t; f.className = kind === 'err' ? 'err' : kind === 'ok' ? 'okk' : ''; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function ask(title, bodyNode, okText = 'Aceptar', noText = 'Cancelar') {
  return new Promise(res => {
    $('dlgT').textContent = title; const b = $('dlgB'); b.innerHTML = '';
    if (typeof bodyNode === 'string') { const p = document.createElement('p'); p.textContent = bodyNode; b.appendChild(p); } else b.appendChild(bodyNode);
    $('dlgYes').textContent = okText; $('dlgNo').textContent = noText; $('dlgNo').classList.toggle('hide', !noText);
    $('dlg').classList.add('open');
    const done = v => { $('dlg').classList.remove('open'); $('dlgYes').onclick = $('dlgNo').onclick = null; res(v); };
    $('dlgYes').onclick = () => done(true); $('dlgNo').onclick = () => done(false);
    setTimeout(() => $('dlgYes').focus(), 30);
  });
}
const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result)); r.onerror = () => rej(r.error); r.readAsArrayBuffer(f); });
function pdfDate(s) { const m = /D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4] || '00'}:${m[5] || '00'}` : ''; }
function fmtDate(d) { return d ? d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : ''; }

/* ---------- app instalable ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('bInstall').classList.remove('hide'); });
$('bInstall').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('bInstall').classList.add('hide'); };
window.addEventListener('appinstalled', () => status('App instalada.', 'ok'));
const canShareFiles = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] }));
if (canShareFiles) $('bShare').classList.remove('hide');
const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
$('tKey').value = LS.get('kpdf-gkey') || ''; $('tModel').value = LS.get('kpdf-gmodel') || $('tModel').value;
$('sEngine').value = LS.get('kpdf-engine') || 'local';
$('sEngine').onchange = () => { LS.set('kpdf-engine', $('sEngine').value); if ($('sEngine').value === 'gemini' && !gKey()) status('Añade tu clave de Gemini en «Ajustes de Gemini».', 'err'); };
$('bKeySave').onclick = () => { LS.set('kpdf-gkey', $('tKey').value.trim()); LS.set('kpdf-gmodel', $('tModel').value.trim()); status('Clave guardada en este dispositivo.', 'ok'); };
$('bKeyDel').onclick = () => { LS.set('kpdf-gkey', null); $('tKey').value = ''; status('Clave borrada.'); };
const gKey = () => $('tKey').value.trim();
async function blobB64(b) { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
async function gemini(contents) {
  if (!navigator.onLine) throw new Error('Sin conexión a internet.');
  const key = gKey(); if (!key) throw new Error('Falta la clave de Gemini (pestaña «OCR e IA» → Ajustes).');
  const model = ($('tModel').value.trim() || 'gemini-3.6-flash');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
  const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map(p => p.text || '').join('').trim() || '(sin respuesta)';
}
let tWorker = null;
async function tesseract() {
  if (tWorker) return tWorker;
  $('ocrState').textContent = 'Cargando el motor OCR local…';
  tWorker = await Tesseract.createWorker(['spa', 'eng'], 1, { workerPath: 'tesseract/worker.min.js', corePath: 'tesseract/core', langPath: 'tesseract/lang', gzip: true,
    logger: m => { if (m.status && m.progress != null) $('ocrState').textContent = traducir(m.status) + ' ' + Math.round(m.progress * 100) + ' %'; } });
  return tWorker;
}
function traducir(s) { return ({ 'loading tesseract core': 'Cargando motor', 'initializing tesseract': 'Iniciando', 'loading language traineddata': 'Cargando idiomas', 'initializing api': 'Preparando', 'recognizing text': 'Reconociendo texto' })[s] || s; }

/* ---------- abrir ---------- */
$('bOpen').onclick = $('bOpen2').onclick = () => $('fOpen').click();
$('fOpen').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); };
const drop = $('viewer');
drop.addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('hot'); });
drop.addEventListener('dragleave', () => $('drop').classList.remove('hot'));
drop.addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('hot'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

function setMode(m, kind) {
  S.mode = m; document.body.classList.remove('is-home');
  document.body.classList.toggle('mode-doc', m === 'doc');
  document.body.classList.toggle('is-docx', kind === 'docx');
  $('pages').classList.toggle('hide', m === 'doc' || $('cPdfText').checked);
  $('docview').classList.toggle('hide', !(m === 'doc' || $('cPdfText').checked));
  const active = document.querySelector('#tabs button.on');
  if (m === 'doc' && active && active.classList.contains('pdf-only')) selectTab('lectura');
}
async function openFile(f) {
  if (window.ComicViewer && (ComicViewer.isComic(f) || (/\.(zip|rar|7z)$/i.test(f.name)))) {
    try { $('fname').textContent = f.name; S.file = f; await ComicViewer.open(f, t => status(t)); status('Cómic abierto. Toca los lados para pasar página; el centro muestra u oculta los controles.', 'ok'); }
    catch (e) { console.error(e); status('No se pudo abrir el cómic: ' + e.message, 'err'); }
    return;
  }
  if (window.DocViewer && DocViewer.kindOf(f) && !/\.pdf$/i.test(f.name)) return openDoc(f);
  try {
    status('Abriendo ' + f.name + '…');
    let bytes = await readFile(f);
    let name = f.name;
    if (/^image\//.test(f.type) || /\.(png|jpe?g)$/i.test(f.name)) {
      const doc = await PDFLib.PDFDocument.create();
      const st = { doc };
      await C.insertImagePage(st, -1, bytes, /png$/i.test(f.type) || /\.png$/i.test(f.name));
      bytes = await doc.save({ useObjectStreams: false });
      name = f.name.replace(/\.(png|jpe?g)$/i, '') + '.pdf';
    }
    if (C.latin1(bytes, 0, 1024).indexOf('%PDF') < 0) throw new Error('El archivo no es un PDF válido.');
    S.history = []; S.ocr = {}; S.texts = {}; S.name = name; S.file = f; S.docText = '';
    $('cPdfText').checked = false; setMode('pdf');
    $('fname').textContent = name;
    await load(bytes, false);
    status('Documento abierto: ' + S.pdf.numPages + ' páginas.', 'ok');
    $('docInfo').textContent = 'PDF · ' + S.pdf.numPages + ' páginas' + (S.sigs.length ? ' · ' + S.sigs.length + ' firma(s)' : '');
  } catch (e) { console.error(e); status(msgErr(e), 'err'); }
}
function msgErr(e) {
  const m = (e && e.message) || String(e);
  if (/password|Password|cifrado|encrypt/i.test(m)) return 'El PDF está protegido con contraseña. Quita la protección antes de editarlo o firmarlo.';
  return 'Error: ' + m;
}

async function load(bytes, keepScroll) {
  const top = $('viewer').scrollTop;
  S.bytes = bytes;
  if (S.pdf) { try { S.pdf.destroy(); } catch (e) {} }
  S.pdf = await pdfjsLib.getDocument({ data: bytes.slice(), cMapUrl: 'cmaps/', cMapPacked: true, standardFontDataUrl: 'standard_fonts/',
    useWorkerFetch: false, CMapReaderFactory: PackCMaps, StandardFontDataFactory: PackFonts }).promise;
  $('empty').classList.add('hide');
  $('bSave').disabled = false; $('bShare').disabled = false; $('bUndo').disabled = !S.history.length;
  await buildPages();
  if (keepScroll) $('viewer').scrollTop = top;
  refreshSigs(); renderPageList(); loadForm();
}

/* ---------- documentos no PDF y modo lectura ---------- */
S.zoom = 1;
if (window.innerWidth < 700) $('cReflow').checked = true;
async function openDoc(f, keepZoom) {
  try {
    status('Abriendo ' + f.name + '…');
    if (S.pdf) { try { S.pdf.destroy(); } catch (e) {} S.pdf = null; }
    $('pages').innerHTML = ''; S.pages = []; S.bytes = null; S.file = f; S.name = f.name; S.ocr = {}; S.texts = {};
    $('empty').classList.add('hide'); $('fname').textContent = f.name;
    const kind = DocViewer.kindOf(f);
    setMode('doc', kind);
    if (!keepZoom) S.zoom = 1; applyZoom();
    const info = await DocViewer.open(f, $('docInner'), { reflow: $('cReflow').checked });
    S.docText = info.sheetsText || info.text || '';
    $('bShare').disabled = false;
    const unit = { docx: 'páginas', sheet: 'hojas', csv: 'hojas', pptx: 'diapositivas', odf: 'diapositivas', epub: 'capítulos' }[kind];
    $('docInfo').textContent = info.label + (info.parts && unit ? ' · ' + info.parts + ' ' + unit : '') + (info.note ? ' · ' + info.note : '');
    if (kind === 'docx' && !keepZoom) fitDoc();
    $('viewer').scrollTop = 0;
    status(info.note || (info.label + ' abierto.'), 'ok');
  } catch (e) { console.error(e); status('No se pudo abrir: ' + e.message, 'err'); }
}
function applyZoom() { $('docInner').style.zoom = S.zoom; $('zoomVal').textContent = Math.round(S.zoom * 100) + ' %'; }
function fitDoc() {
  const sec = $('docInner').querySelector('section.docx, .pptxbox > div');
  if (!sec) { S.zoom = 1; return applyZoom(); }
  const w = sec.offsetWidth; const avail = $('viewer').clientWidth - 36;
  S.zoom = Math.max(0.3, Math.min(1.5, avail / w)); applyZoom();
}
function docZoom(f) {
  if (S.mode === 'doc' || $('cPdfText').checked) { S.zoom = Math.max(0.4, Math.min(3, Math.round(S.zoom * f * 100) / 100)); applyZoom(); return true; }
  return false;
}
$('bTxtPlus').onclick = () => { if (!docZoom(1.15) && S.pdf) $('bZoomIn').click(); };
$('bTxtMinus').onclick = () => { if (!docZoom(1 / 1.15) && S.pdf) $('bZoomOut').click(); };
$('bTxtFit').onclick = () => { if (S.mode === 'doc') fitDoc(); else if (S.pdf) { S.fit = true; S.zoom = 1; applyZoom(); buildPages(); } };
$('themes').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('docview').dataset.th = b.dataset.th; [...$('themes').children].forEach(x => x.classList.toggle('on', x === b)); LS.set('kpdf-theme', b.dataset.th); };
{ const th = LS.get('kpdf-theme'); if (th) { $('docview').dataset.th = th; [...$('themes').children].forEach(x => x.classList.toggle('on', x.dataset.th === th)); } }
$('cReflow').onchange = () => { if (S.mode === 'doc' && S.file) openDoc(S.file, true); };
$('cPdfText').onchange = async () => {
  if (!S.pdf) { $('cPdfText').checked = false; return; }
  setMode('pdf');
  if (!$('cPdfText').checked) return;
  const host = $('docInner'); host.innerHTML = ''; status('Preparando vista de texto…');
  const art = document.createElement('article'); art.className = 'reader'; host.appendChild(art);
  for (let i = 0; i < S.pdf.numPages; i++) {
    let t = S.ocr[i];
    if (!t) { const tc = await (await S.pdf.getPage(i + 1)).getTextContent(); t = tc.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(''); S.texts[i] = t; }
    const h = document.createElement('h3'); h.textContent = 'Página ' + (i + 1); art.appendChild(h);
    const paras = (t || '').replace(/([^.:;!?])\n(?=[a-záéíóúñ0-9(])/g, '$1 ').split(/\n{1,}/).filter(s => s.trim());
    if (!paras.length) { const p = document.createElement('p'); p.textContent = '(Página sin texto: posiblemente escaneada. Usa «OCR e IA».)'; p.style.opacity = .6; art.appendChild(p); }
    paras.forEach(s => { const p = document.createElement('p'); p.textContent = s.trim(); art.appendChild(p); });
  }
  status('Vista de texto lista. Ajusta el tamaño con A− / A+.', 'ok');
};
// búsqueda
let fHits = [], hi = -1;
function clearHits() { for (const m of document.querySelectorAll('#docInner mark.hit')) { const t = document.createTextNode(m.textContent); m.replaceWith(t); t.parentNode.normalize(); } fHits = []; hi = -1; }
function find(q) {
  clearHits(); if (!q) { $('findInfo').textContent = ''; return; }
  const root = $('docInner'); const ql = q.toLocaleLowerCase('es');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.toLocaleLowerCase('es').includes(ql) ? 1 : 2 });
  const nodes = []; while (walker.nextNode() && nodes.length < 3000) nodes.push(walker.currentNode);
  for (const n of nodes) {
    let node = n;
    while (node && fHits.length < 3000) {
      const k = node.nodeValue.toLocaleLowerCase('es').indexOf(ql); if (k < 0) break;
      const rest = node.splitText(k); node = rest.splitText(q.length);
      const m = document.createElement('mark'); m.className = 'hit'; m.textContent = rest.nodeValue; rest.replaceWith(m); fHits.push(m);
    }
  }
  $('findInfo').textContent = fHits.length ? fHits.length + ' resultado(s)' : 'Sin resultados.';
  if (fHits.length) step(1);
}
function step(d) { if (!fHits.length) return; if (fHits[hi]) fHits[hi].classList.remove('cur'); hi = (hi + d + fHits.length) % fHits.length; fHits[hi].classList.add('cur'); fHits[hi].scrollIntoView({ block: 'center' }); $('findInfo').textContent = (hi + 1) + ' de ' + fHits.length; }
let lastQ = '';
const doFind = d => {
  const q = $('tFind').value.trim();
  if (S.mode !== 'doc' && !$('cPdfText').checked) {
    if (!S.pdf || !q) return;
    (async () => { const res = []; for (let i = 0; i < S.pdf.numPages; i++) { if (S.texts[i] === undefined) { const tc = await (await S.pdf.getPage(i + 1)).getTextContent(); S.texts[i] = tc.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(''); } if ((S.ocr[i] || S.texts[i]).toLocaleLowerCase('es').includes(q.toLocaleLowerCase('es'))) res.push(i); }
      if (!res.length) { $('findInfo').textContent = 'Sin resultados.'; return; }
      if (q !== lastQ) { lastQ = q; hi = -1; } hi = (hi + d + res.length) % res.length; S.pages[res[hi]].el.scrollIntoView({ block: 'start' });
      $('findInfo').textContent = 'Página ' + (res[hi] + 1) + ' (' + (hi + 1) + ' de ' + res.length + ' páginas con coincidencias)'; })();
    return;
  }
  if (q !== lastQ) { lastQ = q; find(q); } else step(d);
};
$('bFindNext').onclick = () => doFind(1); $('bFindPrev').onclick = () => doFind(-1);
$('tFind').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doFind(e.shiftKey ? -1 : 1); } });

/* ---------- abrir desde otras apps (instalada) ---------- */
if ('launchQueue' in window) launchQueue.setConsumer(async p => { for (const h of p.files || []) { const f = await h.getFile(); await openFile(f); break; } });
if (/[?&]shared=1/.test(location.search)) (async () => {
  try { const c = await caches.open('kpdf-shared'); const r = await c.match('shared-file'); if (r) { const name = decodeURIComponent(r.headers.get('X-Name') || 'compartido'); const b = await r.blob(); await c.delete('shared-file'); openFile(new File([b], name, { type: b.type })); } } catch (e) { console.error(e); }
  history.replaceState(null, '', location.pathname);
})();

/* ---------- recursos de pdf.js empaquetados (CJK y fuentes estándar no incrustadas) ---------- */
const packs = {};
function pack(file) { return packs[file] || (packs[file] = fetch(file).then(r => { if (!r.ok) throw new Error(file); return r.json(); })); }
const b64u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
class PackCMaps { constructor() {} async fetch({ name }) { const m = await pack('cmaps.json'); if (!m[name]) throw new Error('CMap no disponible: ' + name); return { cMapData: b64u8(m[name]), compressionType: 1 }; } }
class PackFonts { constructor() {} async fetch({ filename }) { const m = await pack('fonts.json'); if (!m[filename]) throw new Error('Fuente no disponible: ' + filename); return b64u8(m[filename]); } }

/* ---------- render ---------- */
function updateCur() {
  const v = $('viewer').getBoundingClientRect(); const mid = v.top + Math.min(v.height, window.innerHeight - v.top) / 2;
  let best = 0, bd = Infinity;
  S.pages.forEach(P => { const r = P.el.getBoundingClientRect(); const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < bd) { bd = d; best = P.i; } });
  if (best !== S.cur) { S.cur = best; showFonts(); }
}
$('viewer').addEventListener('scroll', () => { clearTimeout(window.__sc); window.__sc = setTimeout(updateCur, 80); }, { passive: true });

async function buildPages() {
  const gen = ++S.renderGen;
  const host = $('pages'); host.innerHTML = ''; S.pages = [];
  const avail = Math.max(260, $('viewer').clientWidth - 40);
  for (let i = 1; i <= S.pdf.numPages; i++) {
    const page = await S.pdf.getPage(i);
    if (gen !== S.renderGen) return;
    const base = page.getViewport({ scale: 1 });
    if (i === 1 && S.fit) S.scale = Math.min(1.6, avail / base.width);
    const vp = page.getViewport({ scale: S.scale });
    const el = document.createElement('div'); el.className = 'pg'; el.style.width = vp.width + 'px'; el.style.height = vp.height + 'px'; el.dataset.i = i - 1;
    el.innerHTML = `<span class="num">${i} / ${S.pdf.numPages}</span><canvas></canvas><div class="ov"></div>`;
    host.appendChild(el);
    const P = { i: i - 1, page, vp, el, canvas: el.querySelector('canvas'), ov: el.querySelector('.ov'), rendered: false, items: null, zones: [], fonts: [] };
    S.pages.push(P);
    bindOverlay(P);
  }
  io.disconnect(); S.pages.forEach(P => io.observe(P.el));
}
const io = new IntersectionObserver(ents => {
  for (const en of ents) if (en.isIntersecting) {
    const P = S.pages[+en.target.dataset.i]; if (P && !P.rendered) renderPage(P);
  }
  updateCur();
}, { root: $('viewer'), rootMargin: '600px 0px', threshold: 0.01 });

async function renderPage(P) {
  P.rendered = true;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const c = P.canvas; c.width = Math.floor(P.vp.width * dpr); c.height = Math.floor(P.vp.height * dpr);
  const ctx = c.getContext('2d');
  try {
    await P.page.render({ canvasContext: ctx, viewport: P.vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    const tc = await P.page.getTextContent();
    P.items = tc.items.filter(it => it.str && it.str.trim());
    P.styles = tc.styles;
    S.texts[P.i] = tc.items.map(it => it.str + (it.hasEOL ? '\n' : '')).join('');
    const names = new Set(P.items.map(it => it.fontName));
    P.fonts = [...names].map(n => { let real = ''; try { if (P.page.commonObjs.has(n)) { const o = P.page.commonObjs.get(n); real = o && o.name || ''; } } catch (e) {} return { id: n, real, fam: (tc.styles[n] || {}).fontFamily || '' }; });
    const annots = await P.page.getAnnotations();
    P.sigRects = annots.filter(a => a.fieldType === 'Sig' && a.rect && (a.rect[2] - a.rect[0]) > 1).map(a => a.rect);
    computeZones(P); drawOverlay(P);
    if (P.i === S.cur) showFonts();
  } catch (e) { console.error(e); }
}

/* ---------- zonas protegidas (coordenadas PDF) ---------- */
function computeZones(P) {
  const z = [];
  const view = P.page.view; // [x0,y0,x1,y1]
  const W = view[2] - view[0], H = view[3] - view[1];
  for (const r of P.sigRects || []) z.push({ r: [r[0], r[1], r[2], r[3]], t: 'Firma' });
  if ($('cBands').checked && P.items) {
    let L = null, R = null;
    for (const it of P.items) {
      const t = it.transform;
      const rotated = Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01;
      if (!rotated) continue;
      const fh = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]);
      const x = t[4] - view[0];
      if (x < W * 0.2) L = Math.max(L || 0, x + fh * 1.4);
      else if (x > W * 0.8) R = Math.min(R ?? W, x - fh * 1.4);
    }
    if (L) z.push({ r: [view[0], view[1], view[0] + L + 2 * MM, view[3]], t: 'Banda lateral' });
    if (R != null) z.push({ r: [view[0] + R - 2 * MM, view[1], view[2], view[3]], t: 'Banda lateral' });
  }
  if ($('cFixed').checked) {
    const w = (+$('nFixed').value || 15) * MM;
    z.push({ r: [view[0], view[1], view[0] + w, view[3]], t: 'Margen' }, { r: [view[2] - w, view[1], view[2], view[3]], t: 'Margen' });
  }
  P.zones = z;
}
['cBands', 'cFixed', 'nFixed'].forEach(id => $(id).addEventListener('change', () => S.pages.forEach(P => { if (P.rendered) { computeZones(P); drawOverlay(P); } })));
function hits(P, r) { return P.zones.find(z => r[0] < z.r[2] && r[2] > z.r[0] && r[1] < z.r[3] && r[3] > z.r[1]); }
function toView(P, r) { const v = P.vp.convertToViewportRectangle(r); return [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.abs(v[2] - v[0]), Math.abs(v[3] - v[1])]; }

function drawOverlay(P) {
  const ov = P.ov; ov.innerHTML = '';
  for (const z of P.zones) {
    const [x, y, w, h] = toView(P, z.r);
    const d = document.createElement('div'); d.className = 'zone'; Object.assign(d.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    const sp = document.createElement('span'); sp.textContent = z.t; d.appendChild(sp); ov.appendChild(d);
  }
  if (S.editMode && P.items) {
    P.items.forEach((it, k) => {
      const t = it.transform;
      if (Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01) return;
      const r = itemRect(it);
      const [x, y, w, h] = toView(P, [r[0], r[1], r[0] + r[2], r[1] + r[3]]);
      const b = document.createElement('div'); b.className = 'tbox'; Object.assign(b.style, { left: x + 'px', top: y + 'px', width: Math.max(w, 6) + 'px', height: h + 'px' });
      const locked = hits(P, [r[0], r[1], r[0] + r[2], r[1] + r[3]]);
      if (locked) { b.classList.add('lock'); b.title = 'Zona protegida'; }
      b.onclick = ev => { ev.stopPropagation(); locked ? status('Ese texto está en una zona protegida (' + locked.t.toLowerCase() + ').', 'err') : editItem(P, it); };
      ov.appendChild(b);
    });
  }
}
function itemRect(it) { const t = it.transform; const fh = Math.hypot(t[2], t[3]) || 10; return [t[4], t[5] - fh * 0.24, Math.max(it.width, 2), fh * 1.22]; }

/* ---------- selección de áreas ---------- */
function bindOverlay(P) {
  let st = null, box = null;
  P.ov.addEventListener('pointerdown', e => {
    if (!S.tool) return;
    e.preventDefault(); P.ov.setPointerCapture(e.pointerId);
    const b = P.ov.getBoundingClientRect(); st = { x: e.clientX - b.left, y: e.clientY - b.top, b };
    box = document.createElement('div'); box.className = 'sel'; P.ov.appendChild(box);
  });
  P.ov.addEventListener('pointermove', e => {
    if (!st) return;
    const x = e.clientX - st.b.left, y = e.clientY - st.b.top;
    Object.assign(box.style, { left: Math.min(x, st.x) + 'px', top: Math.min(y, st.y) + 'px', width: Math.abs(x - st.x) + 'px', height: Math.abs(y - st.y) + 'px' });
  });
  P.ov.addEventListener('pointerup', async e => {
    if (!st) return;
    const x = e.clientX - st.b.left, y = e.clientY - st.b.top; const s0 = st; st = null; box.remove();
    let x0 = Math.min(x, s0.x), y0 = Math.min(y, s0.y), x1 = Math.max(x, s0.x), y1 = Math.max(y, s0.y);
    if (x1 - x0 < 8 || y1 - y0 < 8) { // toque: recuadro por defecto
      const dw = S.tool === 'note' ? 24 : S.tool === 'sign' ? 200 * S.scale : S.tool === 'stamp' ? 150 * S.scale : 180 * S.scale;
      const dh = S.tool === 'note' ? 24 : S.tool === 'sign' ? 60 * S.scale : S.tool === 'stamp' ? 55 * S.scale : 24 * S.scale;
      x0 = x; y0 = y; x1 = x + dw; y1 = y + dh;
    }
    const a = P.vp.convertToPdfPoint(x0, y0), b2 = P.vp.convertToPdfPoint(x1, y1);
    const r = [Math.min(a[0], b2[0]), Math.min(a[1], b2[1]), Math.max(a[0], b2[0]), Math.max(a[1], b2[1])];
    const z = hits(P, r);
    if (z) { status('No se puede colocar ahí: zona protegida (' + z.t.toLowerCase() + ').', 'err'); return; }
    await runTool(P, [r[0], r[1], r[2] - r[0], r[3] - r[1]]);
  });
}
function setTool(t, hint) {
  S.tool = t; document.body.classList.toggle('mode-draw', !!t);
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('bPlaceStamp').classList.toggle('on', t === 'stamp'); $('bSign').classList.toggle('on', t === 'sign');
  if (t) status(hint || 'Arrastra un recuadro en la página (o tócala) para colocarlo. Esc para cancelar.');
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.tool) { setTool(null); status('Herramienta cancelada.'); } });
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(S.tool === b.dataset.tool ? null : b.dataset.tool));

/* ---------- aplicar cambios como revisión incremental ---------- */
async function commit(fn, label) {
  if (!S.bytes) return;
  try {
    status(label + '…');
    const st = await C.open(S.bytes);
    await fn(st);
    const out = await C.saveIncremental(st);
    if (out === S.bytes) { status('No había cambios que guardar.'); return; }
    S.history.push(S.bytes);
    await load(out, true);
    status(label + ': hecho. Guardado como revisión incremental.', 'ok');
  } catch (e) { console.error(e); status(msgErr(e), 'err'); }
}
async function warnIfSigned(what) {
  if (!S.sigs.length) return true;
  return ask('El documento ya está firmado', `${what} cambia el contenido de las páginas. Las firmas existentes seguirán siendo criptográficamente correctas para su versión, pero los lectores indicarán que el documento se modificó después de firmar. ¿Continuar?`, 'Continuar');
}
function annStyle() { return { family: $('sFam').value, size: +$('nSize').value || 11, bold: $('cBold').checked, italic: $('cItal').checked, color: $('cColor').value }; }

async function runTool(P, rect) {
  const t = S.tool;
  if (t === 'freetext' || t === 'whiteout') {
    const text = $('tAnn').value.trim();
    if (!text) { status('Escribe primero el texto en el panel «Anotar».', 'err'); return; }
    await commit(st => C.addAnnotation(st, P.i, { type: t === 'whiteout' ? 'replace' : 'freetext', rect, text, ...annStyle(), bg: t === 'whiteout' ? '#ffffff' : null, autoWidth: t === 'whiteout' }), 'Añadiendo texto');
  } else if (t === 'highlight') {
    await commit(st => C.addAnnotation(st, P.i, { type: 'highlight', rect }), 'Resaltando');
  } else if (t === 'note') {
    const text = $('tAnn').value.trim() || 'Nota';
    await commit(st => C.addAnnotation(st, P.i, { type: 'note', rect, text, author: S.p12 ? S.p12.info.cn : 'Usuario' }), 'Añadiendo nota');
  } else if (t === 'stamp') {
    if (!S.sigPng) return;
    setTool(null);
    await commit(st => C.addAnnotation(st, P.i, { type: 'stamp', rect, png: S.sigPng, caption: (S.p12 ? S.p12.info.cn + ' · ' : '') + new Date().toLocaleDateString('es-ES') }), 'Insertando firma manuscrita');
  } else if (t === 'sign') {
    setTool(null); await doSign(P.i, rect);
  }
}

/* ---------- editar texto ---------- */
$('bEditMode').onclick = () => {
  S.editMode = !S.editMode; $('bEditMode').classList.toggle('on', S.editMode);
  $('bEditMode').textContent = S.editMode ? 'Desactivar selección de texto' : 'Activar selección de texto';
  setTool(null); S.pages.forEach(P => P.rendered && drawOverlay(P));
  status(S.editMode ? 'Toca una línea de texto para editarla.' : 'Selección de texto desactivada.');
};
function guessFont(real, fam) {
  const n = (real || '').replace(/^[A-Z]{6}\+/, '');
  const s = (n + ' ' + fam).toLowerCase();
  const family = /courier|mono|consol|typewriter/.test(s) ? 'mono' : /times|serif(?!-)|georgia|garamond|cambria|book|roman|minion|palatino/.test(s) && !/sans/.test(s) ? 'serif' : 'sans';
  return { pretty: n || fam || 'desconocida', family, bold: /bold|black|heavy|semibold|demi|,b\b/.test(s), italic: /italic|oblique|,i\b/.test(s) };
}
const famName = { sans: 'Helvetica', serif: 'Times', mono: 'Courier' };
async function editItem(P, it) {
  // Recomposición del párrafo o celda completos (lo habitual al alargar o acortar texto)
  let st0, an0, pl;
  try {
    st0 = await C.open(S.bytes); an0 = await PDFEdit.analyze(st0, P.i);
    const mb = st0.doc.getPage(P.i).getMediaBox();
    pl = Reflow.plan(an0, it, [mb.x, mb.y, mb.x + mb.width, mb.y + mb.height]);
  } catch (e) { console.warn(e); }
  if (!pl) return editLine(P, it);
  const alignTxt = { justify: 'justificado', left: 'alineado a la izquierda', right: 'alineado a la derecha', center: 'centrado' }[pl.align];
  const box = document.createElement('div');
  const info = document.createElement('div'); info.className = 'fontinfo';
  info.textContent = (pl.cell ? 'Celda de tabla' : 'Párrafo') + ' · ' + pl.para.length + (pl.para.length === 1 ? ' línea' : ' líneas') + ' · ' + alignTxt + ' · ' + [...new Set(pl.styles.map(s => s.fi ? s.fi.clean : s.r0.fname))].join(', ') + ' ' + (Math.round(pl.size * 10) / 10) + ' pt';
  const help = Object.assign(document.createElement('p'), { className: 'note', textContent: 'Cambia lo que quieras: el texto se recompone con la misma tipografía, estilos (negritas, colores), sangría y alineación, y lo que hay debajo se desplaza para que todo siga encajando.' });
  const ta = document.createElement('textarea'); ta.value = pl.text.replace(/​/g, ''); ta.rows = Math.min(10, Math.ceil(pl.text.length / 55) + 2);
  const prev = document.createElement('div'); prev.className = 'note';
  const modes = document.createElement('div');
  modes.innerHTML = '<label>Cómo aplicar el cambio</label><label class="chk"><input type="radio" name="pMode" value="reflow" checked> Integrar en el ' + (pl.cell ? 'celda (la fila crece si hace falta)' : 'párrafo y recolocar lo de debajo') + '</label><label class="chk"><input type="radio" name="pMode" value="line"> Editar solo la línea tocada</label><label class="chk"><input type="radio" name="pMode" value="ann"> Superposición: conserva intactas las firmas digitales</label>';
  box.append(info, help, ta, prev, modes);
  let tmr = null;
  const preview = () => { clearTimeout(tmr); tmr = setTimeout(async () => {
    try {
      const t = ta.value; if (t.replace(/\s+/g, ' ').trim() === pl.text.replace(/​/g, '').replace(/\s+/g, ' ').trim()) { prev.textContent = ''; return; }
      const r = await Reflow.apply(st0, P.i, an0, pl, t.replace(/-\s/g, m => m), { dryRun: true });
      const fmtPt = v => (Math.round(Math.abs(v) * 10) / 10).toLocaleString('es-ES');
      prev.className = 'note ok';
      prev.textContent = 'Ocupará ' + r.lines + (r.lines === 1 ? ' línea' : ' líneas') + (r.lines !== r.oldLines ? ' (antes ' + r.oldLines + ')' : '') + (Math.abs(r.extra) > 0.1 ? (r.extra > 0 ? '; lo de debajo bajará ' : '; lo de debajo subirá ') + fmtPt(r.extra) + ' pt' : '; nada más se mueve') + (r.compressed ? '; letra ligeramente estrechada al ' + r.compressed + ' % para que quepa en la página' : '') + '.';
    } catch (e) { prev.className = 'note bad'; prev.textContent = e.message; }
  }, 350); };
  ta.addEventListener('input', preview);
  if (!(await ask('Editar texto', box, 'Aplicar'))) return;
  const mode = box.querySelector('input[name=pMode]:checked').value;
  if (mode === 'line') return editLine(P, it);
  if (mode === 'ann') {
    const g0 = pl.styles[0]; const gg = guessFont(g0.fi && g0.fi.clean, '');
    return commit(st => C.addAnnotation(st, P.i, { type: 'replace', autoWidth: true, rect: itemRect(it), text: ta.value, family: gg.family, size: Math.round(pl.size * 10) / 10, bold: gg.bold, italic: gg.italic, color: '#000000', bg: '#ffffff' }), 'Editando texto');
  }
  if (!(await warnIfSigned('Editar el texto'))) return;
  let res = null;
  await commit(async st => {
    const an = await PDFEdit.analyze(st, P.i); const mb = st.doc.getPage(P.i).getMediaBox();
    const p2 = Reflow.plan(an, it, [mb.x, mb.y, mb.x + mb.width, mb.y + mb.height]);
    if (!p2) throw new Error('No se ha podido localizar el párrafo; vuelve a seleccionarlo.');
    res = await Reflow.apply(st, P.i, an, p2, ta.value);
  }, 'Recomponiendo el texto');
  if (res) status('Texto integrado: ' + res.lines + (res.lines === 1 ? ' línea' : ' líneas') + (Math.abs(res.extra) > 0.1 ? ', contenido inferior desplazado ' + (Math.round(Math.abs(res.extra) * 10) / 10).toLocaleString('es-ES') + ' pt' : '') + (res.compressed ? ', letra estrechada al ' + res.compressed + ' %' : '') + (res.fonts.length ? '. Letras no incluidas en la fuente original (' + res.missing.join(' ') + ') escritas con ' + res.fonts.join(', ') : '') + '.', 'ok');
}
async function editLine(P, it) {
  // 1) intentar la edición real del texto del PDF (misma fuente, tamaño, color y posición)
  let segs = [];
  try { const st0 = await C.open(S.bytes); const an0 = await PDFEdit.analyze(st0, P.i); segs = PDFEdit.segments(PDFEdit.runsForItem(an0, it)); } catch (e) { console.warn(e); }
  if (segs.length) {
    const box = document.createElement('div');
    box.appendChild(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Se reescribe el texto real del PDF con su misma tipografía, tamaño, color y posición. Si la fuente incrustada no contiene alguna letra nueva, se usará una tipografía métricamente equivalente.' }));
    segs.forEach((g, k) => {
      const fi = document.createElement('div'); fi.className = 'fontinfo'; fi.style.marginTop = '8px';
      fi.textContent = (segs.length > 1 ? 'Tramo ' + (k + 1) + ' · ' : '') + 'Tipografía: ' + g.label + (g.font && g.font.embedded ? ' (incrustada)' : '');
      const ta = document.createElement('textarea'); ta.value = g.text; ta.dataset.k = k; ta.rows = Math.min(4, Math.ceil(g.text.length / 50) + 1);
      const warn = document.createElement('div'); warn.className = 'note';
      const check = () => { const m = [...new Set([...ta.value.replace(/\n/g, '')])].filter(ch => { const f = g.font; if (!f || f.unsupported) return true; const c = f.encodable.get(ch); return !(c !== undefined && (!f.embedded || !f.subset || f.used.has(ch) || ch === ' ')); }); warn.textContent = m.length ? 'La fuente incrustada no incluye: ' + m.join(' ') + ' → se usará ' + PDFEdit.equivalent(g.font).label + '.' : '✓ Se mantiene la tipografía original.'; warn.className = 'note ' + (m.length ? 'warn' : 'ok'); };
      ta.addEventListener('input', check); check();
      box.append(fi, ta, warn);
    });
    const modes = document.createElement('div');
    modes.innerHTML = '<label>Cómo aplicar el cambio</label><label class="chk"><input type="radio" name="eMode" value="real" checked> Editar el texto del PDF (recomendado)</label><label class="chk"><input type="radio" name="eMode" value="ann"> Superposición: conserva intactas las firmas digitales</label>';
    box.appendChild(modes);
    if (!(await ask('Editar texto', box, 'Aplicar'))) return;
    const texts = [...box.querySelectorAll('textarea')].map(t => t.value);
    const mode = box.querySelector('input[name=eMode]:checked').value;
    if (mode === 'real') {
      if (!(await warnIfSigned('Editar el texto'))) return;
      let res = null;
      await commit(async st => {
        const an = await PDFEdit.analyze(st, P.i); const sg = PDFEdit.segments(PDFEdit.runsForItem(an, it));
        if (sg.length !== segs.length) throw new Error('El texto ha cambiado; vuelve a seleccionarlo.');
        res = await PDFEdit.replace(st, P.i, an, sg.map((g, k) => ({ runs: g.runs, text: texts[k] })));
      }, 'Editando texto');
      if (res) status(res.mode === 'original' ? 'Texto editado con la tipografía original (' + res.original + ').' : 'Texto editado. Faltaban letras en la fuente incrustada (' + res.missing.join(' ') + '); se ha usado ' + res.font + '.', 'ok');
      return;
    }
    const g0 = segs[0]; const gg = guessFont(g0.font && g0.font.clean, '');
    return commit(st => C.addAnnotation(st, P.i, { type: 'replace', autoWidth: true, rect: itemRect(it), text: texts.join(''), family: gg.family, size: Math.round(g0.size * 10) / 10, bold: gg.bold, italic: gg.italic, color: '#000000', bg: '#ffffff' }), 'Editando texto');
  }
  // 2) texto dentro de un bloque gráfico u origen no compatible: superposición
  const f = (P.fonts.find(x => x.id === it.fontName)) || {};
  const g = guessFont(f.real, f.fam);
  const t = it.transform; const size = Math.round(Math.hypot(t[2], t[3]) * 10) / 10;
  const box = document.createElement('div');
  box.innerHTML = `<p class="note">Este texto no se puede reescribir directamente (está dentro de un bloque gráfico o usa una codificación no compatible). Se colocará encima con una tipografía similar.</p><div class="fontinfo">Letra detectada: <b class="fi"></b> · ${size} pt → se usará <b>${famName[g.family]}${g.bold ? ' negrita' : ''}${g.italic ? ' cursiva' : ''}</b></div>
  <label>Nuevo texto</label><textarea id="eTxt"></textarea>
  <div class="row"><div><label>Letra</label><select id="eFam"><option value="sans">Sin serifa</option><option value="serif">Con serifa</option><option value="mono">Monoespaciada</option></select></div><div style="max-width:90px"><label>Tamaño</label><input type="number" id="eSize"></div><div style="max-width:70px"><label>Color</label><input type="color" id="eCol" value="#000000" style="width:100%;height:40px;border:0;background:none"></div></div>
  <div class="row"><label class="chk"><input type="checkbox" id="eB"> Negrita</label><label class="chk"><input type="checkbox" id="eI"> Cursiva</label></div>`;
  box.querySelector('.fi').textContent = g.pretty;
  box.querySelector('#eTxt').value = it.str; box.querySelector('#eFam').value = g.family; box.querySelector('#eSize').value = size;
  box.querySelector('#eB').checked = g.bold; box.querySelector('#eI').checked = g.italic;
  if (!(await ask('Editar texto', box, 'Aplicar'))) return;
  const spec = { rect: itemRect(it), text: box.querySelector('#eTxt').value, family: box.querySelector('#eFam').value, size: +box.querySelector('#eSize').value || size, bold: box.querySelector('#eB').checked, italic: box.querySelector('#eI').checked, color: box.querySelector('#eCol').value, bg: '#ffffff' };
  await commit(st => C.addAnnotation(st, P.i, { type: 'replace', autoWidth: true, ...spec }), 'Editando texto');
}
function showFonts() {
  const P = S.pages[S.cur];
  if (!P || !P.fonts) return;
  $('fontList').textContent = '';
  if (!P.fonts.length) { $('fontList').textContent = 'Página ' + (P.i + 1) + ': sin texto (posiblemente escaneada).'; return; }
  const seen = new Set();
  const h = document.createElement('div'); h.textContent = 'Página ' + (P.i + 1) + ':'; $('fontList').appendChild(h);
  for (const f of P.fonts) {
    const g = guessFont(f.real, f.fam); if (seen.has(g.pretty)) continue; seen.add(g.pretty);
    const d = document.createElement('div'); d.textContent = '• ' + g.pretty + ' → ' + famName[g.family] + (g.bold ? ' negrita' : '') + (g.italic ? ' cursiva' : ''); $('fontList').appendChild(d);
  }
}

/* ---------- firmas: listado y verificación ---------- */
async function refreshSigs() {
  const el = $('sigList');
  try { S.sigs = await C.listSignatures(S.bytes); } catch (e) { S.sigs = []; }
  if (!S.sigs.length) { el.textContent = 'El documento no tiene firmas digitales.'; return; }
  el.innerHTML = '';
  S.sigs.forEach((s, k) => {
    const d = document.createElement('div'); d.className = 'card';
    const who = (s.signer && s.signer.cn) || s.name || 'Firmante desconocido';
    const integ = s.error ? ['bad', 'No se pudo leer: ' + s.error] : s.digestOk && s.sigOk ? ['ok', 'Íntegra y criptográficamente válida'] : s.digestOk === false ? ['bad', 'Contenido alterado'] : s.sigOk === false ? ['bad', 'Firma no verificable'] : ['warn', 'Verificación parcial'];
    const after = s.laterRevisions ? `${s.laterRevisions} revisión(es) posteriores` : 'Cubre el documento completo';
    d.innerHTML = `<div><b class="w"></b> <span class="st ${integ[0]}"></span></div><div class="note m"></div><div class="note a"></div><div class="note c"></div>`;
    d.querySelector('.w').textContent = who; d.querySelector('.st').textContent = integ[1];
    d.querySelector('.m').textContent = [pdfDate(s.m) || fmtDate(s.time), s.reason, s.location].filter(Boolean).join(' · ');
    d.querySelector('.a').textContent = after + (s.certification ? ' · Firma de certificación' + (s.mdpP ? ' (P=' + s.mdpP + ')' : '') : '');
    if (s.signer) d.querySelector('.c').textContent = 'Emisor: ' + (s.signer.issuer || '—') + ' · válido hasta ' + fmtDate(s.signer.notAfter) + (s.signer.valid ? '' : ' (caducado o aún no válido)');
    if (s.laterRevisions) {
      const b = document.createElement('button'); b.textContent = 'Descargar versión firmada original'; b.style.marginTop = '6px';
      b.onclick = () => saveBytes(S.bytes.slice(0, s.revisionEnd), S.name.replace(/\.pdf$/i, '') + '_firma' + (k + 1) + '_original.pdf');
      d.appendChild(b);
    }
    el.appendChild(d);
  });
  const n = document.createElement('p'); n.className = 'note';
  n.textContent = 'Se comprueba la integridad y la firma criptográfica. La confianza en la cadena del certificado y la revocación se validan en Autofirma o VALIDe.';
  el.appendChild(n);
}

/* ---------- firma manuscrita ---------- */
const pad = $('pad'), pctx = pad.getContext('2d'); let drawing = false, dirty = false;
pctx.lineWidth = 3.2; pctx.lineCap = 'round'; pctx.lineJoin = 'round'; pctx.strokeStyle = '#0d2a6b';
function padPt(e) { const b = pad.getBoundingClientRect(); return [(e.clientX - b.left) * pad.width / b.width, (e.clientY - b.top) * pad.height / b.height]; }
pad.addEventListener('pointerdown', e => { drawing = true; dirty = true; pad.setPointerCapture(e.pointerId); const [x, y] = padPt(e); pctx.beginPath(); pctx.moveTo(x, y); });
pad.addEventListener('pointermove', e => { if (!drawing) return; const [x, y] = padPt(e); pctx.lineTo(x, y); pctx.stroke(); });
pad.addEventListener('pointerup', () => drawing = false);
$('bPadClear').onclick = () => { pctx.clearRect(0, 0, pad.width, pad.height); dirty = false; };
$('bPadImg').onclick = () => $('fSigImg').click();
$('fSigImg').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const img = new Image(); img.onload = () => { pctx.clearRect(0, 0, pad.width, pad.height); const s = Math.min(pad.width / img.width, pad.height / img.height); pctx.drawImage(img, (pad.width - img.width * s) / 2, (pad.height - img.height * s) / 2, img.width * s, img.height * s); dirty = true; URL.revokeObjectURL(img.src); };
  img.src = URL.createObjectURL(f);
};
function trimmedPng() {
  const d = pctx.getImageData(0, 0, pad.width, pad.height).data; let x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
  for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) { const k = (y * pad.width + x) * 4; if (d[k + 3] > 20 && !(d[k] > 235 && d[k + 1] > 235 && d[k + 2] > 235)) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } }
  if (x1 <= x0) return null;
  const c = document.createElement('canvas'); c.width = x1 - x0 + 8; c.height = y1 - y0 + 8;
  const cx = c.getContext('2d'); cx.drawImage(pad, x0 - 4, y0 - 4, c.width, c.height, 0, 0, c.width, c.height);
  // fondo blanco → transparente
  const id = cx.getImageData(0, 0, c.width, c.height); for (let k = 0; k < id.data.length; k += 4) if (id.data[k] > 235 && id.data[k + 1] > 235 && id.data[k + 2] > 235) id.data[k + 3] = 0; cx.putImageData(id, 0, 0);
  return c.toDataURL('image/png');
}
function setSig(dataUrl) {
  S.sigPng = Uint8Array.from(atob(dataUrl.split(',')[1]), c => c.charCodeAt(0));
  $('sigPreview').src = dataUrl; $('sigPreview').classList.remove('hide'); $('bPlaceStamp').disabled = false;
}
$('bPadSave').onclick = () => {
  if (!dirty) { status('Dibuja tu firma o sube una imagen.', 'err'); return; }
  const u = trimmedPng(); if (!u) { status('No se detecta ningún trazo.', 'err'); return; }
  setSig(u); try { localStorage.setItem('kpdf-sig', u); } catch (e) {}
  status('Firma manuscrita guardada en este dispositivo.', 'ok');
};
try { const u = localStorage.getItem('kpdf-sig'); if (u) setSig(u); } catch (e) {}
$('bPlaceStamp').onclick = () => { if (!S.bytes) return status('Abre primero un documento.', 'err'); setTool(S.tool === 'stamp' ? null : 'stamp', 'Arrastra un recuadro donde quieras la firma manuscrita.'); };

/* ---------- firma con certificado ---------- */
$('bP12').onclick = () => $('fP12').click();
$('fP12').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; S.p12bytes = await readFile(f); S.p12 = null; $('certInfo').textContent = 'Certificado elegido: ' + f.name + '. Escribe la contraseña y pulsa «Cargar certificado».'; $('bSign').disabled = true; };
$('bP12Load').onclick = () => {
  if (!S.p12bytes) return status('Elige primero el archivo .p12 o .pfx.', 'err');
  try {
    S.p12 = C.readP12(S.p12bytes, $('tPass').value);
    const i = S.p12.info;
    $('certInfo').innerHTML = '<div class="card"><b class="n"></b><div class="note o"></div><div class="note v"></div></div>';
    $('certInfo').querySelector('.n').textContent = i.cn;
    $('certInfo').querySelector('.o').textContent = 'Emisor: ' + i.issuer + (i.serial ? ' · ' + i.serial : '');
    const v = $('certInfo').querySelector('.v'); v.textContent = 'Válido del ' + fmtDate(i.notBefore) + ' al ' + fmtDate(i.notAfter); if (!i.valid) { v.classList.add('bad'); v.textContent += ' — CADUCADO o aún no válido'; }
    $('bSign').disabled = !S.bytes;
    status('Certificado cargado.', 'ok');
  } catch (e) { console.error(e); S.p12 = null; $('bSign').disabled = true; status(/mac|password|Invalid/i.test(e.message) ? 'Contraseña incorrecta o certificado no compatible.' : msgErr(e), 'err'); }
};
$('bSign').onclick = async () => {
  if (!S.bytes || !S.p12) return;
  const cert = S.sigs.find(s => s.certification && s.mdpP === '1');
  if (cert) return ask('Documento bloqueado', 'El documento tiene una firma de certificación que no permite más cambios (P=1). Cualquier firma nueva la invalidaría.', 'Entendido', '');
  if (!S.p12.info.valid && !(await ask('Certificado no vigente', 'El certificado está caducado o aún no es válido: la firma no será aceptada por los validadores. ¿Firmar igualmente?', 'Firmar'))) return;
  if ($('cVisible').checked) setTool('sign', 'Arrastra el recuadro de la firma en la página (fuera de las zonas protegidas).');
  else doSign(0, null);
};
async function doSign(pageIndex, rect) {
  try {
    status('Firmando…');
    const i = S.p12.info, now = new Date();
    const lines = [{ text: 'Firmado digitalmente por:', size: 6.5, color: '#444444' }, { text: i.cn, size: 8, bold: true, color: '#111111' },
      { text: 'Fecha: ' + now.toLocaleString('es-ES'), size: 6.5, color: '#444444' }];
    if ($('tReason').value) lines.push({ text: 'Motivo: ' + $('tReason').value, size: 6.5, color: '#444444' });
    const out = await C.sign(S.bytes, S.p12, { pageIndex, rect, name: i.cn, reason: $('tReason').value, location: $('tLoc').value,
      png: rect && $('cWithImg').checked ? S.sigPng : null, lines });
    S.history.push(S.bytes);
    await load(out, true);
    const mine = S.sigs[S.sigs.length - 1];
    status(mine && mine.digestOk && mine.sigOk ? 'Documento firmado y verificado. Descárgalo con «Descargar PDF».' : 'Firmado, pero la verificación local no fue concluyente.', mine && mine.sigOk ? 'ok' : 'err');
  } catch (e) { console.error(e); status(msgErr(e), 'err'); }
}

/* ---------- páginas ---------- */
function renderPageList() {
  const el = $('pageList'); el.innerHTML = ''; $('nAfter').max = S.pdf.numPages; $('nAfter').value = S.pdf.numPages;
  for (let i = 0; i < S.pdf.numPages; i++) {
    const r = document.createElement('div'); r.className = 'card row';
    r.innerHTML = `<span style="flex:1 1 60px">Página ${i + 1}</span><button data-a="rot">Girar</button><button data-a="del">Eliminar</button>`;
    r.querySelector('[data-a=rot]').onclick = async () => { if (await warnIfSigned('Girar la página')) commit(st => C.rotatePage(st, i, 90), 'Girando página'); };
    r.querySelector('[data-a=del]').onclick = async () => {
      if (S.pdf.numPages < 2) return status('No se puede eliminar la única página.', 'err');
      if (!(await ask('Eliminar página ' + (i + 1), S.sigs.length ? 'El documento está firmado: eliminar páginas hará que las firmas previas aparezcan como modificadas. Siempre podrás recuperar la versión firmada original desde «Firmas».' : 'Se eliminará la página del documento.', 'Eliminar'))) return;
      commit(st => C.removePage(st, i), 'Eliminando página');
    };
    el.appendChild(r);
  }
}
const after = () => Math.max(0, Math.min(S.pdf.numPages, +$('nAfter').value || 0)) - 1;
$('bAddBlank').onclick = () => S.bytes && commit(st => C.addBlankPage(st, after()), 'Añadiendo página');
$('bAddPdf').onclick = () => S.bytes && $('fAddPdf').click();
$('bAddImg').onclick = () => S.bytes && $('fAddImg').click();
$('fAddPdf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const b = await readFile(f); commit(st => C.insertPdf(st, after(), b), 'Insertando PDF'); };
$('fAddImg').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const b = await readFile(f); commit(st => C.insertImagePage(st, after(), b, /png/i.test(f.type)), 'Insertando imagen'); };

/* ---------- formulario ---------- */
let formVals = {};
async function loadForm() {
  const el = $('formFields'); formVals = {}; $('bFormSave').disabled = true;
  try {
    const st = await C.open(S.bytes);
    const fields = C.listFormFields(st).filter(f => f.type !== 'Signature' && f.type !== 'Button');
    if (!fields.length) { el.textContent = 'Este documento no tiene campos rellenables.'; return; }
    el.innerHTML = '';
    for (const f of fields) {
      const w = document.createElement('div');
      const lab = document.createElement('label'); lab.textContent = f.name + (f.readOnly ? ' (solo lectura)' : ''); w.appendChild(lab);
      let inp;
      if (f.type === 'CheckBox') { inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!f.value; }
      else if (f.options) { inp = document.createElement('select'); ['', ...f.options].forEach(o => { const op = document.createElement('option'); op.value = op.textContent = o; inp.appendChild(op); }); inp.value = f.value || ''; }
      else { inp = document.createElement('input'); inp.type = 'text'; inp.value = f.value || ''; }
      inp.disabled = f.readOnly;
      inp.onchange = () => { formVals[f.name] = inp.type === 'checkbox' ? inp.checked : inp.value; $('bFormSave').disabled = false; };
      w.appendChild(inp); el.appendChild(w);
    }
  } catch (e) { el.textContent = 'No se pudieron leer los campos: ' + e.message; }
}
$('bFormSave').onclick = () => commit(st => C.fillForm(st, formVals), 'Guardando formulario');

/* ---------- descargar / deshacer / zoom ---------- */
function saveBlob(blob, filename) {
  const u = URL.createObjectURL(blob); const l = document.createElement('a'); l.href = u; l.download = filename;
  document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  status('Descargado: ' + filename, 'ok');
}
function saveBytes(bytes, filename) { saveBlob(new Blob([bytes], { type: 'application/pdf' }), filename); }
const outName = () => S.name.replace(/\.pdf$/i, '') + (S.history.length ? '_editado' : '') + '.pdf';
$('bShare').onclick = async () => {
  const file = S.mode === 'doc' ? S.file : S.bytes ? new File([S.bytes], outName(), { type: 'application/pdf' }) : null;
  if (!file) return;
  try { await navigator.share({ files: [file], title: file.name }); }
  catch (e) { if (e.name !== 'AbortError') status('No se pudo compartir: ' + e.message, 'err'); }
};
$('bSave').onclick = () => S.bytes && saveBytes(S.bytes, outName());
$('bUndo').onclick = async () => { if (!S.history.length) return; const b = S.history.pop(); await load(b, true); status('Cambio deshecho.'); };
$('bZoomIn').onclick = () => { if (docZoom(1.15)) return; if (!S.pdf) return; S.fit = false; S.scale = Math.min(4, S.scale * 1.2); buildPages(); };
$('bZoomOut').onclick = () => { if (docZoom(1 / 1.15)) return; if (!S.pdf) return; S.fit = false; S.scale = Math.max(0.3, S.scale / 1.2); buildPages(); };

/* ---------- pestañas ---------- */
function selectTab(t) { const b = document.querySelector('#tabs button[data-t=' + t + ']'); if (b) $('tabs').onclick({ target: b }); }
$('tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('hide', p.id !== 'p-' + b.dataset.t));
};

/* ---------- OCR e IA ---------- */
async function pageBlob(i, scale = 2) {
  const page = await S.pdf.getPage(i + 1);
  const vp = page.getViewport({ scale });
  const lim = 2000 / Math.max(vp.width, vp.height); const v2 = lim < 1 ? page.getViewport({ scale: scale * lim }) : vp;
  const c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
  const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: cx, viewport: v2 }).promise;
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
}
const OCR_PROMPT = 'Transcribe fielmente TODO el texto de esta página de un documento: texto impreso, letra manuscrita, sellos, cotas y rótulos de planos, notas al margen y bandas laterales. Mantén el orden de lectura. Las tablas, en formato Markdown. Si hay planos, gráficos o dibujos, añade al final una sección «Elementos gráficos» que los describa brevemente con sus anotaciones. Marca con [ilegible] lo que no se pueda leer y no inventes nada. Responde solo con la transcripción, en el idioma original.';
async function ocrPage(i) {
  if ($('sEngine').value === 'gemini') {
    const blob = await pageBlob(i);
    S.ocr[i] = await gemini([{ role: 'user', parts: [{ text: OCR_PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: await blobB64(blob) } }] }]);
  } else {
    const w = await tesseract();
    const blob = await pageBlob(i, 2.5);
    const { data } = await w.recognize(blob);
    S.ocr[i] = data.text.trim();
  }
  return S.ocr[i];
}
function showOcr() {
  const keys = Object.keys(S.ocr).map(Number).sort((a, b) => a - b);
  $('ocrOut').textContent = keys.map(k => '── Página ' + (k + 1) + ' ──\n' + S.ocr[k]).join('\n\n');
  const has = keys.length > 0; ['ocrOut', 'bCopy', 'bTxt'].forEach(id => $(id).classList.toggle('hide', !has));
}
$('bOcr').onclick = async () => {
  if (!S.pdf) return status('Abre primero un documento.', 'err');
  const i = S.cur; $('ocrOut').classList.remove('hide'); $('ocrState').textContent = 'Reconociendo página ' + (i + 1) + '…'; $('bOcr').disabled = true;
  try { await ocrPage(i); showOcr(); $('ocrState').textContent = 'Página ' + (i + 1) + ' reconocida.'; }
  catch (e) { console.error(e); $('ocrState').textContent = 'Error: ' + e.message; }
  $('bOcr').disabled = false;
};
$('bOcrAll').onclick = async () => {
  if (!S.pdf) return;
  const todo = []; for (let i = 0; i < S.pdf.numPages; i++) { const t = S.texts[i]; if (t === undefined) { const tc = await (await S.pdf.getPage(i + 1)).getTextContent(); S.texts[i] = tc.items.map(x => x.str).join(' '); } if (S.texts[i].trim().length < 20 && !S.ocr[i]) todo.push(i); }
  if (!todo.length) { $('ocrState').textContent = 'No hay páginas escaneadas pendientes: todas tienen texto digital.'; return; }
  $('bOcrAll').disabled = true; $('ocrOut').classList.remove('hide');
  for (const i of todo) {
    $('ocrState').textContent = 'Reconociendo página ' + (i + 1) + ' (' + (todo.indexOf(i) + 1) + ' de ' + todo.length + ')…';
    try { await ocrPage(i); } catch (e) { $('ocrState').textContent = 'Detenido: ' + e.message; break; }
  }
  showOcr(); $('bOcrAll').disabled = false; if (!/Detenido/.test($('ocrState').textContent)) $('ocrState').textContent = todo.length + ' página(s) reconocidas.';
};
$('bCopy').onclick = async () => { try { await navigator.clipboard.writeText($('ocrOut').textContent); status('Texto copiado.', 'ok'); } catch (e) { status('No se pudo copiar.', 'err'); } };
$('bTxt').onclick = () => saveBlob(new Blob([$('ocrOut').textContent], { type: 'text/plain;charset=utf-8' }), S.name.replace(/\.pdf$/i, '') + '_OCR.txt');

const chat = [];
function addMsg(role, text) { const d = document.createElement('div'); d.className = 'msg' + (role === 'user' ? ' u' : ''); d.textContent = text; $('chat').appendChild(d); return d; }
$('bAsk').onclick = async () => {
  const q = $('tAsk').value.trim(); if (!q || (!S.pdf && S.mode !== 'doc')) return;
  $('tAsk').value = ''; addMsg('user', q); const out = addMsg('assistant', 'Pensando…'); $('bAsk').disabled = true;
  try {
    let ctx = S.mode === 'doc' ? S.docText.slice(0, 120000) : '';
    for (let i = 0; S.mode !== 'doc' && i < S.pdf.numPages && ctx.length < 120000; i++) {
      if (S.texts[i] === undefined) { const tc = await (await S.pdf.getPage(i + 1)).getTextContent(); S.texts[i] = tc.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(''); }
      const t = S.ocr[i] || S.texts[i]; if (t && t.trim()) ctx += `\n[Página ${i + 1}]\n${t}\n`;
    }
    const sys = `Eres un asistente que responde preguntas sobre un documento PDF («${S.name}»). Responde en español, de forma precisa y profesional, citando el número de página cuando sea posible. Si la respuesta no está en el documento, dilo. Texto extraído del documento:\n<<<\n${ctx.slice(0, 120000)}\n>>>` + (S.mode !== 'doc' && $('cAskImg').checked ? `\nSe adjunta además la imagen de la página ${S.cur + 1}.` : '');
    const contents = [];
    chat.forEach((m, k) => contents.push({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: k === 0 ? sys + '\n\nPregunta: ' + m.content : m.content }] }));
    const parts = [{ text: chat.length ? q : sys + '\n\nPregunta: ' + q }];
    if (S.mode !== 'doc' && $('cAskImg').checked) parts.push({ inline_data: { mime_type: 'image/jpeg', data: await blobB64(await pageBlob(S.cur, 1.5)) } });
    contents.push({ role: 'user', parts });
    const txt = await gemini(contents);
    out.textContent = txt; chat.push({ role: 'user', content: q }, { role: 'assistant', content: txt.slice(0, 4000) });
  } catch (e) { out.textContent = 'Error: ' + e.message; }
  $('bAsk').disabled = false;
};

window.App = {
  openFile,
  state: () => ({ file: S.file, mode: S.mode, bytes: S.bytes, name: S.name }),
  showHome() {
    if (window.ComicViewer) ComicViewer.close();
    if (S.pdf) { try { S.pdf.destroy(); } catch (e) {} } S.pdf = null; S.bytes = null; S.file = null; S.pages = []; S.history = []; S.sigs = [];
    $('pages').innerHTML = ''; $('docInner').innerHTML = ''; $('cPdfText').checked = false; setMode('pdf');
    $('empty').classList.remove('hide'); $('fname').textContent = ''; ['bSave', 'bShare', 'bUndo'].forEach(id => $(id).disabled = true);
    $('sigList').textContent = 'Abre un documento para ver sus firmas.'; $('docInfo').textContent = 'Abre un archivo.';
    document.body.classList.add('is-home'); window.Office && Office.renderHome && Office.renderHome(); status('Listo.');
  }
};
window.addEventListener('resize', () => { if (S.pdf && S.fit && S.mode !== 'doc') { clearTimeout(window.__rz); window.__rz = setTimeout(buildPages, 250); } });
}
