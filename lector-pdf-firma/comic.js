/* ComicViewer — CBZ/CBR/CB7/CBT y ZIP/RAR de imágenes. Lectura occidental o manga. */
(function (G) {
  'use strict';
  const IMG = /\.(jpe?g|png|gif|webp|avif|bmp|jxl)$/i;
  const COMIC = /\.(cbz|cbr|cb7|cbt|cba)$/i;
  const isComic = f => COMIC.test(f.name);
  const nat = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const $ = id => document.getElementById(id);
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

  let C = null; // estado del cómic abierto

  async function sourceFor(file, progress) {
    const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const isZip = head[0] === 0x50 && head[1] === 0x4b;
    if (isZip) {
      const zip = await G.JSZip.loadAsync(file);
      const names = Object.keys(zip.files).filter(n => !zip.files[n].dir && IMG.test(n) && !/(^|\/)(__MACOSX|\.)/.test(n)).sort(nat);
      return { names, get: n => zip.file(n).async('blob') };
    }
    // RAR / 7z / TAR con libarchive (WebAssembly)
    const mod = await import('./libarchive/libarchive.js');
    mod.Archive.init({ workerUrl: new URL('libarchive/worker-bundle.js', location.href).href });
    const arc = await mod.Archive.open(file);
    if (await arc.hasEncryptedData()) throw new Error('El archivo está protegido con contraseña.');
    progress && progress('…');
    const tree = await arc.extractFiles();
    const files = {};
    const flat = (o, pre) => { for (const [k, v] of Object.entries(o || {})) { if (v instanceof Blob) { const p = pre + k; if (IMG.test(p) && !/(^|\/)(__MACOSX|\.)/.test(p)) files[p] = v; } else if (v && typeof v === 'object') flat(v, pre + k + '/'); } };
    flat(tree, '');
    const names = Object.keys(files).sort(nat);
    return { names, get: async k => files[k] };
  }

  async function open(file, onStatus) {
    close();
    onStatus && onStatus('Abriendo cómic…');
    const src = await sourceFor(file, () => onStatus && onStatus('Extrayendo páginas…'));
    if (!src.names.length) throw new Error('No se han encontrado imágenes en el archivo.');
    const key = 'kpdf-comic:' + file.name + ':' + file.size;
    const prefs = LS.get('kpdf-comic-prefs', { mode: 'single', rtl: /manga/i.test(file.name), fit: 'height' });
    C = { file, src, key, n: src.names.length, i: Math.min(LS.get(key, 0), src.names.length - 1), urls: new Map(), ...prefs, ui: true };
    $('comic').classList.remove('hide'); document.body.classList.add('comic-open');
    $('cxTitle').textContent = file.name.replace(COMIC, '');
    $('cxSlider').max = C.n; syncUi(); await render();
    onStatus && onStatus('Cómic abierto: ' + C.n + ' páginas.');
  }

  async function url(k) {
    const name = C.src.names[k]; if (name == null) return null;
    if (C.urls.has(k)) return C.urls.get(k);
    const u = URL.createObjectURL(await C.src.get(name)); C.urls.set(k, u);
    if (C.urls.size > 40 && C.mode !== 'strip') for (const [j, v] of C.urls) { if (Math.abs(j - C.i) > 6) { URL.revokeObjectURL(v); C.urls.delete(j); } if (C.urls.size <= 30) break; }
    return u;
  }

  function pagesAt(i) {
    if (C.mode !== 'double' || i === 0) return [i];
    const a = i % 2 === 1 ? i : i - 1; // pares tras la portada: (1,2), (3,4)…
    return [a, a + 1].filter(k => k < C.n);
  }

  async function render() {
    const stage = $('cxStage'); stage.className = 'cx-stage fit-' + C.fit + ' m-' + C.mode + (C.rtl ? ' rtl' : '');
    if (C.mode === 'strip') return renderStrip();
    const ks = pagesAt(C.i); C.i = ks[0];
    const show = C.rtl ? [...ks].reverse() : ks;
    const imgs = await Promise.all(show.map(async k => { const im = new Image(); im.alt = 'Página ' + (k + 1); im.decoding = 'async'; im.src = await url(k); return im; }));
    stage.innerHTML = ''; imgs.forEach(im => stage.appendChild(im));
    stage.scrollTop = 0; stage.scrollLeft = C.rtl ? stage.scrollWidth : 0;
    LS.set(C.key, C.i); syncUi();
    // precarga
    [1, 2, -1].forEach(d => { const k = C.i + d * ks.length; if (k >= 0 && k < C.n) url(k); });
  }

  let io = null;
  function renderStrip() {
    const stage = $('cxStage'); stage.innerHTML = '';
    if (io) io.disconnect();
    io = new IntersectionObserver(async ents => {
      for (const en of ents) {
        const k = +en.target.dataset.k;
        if (en.isIntersecting) { if (!en.target.src) en.target.src = await url(k); }
        if (en.isIntersecting && en.intersectionRatio > 0) { C.i = k; LS.set(C.key, k); syncUi(); }
      }
    }, { root: stage, rootMargin: '1200px 0px' });
    for (let k = 0; k < C.n; k++) { const im = new Image(); im.dataset.k = k; im.alt = 'Página ' + (k + 1); im.style.minHeight = '60vh'; im.onload = () => im.style.minHeight = ''; stage.appendChild(im); io.observe(im); }
    const target = stage.children[C.i]; if (target) setTimeout(() => target.scrollIntoView(), 50);
  }

  function go(delta) {
    if (!C) return;
    if (C.mode === 'strip') { $('cxStage').scrollBy({ top: delta * $('cxStage').clientHeight * 0.85, behavior: 'smooth' }); return; }
    const step = pagesAt(C.i).length;
    let j = C.i + delta * (delta > 0 ? step : 1);
    if (delta < 0 && C.mode === 'double') j = pagesAt(Math.max(0, C.i - 1))[0];
    j = Math.max(0, Math.min(C.n - 1, j));
    if (j !== C.i) { C.i = j; render(); }
  }
  // "siguiente" visual: en manga, avanzar es ir a la izquierda
  const left = () => go(C && C.rtl ? 1 : -1), right = () => go(C && C.rtl ? -1 : 1);

  function syncUi() {
    if (!C) return;
    const ks = C.mode === 'strip' ? [C.i] : pagesAt(C.i);
    $('cxPage').textContent = (ks.map(k => k + 1).join('-')) + ' / ' + C.n;
    $('cxSlider').value = C.i + 1; $('cxSlider').style.direction = C.rtl ? 'rtl' : 'ltr';
    $('cxMode').value = C.mode; $('cxDir').textContent = C.rtl ? 'Manga ⇠' : 'Occidental ⇢'; $('cxFit').textContent = C.fit === 'width' ? 'Ajustar: ancho' : 'Ajustar: alto';
    LS.set('kpdf-comic-prefs', { mode: C.mode, rtl: C.rtl, fit: C.fit });
  }

  function close() {
    if (!C) return;
    if (io) io.disconnect();
    for (const u of C.urls.values()) URL.revokeObjectURL(u);
    C = null; $('comic').classList.add('hide'); document.body.classList.remove('comic-open'); $('cxStage').innerHTML = '';
  }

  function bind() {
    $('cxClose').onclick = close;
    $('cxMode').onchange = () => { C.mode = $('cxMode').value; render(); };
    $('cxDir').onclick = () => { C.rtl = !C.rtl; render(); };
    $('cxFit').onclick = () => { C.fit = C.fit === 'width' ? 'height' : 'width'; render(); };
    $('cxSlider').oninput = () => { C.i = +$('cxSlider').value - 1; render(); };
    $('cxFull').onclick = () => { const e = $('comic'); (document.fullscreenElement ? document.exitFullscreen() : e.requestFullscreen && e.requestFullscreen()).catch?.(() => {}); };
    const stage = $('cxStage');
    let sx = 0, sy = 0, st = 0;
    stage.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; st = Date.now(); });
    stage.addEventListener('pointerup', e => {
      if (!C || C.mode === 'strip') return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - st < 700 && (C.fit === 'height' || stage.scrollWidth <= stage.clientWidth + 2)) { dx < 0 ? right() : left(); return; }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        const b = stage.getBoundingClientRect(), x = (e.clientX - b.left) / b.width;
        if (x < 0.3) left(); else if (x > 0.7) right(); else $('comic').classList.toggle('noui');
      }
    });
    document.addEventListener('keydown', e => {
      if (!C) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); left(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); right(); }
      else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1); }
      else if (e.key === 'PageUp') { e.preventDefault(); go(-1); }
      else if (e.key === 'Escape' && !document.fullscreenElement) close();
    });
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', bind) : bind();

  const blobs = () => Promise.all(C.src.names.map(n => C.src.get(n)));
  const name = () => C ? C.file.name.replace(COMIC, '').replace(/\.(zip|rar|7z)$/i, '') : 'comic';
  G.ComicViewer = { open, close, isComic, blobs, name };
})(window);
