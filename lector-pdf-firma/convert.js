/* Conversión a PDF (local) y utilidades compartidas: carga diferida, almacenamiento y descargas. */
(function (G) {
  'use strict';
  const loaded = {};
  function need(src) {
    return loaded[src] || (loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('No se pudo cargar ' + src)); };
      document.head.appendChild(s);
    }));
  }
  async function needDocx() { // la librería «docx» usa el mismo nombre global que docx-preview
    if (G.DOCX) return G.DOCX;
    const keep = G.docx; await need('lib/docx.iife.js'); G.DOCX = G.docx; G.docx = keep; return G.DOCX;
  }

  /* ---------- almacenamiento local (IndexedDB) ---------- */
  const DB = { db: null };
  function idb() {
    if (DB.db) return Promise.resolve(DB.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('kass-office', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' });
      r.onsuccess = () => res(DB.db = r.result); r.onerror = () => rej(r.error);
    });
  }
  const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('docs', mode); const st = t.objectStore('docs'); const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };
  const Store = {
    list: async () => (await tx('readonly', s => s.getAll())).sort((a, b) => b.updated - a.updated),
    get: id => tx('readonly', s => s.get(id)),
    put: doc => { doc.updated = Date.now(); return tx('readwrite', s => s.put(doc)); },
    del: id => tx('readwrite', s => s.delete(id)),
    _raw: doc => tx('readwrite', s => s.put(doc)),
    newId: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  };

  /* ---------- descargas ---------- */
  function saveBlob(blob, filename) {
    const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  const safeName = s => (String(s || 'documento').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'documento').slice(0, 80);

  /* ---------- captura a PDF ---------- */
  const A4 = { w: 595.28, h: 841.89 }, PX = 794; // ancho A4 a 96 ppp
  async function canvasOf(node, opts = {}) {
    await need('lib/html2canvas.min.js');
    return G.html2canvas(node, { scale: opts.scale || Math.min(2, (G.devicePixelRatio || 1) * 1.5), backgroundColor: opts.bg === undefined ? '#ffffff' : opts.bg, useCORS: true, logging: false,
      windowWidth: opts.windowWidth, onclone: opts.onclone });
  }
  async function jpeg(canvas, q = 0.88) { return new Uint8Array(await (await new Promise(r => canvas.toBlob(r, 'image/jpeg', q))).arrayBuffer()); }

  /** Cada nodo → una página del tamaño proporcional (páginas de Word, diapositivas). */
  async function nodesToPdf(nodes, onProgress) {
    const { PDFDocument } = G.PDFLib; const pdf = await PDFDocument.create();
    let k = 0;
    for (const n of nodes) {
      onProgress && onProgress(++k, nodes.length);
      const c = await canvasOf(n);
      const img = await pdf.embedJpg(await jpeg(c));
      const landscape = c.width > c.height * 1.05;
      const pw = landscape ? A4.h : A4.w, ph = pw * c.height / c.width;
      pdf.addPage([pw, ph]).drawImage(img, { x: 0, y: 0, width: pw, height: ph });
    }
    return pdf.save();
  }

  /** Contenido continuo → páginas A4 cortando entre bloques siempre que se pueda. */
  async function flowToPdf(contentNode, opts = {}, onProgress) {
    const margin = opts.margin ?? 48;
    const stage = document.createElement('div');
    stage.style.cssText = `position:fixed;left:-10000px;top:0;width:${PX}px;background:#fff;color:#111;padding:${margin}px;box-sizing:border-box;font:15px/1.55 Georgia,serif`;
    const clone = contentNode.cloneNode(true); clone.style.zoom = 1; clone.style.filter = 'none';
    stage.appendChild(clone); document.body.appendChild(stage);
    try {
      await new Promise(r => setTimeout(r, 60));
      const pageH = Math.round(PX * A4.h / A4.w);
      const usable = pageH - 2 * margin;
      const top0 = stage.getBoundingClientRect().top;
      // posibles cortes: final de cada bloque «hoja»
      const blocks = [...stage.querySelectorAll('p,h1,h2,h3,h4,h5,li,tr,pre,img,figure,blockquote,hr,section,table:not(:has(tr))')];
      const ends = blocks.map(b => b.getBoundingClientRect().bottom - top0).filter(y => y > 0).sort((a, b) => a - b);
      const total = stage.scrollHeight;
      const cuts = [margin]; let y = margin;
      while (y + usable < total - margin) {
        const limit = y + usable; let best = null;
        for (const e of ends) { if (e > y + usable * 0.5 && e <= limit) best = e; if (e > limit) break; }
        y = best || limit; cuts.push(y);
      }
      cuts.push(total - margin);
      const scale = 2; const c = await canvasOf(stage, { scale });
      const { PDFDocument } = G.PDFLib; const pdf = await PDFDocument.create();
      for (let i = 0; i + 1 < cuts.length; i++) {
        onProgress && onProgress(i + 1, cuts.length - 1);
        const sy = cuts[i], sh = Math.max(1, cuts[i + 1] - cuts[i]);
        const pc = document.createElement('canvas'); pc.width = PX * scale; pc.height = pageH * scale;
        const cx = pc.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, pc.width, pc.height);
        cx.drawImage(c, 0, sy * scale, PX * scale, sh * scale, 0, margin * scale, PX * scale, sh * scale);
        const img = await pdf.embedJpg(await jpeg(pc));
        pdf.addPage([A4.w, A4.h]).drawImage(img, { x: 0, y: 0, width: A4.w, height: A4.h });
      }
      return pdf.save();
    } finally { stage.remove(); }
  }

  /** Imágenes (cómics, fotos) → una página por imagen. */
  async function imagesToPdf(blobs, onProgress) {
    const { PDFDocument } = G.PDFLib; const pdf = await PDFDocument.create();
    let k = 0;
    for (const b of blobs) {
      onProgress && onProgress(++k, blobs.length);
      let bytes = new Uint8Array(await b.arrayBuffer()), img;
      const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8, isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
      if (!isJpg && !isPng) { // webp, gif, avif… → JPEG vía canvas
        const bmp = await createImageBitmap(b); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); bytes = await jpeg(c, 0.9);
      }
      img = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const pw = A4.w, ph = pw * img.height / img.width;
      pdf.addPage([pw, ph]).drawImage(img, { x: 0, y: 0, width: pw, height: ph });
    }
    return pdf.save();
  }

  /** Impresión de alta calidad (texto vectorial): el navegador permite «Guardar como PDF». */
  function printNode(node, landscape) {
    document.body.classList.remove('printing');
    const area = document.getElementById('printArea');
    area.innerHTML = ''; const c = node.cloneNode(true); c.style.zoom = 1; c.style.filter = 'none'; area.appendChild(c);
    let st = document.getElementById('printPage'); if (!st) { st = document.createElement('style'); st.id = 'printPage'; document.head.appendChild(st); }
    st.textContent = `@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:14mm}`;
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); area.innerHTML = ''; G.removeEventListener('afterprint', done); };
    G.addEventListener('afterprint', done);
    setTimeout(() => G.print(), 80);
  }

  G.Office = Object.assign(G.Office || {}, { need, needDocx, Store, saveBlob, safeName, nodesToPdf, flowToPdf, imagesToPdf, printNode });
})(window);
