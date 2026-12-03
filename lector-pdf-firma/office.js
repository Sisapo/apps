/* Office — inicio, editor de textos, presentaciones, registros, plantillas y conversión a PDF. */
(function (G) {
  'use strict';
  const O = G.Office;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (tag, attrs = {}, text) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); } if (text != null) e.textContent = text; return e; };
  const today = () => new Date().toLocaleDateString('es-ES');
  const status = (t, k) => { const f = $('status'); if (f) { f.textContent = t; f.className = k === 'err' ? 'err' : k === 'ok' ? 'okk' : ''; } };

  /* ---------- diálogos propios (el navegador instalado no siempre muestra alert/prompt) ---------- */
  function dialog(title, body, ok = 'Aceptar', no = 'Cancelar') {
    return new Promise(res => {
      $('dlgT').textContent = title; const b = $('dlgB'); b.innerHTML = '';
      if (typeof body === 'string') b.appendChild(el('p', {}, body)); else b.appendChild(body);
      $('dlgYes').textContent = ok; $('dlgNo').textContent = no || ''; $('dlgNo').classList.toggle('hide', !no);
      $('dlg').classList.add('open');
      const done = v => { $('dlg').classList.remove('open'); $('dlgYes').onclick = $('dlgNo').onclick = null; res(v); };
      $('dlgYes').onclick = () => done(true); $('dlgNo').onclick = () => done(false);
      setTimeout(() => (b.querySelector('input,textarea,select') || $('dlgYes')).focus(), 30);
    });
  }
  G.alertMsg = t => dialog('Aviso', t, 'Entendido', '');
  G.confirmMsg = t => dialog('Confirmar', t, 'Sí', 'No');
  G.promptMsg = async (label, value = '') => { const w = el('div'); w.appendChild(el('label', {}, label)); const i = el('input', { type: 'text' }); i.value = value; w.appendChild(i); i.addEventListener('keydown', e => { if (e.key === 'Enter') $('dlgYes').click(); }); return (await dialog(label, w)) ? i.value.trim() : null; };

  /* ---------- plantillas genéricas ---------- */
  const T = {
    text: {
      blank: { title: 'Documento sin título', html: '<h1>Título</h1><p>Empieza a escribir aquí…</p>' },
      informe: { title: 'Informe', html: `<h1>Título del informe</h1><table class="wt"><tbody><tr><td><b>Fecha</b></td><td>${today()}</td></tr><tr><td><b>Autor</b></td><td></td></tr><tr><td><b>Destinatario</b></td><td></td></tr><tr><td><b>Referencia</b></td><td></td></tr></tbody></table><h2>1. Objeto</h2><p></p><h2>2. Alcance</h2><p></p><h2>3. Desarrollo</h2><p></p><h2>4. Conclusiones</h2><ul><li></li></ul><h2>5. Anexos</h2><p></p>` },
      carta: { title: 'Carta', html: `<p>Nombre y apellidos<br>Dirección<br>Código postal y localidad<br>Teléfono · correo</p><p style="text-align:right">En ________, a ${today()}</p><p><b>Destinatario</b><br>Dirección</p><p><b>Asunto:</b> </p><p>Estimado/a señor/a:</p><p></p><p>Atentamente,</p><p><br><br>Firma</p>` },
      acta: { title: 'Acta de reunión', html: `<h1>Acta de reunión</h1><table class="wt"><tbody><tr><td><b>Fecha</b></td><td>${today()}</td><td><b>Hora</b></td><td></td></tr><tr><td><b>Lugar</b></td><td colspan="3"></td></tr></tbody></table><h2>Asistentes</h2><ul><li></li></ul><h2>Orden del día</h2><ol><li></li></ol><h2>Desarrollo</h2><p></p><h2>Acuerdos</h2><table class="wt"><tbody><tr><td><b>Acuerdo</b></td><td><b>Responsable</b></td><td><b>Plazo</b></td></tr><tr><td></td><td></td><td></td></tr></tbody></table><h2>Próxima reunión</h2><p></p>` }
    },
    sheet: {
      blank: { title: 'Hoja sin título', data: null },
      presupuesto: { title: 'Presupuesto', data: { sheets: [{ name: 'Presupuesto', rows: 40, cols: 6, colW: { 0: 260, 1: 90, 2: 110, 3: 120 },
        cells: { '0,0': 'PRESUPUESTO', '1,0': 'Cliente:', '2,0': 'Fecha:', '4,0': 'Concepto', '4,1': 'Cantidad', '4,2': 'Precio', '4,3': 'Importe',
          '5,0': 'Concepto 1', '5,1': 1, '5,2': 100, '5,3': '=B6*C6', '6,0': 'Concepto 2', '6,1': 2, '6,2': 50, '6,3': '=B7*C7',
          '7,3': '=B8*C8', '8,3': '=B9*C9', '9,3': '=B10*C10', '11,2': 'Base', '11,3': '=SUM(D6:D10)', '12,2': 'IVA', '12,1': 0.21, '12,3': '=D12*B13', '13,2': 'TOTAL', '13,3': '=D12+D13' },
        style: { '0,0': { b: true }, '4,0': { b: true, bg: '#ffe2d1' }, '4,1': { b: true, bg: '#ffe2d1' }, '4,2': { b: true, bg: '#ffe2d1' }, '4,3': { b: true, bg: '#ffe2d1' },
          '5,2': { fmt: 'eur' }, '6,2': { fmt: 'eur' }, '5,3': { fmt: 'eur' }, '6,3': { fmt: 'eur' }, '7,3': { fmt: 'eur' }, '8,3': { fmt: 'eur' }, '9,3': { fmt: 'eur' },
          '11,3': { fmt: 'eur' }, '12,1': { fmt: 'pct' }, '12,3': { fmt: 'eur' }, '13,2': { b: true }, '13,3': { b: true, fmt: 'eur' } } }] } }
    },
    slides: { blank: { title: 'Presentación sin título', data: { theme: 'claro', slides: [{ layout: 'title', title: 'Título de la presentación', body: '<p>Subtítulo · ' + today() + '</p>' }, { layout: 'content', title: 'Primer punto', body: '<ul><li>Idea principal</li><li>Detalle</li></ul>' }] } } },
    register: {
      blank: { title: 'Registro sin título', data: { fields: [{ id: 'f1', name: 'Fecha', type: 'fecha' }, { id: 'f2', name: 'Descripción', type: 'texto' }], rows: [] } },
      tareas: { title: 'Lista de tareas', data: { fields: [{ id: 'f1', name: 'Tarea', type: 'texto' }, { id: 'f2', name: 'Responsable', type: 'texto' }, { id: 'f3', name: 'Fecha límite', type: 'fecha' }, { id: 'f4', name: 'Estado', type: 'lista', options: 'Pendiente, En curso, Hecha' }, { id: 'f5', name: 'Notas', type: 'largo' }], rows: [] } },
      inventario: { title: 'Inventario', data: { fields: [{ id: 'f1', name: 'Artículo', type: 'texto' }, { id: 'f2', name: 'Cantidad', type: 'numero' }, { id: 'f3', name: 'Ubicación', type: 'texto' }, { id: 'f4', name: 'Revisado', type: 'sino' }, { id: 'f5', name: 'Observaciones', type: 'largo' }], rows: [] } }
    }
  };
  const TYPE = { text: { n: 'Documento de texto', ic: '📝' }, sheet: { n: 'Hoja de cálculo', ic: '📊' }, slides: { n: 'Presentación', ic: '📽️' }, register: { n: 'Registro', ic: '🗂️' } };

  /* ---------- inicio ---------- */
  async function renderHome() {
    if (!$('homeDocs')) return;
    const list = $('homeDocs'); list.innerHTML = '';
    let docs = []; try { docs = await O.Store.list(); } catch (e) {}
    if (!docs.length) { list.appendChild(el('p', { class: 'note' }, 'Aún no has creado documentos. Se guardan solo en este dispositivo.')); return; }
    for (const d of docs) {
      const row = el('div', { class: 'hdoc' });
      const b = el('button', { class: 'hopen' }); b.appendChild(el('span', { class: 'hic' }, TYPE[d.type]?.ic || '📄'));
      const tx = el('span'); tx.appendChild(el('b', {}, d.title || 'Sin título')); tx.appendChild(el('small', {}, (TYPE[d.type]?.n || '') + ' · ' + new Date(d.updated).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }))); b.appendChild(tx);
      b.onclick = () => openEditor(d);
      const del = el('button', { class: 'hdel', 'aria-label': 'Eliminar ' + (d.title || '') }, '🗑');
      del.onclick = async () => { if (await G.confirmMsg('¿Eliminar «' + (d.title || 'Sin título') + '» de este dispositivo? No se puede deshacer.')) { await O.Store.del(d.id); renderHome(); } };
      row.append(b, del); list.appendChild(row);
    }
  }
  async function create(type, tpl = 'blank') {
    const t = T[type][tpl];
    const doc = { id: O.Store.newId(), type, title: t.title, data: type === 'text' ? { html: t.html } : JSON.parse(JSON.stringify(t.data)) };
    await O.Store.put(doc); openEditor(doc);
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-new]'); if (b) create(b.dataset.new, b.dataset.tpl || 'blank'); });

  /* ---------- marco del editor ---------- */
  let cur = null; // {doc, api, timer}
  async function openEditor(doc) {
    if (cur) await closeEditor();
    $('office').classList.remove('hide'); document.body.classList.add('office-open');
    $('ofTitle').value = doc.title || ''; $('ofSaved').textContent = 'Guardado';
    const exp = $('ofExport'); exp.innerHTML = '<option value="">Exportar…</option>';
    const opts = { text: [['docx', 'Word (.docx)'], ['pdf', 'PDF'], ['pdfsign', 'PDF para firmar'], ['html', 'Página web (.html)'], ['txt', 'Texto (.txt)']],
      sheet: [['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV de la hoja'], ['pdf', 'PDF de la hoja'], ['pdfsign', 'PDF para firmar']],
      slides: [['pptx', 'PowerPoint (.pptx)'], ['pdf', 'PDF'], ['pdfsign', 'PDF para firmar']],
      register: [['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV'], ['pdf', 'PDF'], ['pdfsign', 'PDF para firmar']] }[doc.type];
    for (const [v, n] of opts) exp.appendChild(el('option', { value: v }, n));
    exp.appendChild(el('option', { value: 'drive' }, 'Guardar copia en Google Drive (' + { text: 'Word', sheet: 'Excel', slides: 'PowerPoint', register: 'Excel' }[doc.type] + ')'));
    const body = $('ofBody'); body.innerHTML = ''; body.className = 'of-' + doc.type;
    cur = { doc, api: null, timer: null, snap: JSON.stringify([doc.title, doc.data]) };
    const onChange = () => { $('ofSaved').textContent = 'Guardando…'; clearTimeout(cur.timer); cur.timer = setTimeout(save, 700); };
    try {
      if (doc.type === 'text') cur.api = mountWriter(body, doc.data, onChange);
      else if (doc.type === 'sheet') { status('Cargando hoja de cálculo…'); cur.api = await G.Calc.mount(body, doc.data, onChange); status('Hoja lista. Escribe =SUMA(…), =SI(…), =BUSCARV(…) o referencias a otras hojas como =Hoja2!B4.', 'ok'); }
      else if (doc.type === 'slides') cur.api = mountSlides(body, doc.data, onChange);
      else if (doc.type === 'register') cur.api = mountRegister(body, doc.data, onChange);
    } catch (e) { console.error(e); status('No se pudo abrir el editor: ' + e.message, 'err'); }
  }
  async function save() {
    if (!cur || !cur.api) return;
    clearTimeout(cur.timer);
    const title = $('ofTitle').value.trim() || 'Sin título', data = cur.api.serialize();
    const snap = JSON.stringify([title, data]);
    if (snap === cur.snap) { $('ofSaved').textContent = 'Guardado'; return; }
    cur.doc.title = title; cur.doc.data = data; cur.snap = snap;
    try { await O.Store.put(cur.doc); $('ofSaved').textContent = 'Guardado'; } catch (e) { $('ofSaved').textContent = 'No se pudo guardar'; }
  }
  async function closeEditor() {
    if (!cur) return; await save(); cur.api && cur.api.destroy && cur.api.destroy(); cur = null;
    $('office').classList.add('hide'); document.body.classList.remove('office-open'); $('ofBody').innerHTML = ''; renderHome();
  }
  $('ofBack').onclick = closeEditor;
  $('ofTitle').addEventListener('input', () => { if (cur) { $('ofSaved').textContent = 'Guardando…'; clearTimeout(cur.timer); cur.timer = setTimeout(save, 700); } });
  $('ofPrint').onclick = () => { if (!cur) return; const p = cur.api.printable(); O.printNode(p, cur.doc.type === 'slides' || cur.doc.type === 'register'); };
  $('ofExport').onchange = async () => {
    const v = $('ofExport').value; $('ofExport').value = ''; if (!v || !cur) return;
    await save(); const name = O.safeName(cur.doc.title);
    try {
      status('Exportando…');
      if (v === 'drive') {
        if (!O.Drive) throw new Error('Sincronización no disponible.');
        const t = cur.doc.type; const blob = t === 'text' ? await cur.api.toDocx(cur.doc.title) : t === 'slides' ? await cur.api.toPptx(cur.doc.title) : cur.api.toXlsxBlob();
        await O.Drive.saveCopy(blob, name + (t === 'text' ? '.docx' : t === 'slides' ? '.pptx' : '.xlsx'));
        status('Copia guardada en Google Drive, carpeta «Lector y oficina».', 'ok'); return;
      }
      if (v === 'docx') O.saveBlob(await cur.api.toDocx(cur.doc.title), name + '.docx');
      else if (v === 'xlsx') O.saveBlob(cur.api.toXlsxBlob(), name + '.xlsx');
      else if (v === 'csv') O.saveBlob(new Blob([cur.api.toCsv()], { type: 'text/csv;charset=utf-8' }), name + '.csv');
      else if (v === 'pptx') O.saveBlob(await cur.api.toPptx(cur.doc.title), name + '.pptx');
      else if (v === 'html') O.saveBlob(new Blob(['<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>' + esc(cur.doc.title) + '</title><body style="max-width:800px;margin:40px auto;font:16px/1.6 Georgia,serif">' + cur.api.html() + '</body></html>'], { type: 'text/html' }), name + '.html');
      else if (v === 'txt') O.saveBlob(new Blob([cur.api.text()], { type: 'text/plain;charset=utf-8' }), name + '.txt');
      else if (v === 'pdf' || v === 'pdfsign') {
        const bytes = await cur.api.toPdf(p => status('Generando PDF… ' + p));
        if (v === 'pdf') O.saveBlob(new Blob([bytes], { type: 'application/pdf' }), name + '.pdf');
        else { await closeEditor(); G.App.openFile(new File([bytes], name + '.pdf', { type: 'application/pdf' })); status('PDF listo: ya puedes firmarlo en la pestaña «Firmas».', 'ok'); return; }
      }
      status('Exportado.', 'ok');
    } catch (e) { console.error(e); status('No se pudo exportar: ' + e.message, 'err'); }
  };

  /* ---------- editor de textos ---------- */
  function mountWriter(host, data, onChange) {
    host.innerHTML = `<div class="tb" id="wTools">
      <select id="wBlock" title="Estilo de párrafo"><option value="p">Normal</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option></select>
      <select id="wSize" title="Tamaño de letra"><option value="">Tamaño</option><option value="2">Pequeña</option><option value="3">Normal</option><option value="4">Grande</option><option value="5">Muy grande</option></select>
      <button data-c="bold" title="Negrita"><b>N</b></button><button data-c="italic" title="Cursiva"><i>K</i></button><button data-c="underline" title="Subrayado"><u>S</u></button>
      <label class="clr" title="Color del texto">A<input type="color" id="wColor" value="#c0392b"></label><label class="clr" title="Resaltado">▮<input type="color" id="wHi" value="#fff176"></label>
      <button data-c="insertUnorderedList" title="Viñetas">• Lista</button><button data-c="insertOrderedList" title="Numeración">1. Lista</button>
      <button data-c="justifyLeft" title="Izquierda">⟸</button><button data-c="justifyCenter" title="Centrar">≡</button><button data-c="justifyRight" title="Derecha">⟹</button><button data-c="justifyFull" title="Justificar">☰</button>
      <button data-x="table" title="Insertar tabla">▦ Tabla</button><button data-x="row" title="Añadir fila a la tabla">+fila</button><button data-x="col" title="Añadir columna">+col</button><button data-x="delrow" title="Eliminar fila">−fila</button>
      <button data-x="img" title="Insertar imagen">🖼 Imagen</button><button data-x="pb" title="Salto de página">⤓ Salto</button>
      <button data-c="removeFormat" title="Quitar formato">⌫ Formato</button><button data-c="undo" title="Deshacer">↶</button><button data-c="redo" title="Rehacer">↷</button>
      <span class="wcount" id="wCount"></span></div>
      <input type="file" id="wImg" accept="image/*" class="hide">
      <div class="wscroll"><article class="wpage" id="wPage" contenteditable="true" spellcheck="true" lang="es"></article></div>`;
    const page = host.querySelector('#wPage');
    page.innerHTML = G.DOMPurify.sanitize(data && data.html || '<p></p>');
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch (e) {}
    const count = () => { const n = (page.innerText.match(/\S+/g) || []).length; host.querySelector('#wCount').textContent = n + ' palabras'; };
    const changed = () => { count(); onChange(); };
    page.addEventListener('input', changed); count();
    const exec = (c, v) => { page.focus(); document.execCommand(c, false, v); changed(); };
    let savedRange = null;
    const keep = () => { const s = getSelection(); if (s.rangeCount && page.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); };
    const restore = () => { if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); } };
    document.addEventListener('selectionchange', keep);
    host.querySelector('#wTools').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    host.querySelector('#wTools').addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      restore();
      if (b.dataset.c) return exec(b.dataset.c);
      const x = b.dataset.x;
      const cell = () => { const s = getSelection(); let n = s.anchorNode; while (n && n !== page && !(n.nodeName === 'TD' || n.nodeName === 'TH')) n = n.parentNode; return n && n !== page ? n : null; };
      if (x === 'table') {
        const w = el('div'); w.innerHTML = '<div class="row"><div><label>Filas</label><input type="number" id="tR" value="3" min="1" max="100"></div><div><label>Columnas</label><input type="number" id="tC" value="3" min="1" max="12"></div></div>';
        if (!(await dialog('Insertar tabla', w, 'Insertar'))) return;
        const R = +w.querySelector('#tR').value || 3, Cn = +w.querySelector('#tC').value || 3;
        restore(); exec('insertHTML', '<table class="wt"><tbody>' + Array.from({ length: R }, () => '<tr>' + '<td><br></td>'.repeat(Cn) + '</tr>').join('') + '</tbody></table><p><br></p>');
      } else if (x === 'row' || x === 'col' || x === 'delrow') {
        const c = cell(); if (!c) return G.alertMsg('Coloca el cursor dentro de una tabla.');
        const tr = c.parentNode, table = tr.closest('table');
        if (x === 'row') { const n = tr.cloneNode(true); n.querySelectorAll('td,th').forEach(t => t.innerHTML = '<br>'); tr.after(n); }
        else if (x === 'col') { const idx = [...tr.children].indexOf(c); table.querySelectorAll('tr').forEach(r => { const t = document.createElement('td'); t.innerHTML = '<br>'; (r.children[idx] || r.lastElementChild).after(t); }); }
        else { if (table.rows.length > 1) tr.remove(); else table.remove(); }
        changed();
      } else if (x === 'img') host.querySelector('#wImg').click();
      else if (x === 'pb') exec('insertHTML', '<hr class="pb"><p><br></p>');
    });
    host.querySelector('#wBlock').onchange = e => { restore(); exec('formatBlock', '<' + e.target.value + '>'); };
    host.querySelector('#wSize').onchange = e => { if (e.target.value) { restore(); exec('fontSize', e.target.value); } e.target.value = ''; };
    host.querySelector('#wColor').addEventListener('input', e => { restore(); exec('foreColor', e.target.value); });
    host.querySelector('#wHi').addEventListener('input', e => { restore(); exec('hiliteColor', e.target.value); });
    host.querySelector('#wImg').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const url = await shrink(f, 1400); restore(); exec('insertImage', url);
    };
    page.addEventListener('paste', e => {
      const h = e.clipboardData.getData('text/html');
      if (h) { e.preventDefault(); document.execCommand('insertHTML', false, G.DOMPurify.sanitize(h, { FORBID_TAGS: ['style', 'meta', 'link'], FORBID_ATTR: ['class', 'id'] })); changed(); }
    });
    page.focus();
    return {
      serialize: () => ({ html: page.innerHTML }),
      html: () => page.innerHTML, text: () => page.innerText,
      toDocx: title => htmlToDocx(page, title),
      toPdf: prog => O.flowToPdf(page, { margin: 64 }, (i, n) => prog(i + '/' + n)),
      printable: () => { const d = el('div', { class: 'wprint' }); d.innerHTML = page.innerHTML; return d; },
      destroy: () => document.removeEventListener('selectionchange', keep)
    };
  }
  async function shrink(file, max) {
    const bmp = await createImageBitmap(file); const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = el('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.88);
  }

  /* HTML del editor → .docx */
  async function htmlToDocx(root, title) {
    const D = await O.needDocx();
    const AL = { left: D.AlignmentType.LEFT, start: D.AlignmentType.LEFT, center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, end: D.AlignmentType.RIGHT, justify: D.AlignmentType.JUSTIFIED };
    const SIZES = { 1: 16, 2: 20, 3: 24, 4: 28, 5: 36, 6: 48, 7: 72 };
    const hex = c => { if (!c) return undefined; if (c[0] === '#') return c.slice(1, 7).toUpperCase(); const m = c.match(/\d+/g); return m ? m.slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined; };
    let olCount = 0;
    const runs = (node, f = {}) => {
      const out = [];
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { if (n.nodeValue) out.push(new D.TextRun({ text: n.nodeValue.replace(/\s+/g, ' '), bold: f.b, italics: f.i, underline: f.u ? {} : undefined, strike: f.s, color: f.color, size: f.size, shading: f.hi ? { type: D.ShadingType.CLEAR, fill: f.hi, color: 'auto' } : undefined })); continue; }
        if (n.nodeType !== 1) continue;
        const t = n.nodeName;
        if (t === 'BR') { out.push(new D.TextRun({ break: 1 })); continue; }
        if (t === 'IMG') { const r = imgRun(D, n); if (r) out.push(r); continue; }
        if (/^(UL|OL|TABLE|P|DIV|H[1-6])$/.test(t)) continue; // bloques anidados se tratan aparte
        const g = { ...f }; const st = n.style || {};
        if (t === 'B' || t === 'STRONG' || st.fontWeight === 'bold' || +st.fontWeight >= 600) g.b = true;
        if (t === 'I' || t === 'EM' || st.fontStyle === 'italic') g.i = true;
        if (t === 'U' || /underline/.test(st.textDecoration || '')) g.u = true;
        if (t === 'S' || t === 'STRIKE' || t === 'DEL') g.s = true;
        if (t === 'FONT') { if (n.getAttribute('color')) g.color = hex(n.getAttribute('color')); if (n.getAttribute('size')) g.size = SIZES[n.getAttribute('size')]; }
        if (st.color) g.color = hex(st.color);
        if (st.backgroundColor) g.hi = hex(st.backgroundColor);
        out.push(...runs(n, g));
      }
      return out;
    };
    const align = n => AL[(n.style && n.style.textAlign) || n.getAttribute?.('align') || ''];
    const blocks = (node, depth = 0, listRef = null) => {
      const out = []; let inline = [];
      const flush = () => { if (inline.length) { const p = el('p'); inline.forEach(x => p.appendChild(x.cloneNode(true))); const r = runs(p); if (r.length) out.push(new D.Paragraph({ children: r })); inline = []; } };
      for (const n of node.childNodes) {
        const t = n.nodeName;
        if (n.nodeType === 3 || (n.nodeType === 1 && !/^(P|DIV|H[1-6]|UL|OL|LI|TABLE|HR|BLOCKQUOTE|PRE|SECTION|ARTICLE)$/.test(t))) { inline.push(n); continue; }
        flush(); if (n.nodeType !== 1) continue;
        if (/^H[1-6]$/.test(t)) out.push(new D.Paragraph({ heading: D.HeadingLevel['HEADING_' + Math.min(+t[1], 6)], alignment: align(n), children: runs(n) }));
        else if (t === 'P' || t === 'DIV' || t === 'BLOCKQUOTE' || t === 'PRE' || t === 'SECTION' || t === 'ARTICLE') {
          if ([...n.children].some(c => /^(P|DIV|UL|OL|TABLE|H[1-6])$/.test(c.nodeName))) out.push(...blocks(n, depth, listRef));
          else out.push(new D.Paragraph({ alignment: align(n), children: runs(n), indent: t === 'BLOCKQUOTE' ? { left: 720 } : undefined }));
        }
        else if (t === 'UL' || t === 'OL') { const ref = t === 'OL' ? { reference: 'num', instance: ++olCount } : null; for (const li of n.children) out.push(...blocks(wrapLi(li), depth, { ref, depth })); }
        else if (t === 'LI') {
          const sub = [...n.childNodes].filter(c => c.nodeName === 'UL' || c.nodeName === 'OL');
          const p = el('p'); [...n.childNodes].filter(c => !sub.includes(c)).forEach(c => p.appendChild(c.cloneNode(true)));
          const lv = listRef ? listRef.depth : depth;
          out.push(new D.Paragraph({ children: runs(p), ...(listRef && listRef.ref ? { numbering: { reference: 'num', level: lv, instance: listRef.ref.instance } } : { bullet: { level: lv } }) }));
          for (const s of sub) { const ref = s.nodeName === 'OL' ? { reference: 'num', instance: ++olCount } : null; for (const li of s.children) out.push(...blocks(wrapLi(li), lv + 1, { ref, depth: lv + 1 })); }
        }
        else if (t === 'TABLE') out.push(tableOf(n));
        else if (t === 'HR') out.push(new D.Paragraph({ children: [new D.PageBreak()] }));
      }
      flush(); return out;
    };
    const wrapLi = li => { const w = el('div'); w.appendChild(li.cloneNode(true)); return w; };
    const tableOf = tb => {
      const rows = [...tb.rows].map(tr => new D.TableRow({ children: [...tr.cells].map(td => {
        const kids = blocks(td); const bg = td.style && td.style.backgroundColor ? hex(td.style.backgroundColor) : undefined;
        return new D.TableCell({ columnSpan: td.colSpan > 1 ? td.colSpan : undefined, rowSpan: td.rowSpan > 1 ? td.rowSpan : undefined, shading: bg ? { fill: bg, type: D.ShadingType.CLEAR, color: 'auto' } : undefined,
          margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: kids.length ? kids : [new D.Paragraph('')] });
      }) }));
      return new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows });
    };
    const children = blocks(root);
    const levels = [0, 1, 2, 3].map(l => ({ level: l, format: D.LevelFormat.DECIMAL, text: `%${l + 1}.`, alignment: D.AlignmentType.START, style: { paragraph: { indent: { left: 720 * (l + 1), hanging: 360 } } } }));
    const doc = new D.Document({ creator: 'Lector universal', title, styles: { default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { after: 120, line: 276 } } },
        heading1: { run: { size: 32, bold: true, color: '1F3864', font: 'Calibri' }, paragraph: { spacing: { before: 360, after: 120 } } },
        heading2: { run: { size: 26, bold: true, color: '2E5395', font: 'Calibri' }, paragraph: { spacing: { before: 240, after: 80 } } },
        heading3: { run: { size: 24, bold: true, color: '1F3864', font: 'Calibri' }, paragraph: { spacing: { before: 200, after: 60 } } } },
        paragraphStyles: [{ id: 'Normal', name: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 22 } }] },
      numbering: { config: [{ reference: 'num', levels }] },
      sections: [{ properties: { page: { margin: { top: 1418, bottom: 1418, left: 1418, right: 1418 } } }, children: children.length ? children : [new D.Paragraph('')] }] });
    return D.Packer.toBlob(doc);
  }
  function imgRun(D, img) {
    const src = img.getAttribute('src') || ''; const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src); if (!m) return null;
    const bin = atob(m[2]); const data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    let w = img.naturalWidth || img.width || 400, h = img.naturalHeight || img.height || 300; const s = Math.min(1, 600 / w); w = Math.round(w * s); h = Math.round(h * s);
    return new D.ImageRun({ type: m[1].toLowerCase().replace('jpeg', 'jpg'), data, transformation: { width: w, height: h } });
  }

  /* ---------- presentaciones ---------- */
  const THEMES = { claro: { bg: '#ffffff', fg: '#1f2329', ac: '#ff4f00' }, oscuro: { bg: '#16181c', fg: '#f1f2f4', ac: '#ffb547' }, azul: { bg: '#0b3d91', fg: '#ffffff', ac: '#ffd166' }, verde: { bg: '#f1f6f1', fg: '#12372a', ac: '#2e7d32' } };
  function mountSlides(host, data, onChange) {
    data = data && data.slides ? data : JSON.parse(JSON.stringify(T.slides.blank.data));
    let i = 0;
    host.innerHTML = `<div class="tb" id="sTools">
      <select id="sNew" title="Nueva diapositiva"><option value="">+ Diapositiva…</option><option value="title">Portada</option><option value="content">Título y texto</option><option value="image">Título, texto e imagen</option><option value="section">Separador</option></select>
      <button data-a="dup">Duplicar</button><button data-a="del">Eliminar</button><button data-a="up">↑</button><button data-a="down">↓</button>
      <button data-a="img">🖼 Imagen</button><button data-a="noimg">Quitar imagen</button>
      <button data-c="bold"><b>N</b></button><button data-c="italic"><i>K</i></button><button data-c="insertUnorderedList">• Lista</button>
      <select id="sTheme" title="Tema"><option value="claro">Tema claro</option><option value="oscuro">Tema oscuro</option><option value="azul">Tema azul</option><option value="verde">Tema verde</option></select>
      <button class="pri" data-a="play">▶ Presentar</button></div>
      <input type="file" id="sImg" accept="image/*" class="hide">
      <div class="sl-wrap"><div class="sl-list" id="sList"></div><div class="sl-stage"><div class="slide" id="sCur"></div><textarea id="sNotes" placeholder="Notas del orador (no se muestran al presentar)"></textarea></div></div>`;
    const q = s => host.querySelector(s);
    q('#sTheme').value = data.theme || 'claro';
    function slideHtml(s, th, editable) {
      const ce = editable ? ' contenteditable="true"' : '';
      return `<div class="sx sx-${s.layout}" style="--bg:${th.bg};--fg:${th.fg};--ac:${th.ac}"><div class="sx-t"${ce} data-k="title">${esc(s.title || '')}</div>${s.layout === 'section' ? '' : `<div class="sx-b"${ce} data-k="body">${G.DOMPurify.sanitize(s.body || '')}</div>`}${s.img && s.layout !== 'section' ? `<img class="sx-i" src="${esc(s.img)}" alt="">` : ''}</div>`;
    }
    const th = () => THEMES[data.theme || 'claro'];
    function renderList() {
      const L = q('#sList'); L.innerHTML = '';
      data.slides.forEach((s, k) => { const b = el('button', { class: 'sl-th' + (k === i ? ' on' : '') }); b.innerHTML = '<span>' + (k + 1) + '</span>' + slideHtml(s, th(), false); b.onclick = () => { i = k; render(); }; L.appendChild(b); });
    }
    function render() {
      const s = data.slides[i]; q('#sCur').innerHTML = slideHtml(s, th(), true); q('#sNotes').value = s.notes || '';
      q('#sCur').querySelectorAll('[contenteditable]').forEach(e => e.addEventListener('input', () => { s[e.dataset.k] = e.dataset.k === 'title' ? e.innerText : e.innerHTML; renderListSoon(); onChange(); }));
      renderList();
    }
    let lt = null; const renderListSoon = () => { clearTimeout(lt); lt = setTimeout(renderList, 400); };
    q('#sNotes').addEventListener('input', () => { data.slides[i].notes = q('#sNotes').value; onChange(); });
    q('#sNew').onchange = e => { const l = e.target.value; e.target.value = ''; if (!l) return; data.slides.splice(i + 1, 0, { layout: l, title: l === 'section' ? 'Nueva sección' : 'Nuevo título', body: l === 'title' ? '<p>Subtítulo</p>' : '<ul><li>Texto</li></ul>' }); i++; render(); onChange(); };
    q('#sTheme').onchange = e => { data.theme = e.target.value; render(); onChange(); };
    q('#sTools').addEventListener('mousedown', e => { if (e.target.closest('[data-c]')) e.preventDefault(); });
    q('#sTools').addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.c) { document.execCommand(b.dataset.c); const ed = document.activeElement; if (ed && ed.dataset && ed.dataset.k) { data.slides[i][ed.dataset.k] = ed.innerHTML; onChange(); } return; }
      const a = b.dataset.a, S = data.slides;
      if (a === 'dup') { S.splice(i + 1, 0, JSON.parse(JSON.stringify(S[i]))); i++; }
      else if (a === 'del') { if (S.length < 2) return; if (!(await G.confirmMsg('¿Eliminar la diapositiva ' + (i + 1) + '?'))) return; S.splice(i, 1); i = Math.min(i, S.length - 1); }
      else if (a === 'up' && i > 0) { [S[i - 1], S[i]] = [S[i], S[i - 1]]; i--; }
      else if (a === 'down' && i < S.length - 1) { [S[i + 1], S[i]] = [S[i], S[i + 1]]; i++; }
      else if (a === 'img') { q('#sImg').click(); return; }
      else if (a === 'noimg') delete S[i].img;
      else if (a === 'play') return present();
      render(); onChange();
    });
    q('#sImg').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const s = data.slides[i]; s.img = await shrink(f, 1600); if (s.layout === 'content') s.layout = 'image'; render(); onChange(); };
    function present() {
      const ov = el('div', { class: 'present' }); document.body.appendChild(ov); let k = i;
      const show = () => { ov.innerHTML = slideHtml(data.slides[k], th(), false) + `<span class="pnum">${k + 1} / ${data.slides.length}</span>`; };
      const end = () => { ov.remove(); document.removeEventListener('keydown', key); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
      const key = e => { if (['ArrowRight', 'ArrowDown', ' ', 'PageDown'].includes(e.key)) { e.preventDefault(); if (k < data.slides.length - 1) { k++; show(); } } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); if (k > 0) { k--; show(); } } else if (e.key === 'Escape') end(); };
      ov.onclick = e => { const x = e.clientX / innerWidth; if (x < 0.3) { if (k > 0) { k--; show(); } } else if (k < data.slides.length - 1) { k++; show(); } else end(); };
      document.addEventListener('keydown', key); show(); ov.requestFullscreen && ov.requestFullscreen().catch(() => {});
    }
    function renderAllFixed() { // diapositivas a tamaño fijo para PDF/impresión
      const wrap = el('div', { class: 'sx-print' });
      data.slides.forEach(s => { const d = el('div', { class: 'sx-page' }); d.innerHTML = slideHtml(s, th(), false); wrap.appendChild(d); });
      return wrap;
    }
    render();
    return {
      serialize: () => JSON.parse(JSON.stringify(data)),
      toPptx: async title => {
        await O.need('lib/pptxgen.bundle.js');
        const P = new G.PptxGenJS(); P.layout = 'LAYOUT_16x9'; P.title = title; const t = th(); const c = x => x.replace('#', '');
        for (const s of data.slides) {
          const sl = P.addSlide(); sl.background = { color: c(t.bg) };
          const bodyEl = el('div'); bodyEl.innerHTML = G.DOMPurify.sanitize(s.body || '');
          const items = [...bodyEl.querySelectorAll('li')].map(li => li.innerText.trim()).filter(Boolean);
          const paras = items.length ? items : bodyEl.innerText.split('\n').map(x => x.trim()).filter(Boolean);
          if (s.layout === 'title' || s.layout === 'section') {
            sl.addText(s.title || '', { x: 0.6, y: s.layout === 'title' ? 1.6 : 2.1, w: 8.8, h: 1.3, fontSize: 40, bold: true, color: c(t.fg), align: 'center', fontFace: 'Calibri' });
            sl.addShape(P.ShapeType.rect, { x: 4.4, y: s.layout === 'title' ? 3.0 : 3.5, w: 1.2, h: 0.06, fill: { color: c(t.ac) }, line: { color: c(t.ac) } });
            if (s.layout === 'title' && paras.length) sl.addText(paras.join('\n'), { x: 0.6, y: 3.2, w: 8.8, h: 1, fontSize: 20, color: c(t.fg), align: 'center', fontFace: 'Calibri' });
          } else {
            sl.addText(s.title || '', { x: 0.5, y: 0.3, w: 9, h: 0.9, fontSize: 30, bold: true, color: c(t.fg), fontFace: 'Calibri' });
            sl.addShape(P.ShapeType.rect, { x: 0.5, y: 1.15, w: 1, h: 0.05, fill: { color: c(t.ac) }, line: { color: c(t.ac) } });
            const w = s.img ? 4.6 : 9;
            if (paras.length) sl.addText(paras.map(p => ({ text: p, options: { bullet: !!items.length, breakLine: true } })), { x: 0.5, y: 1.35, w, h: 3.9, fontSize: 18, color: c(t.fg), valign: 'top', fontFace: 'Calibri', paraSpaceAfter: 6 });
            if (s.img) sl.addImage({ data: s.img, x: 5.3, y: 1.35, w: 4.2, h: 3.9, sizing: { type: 'contain', w: 4.2, h: 3.9 } });
          }
          if (s.notes) sl.addNotes(s.notes);
        }
        return P.write({ outputType: 'blob' });
      },
      toPdf: async prog => { const w = renderAllFixed(); w.style.cssText = 'position:fixed;left:-10000px;top:0'; document.body.appendChild(w); try { return await O.nodesToPdf([...w.children], (a, b) => prog(a + '/' + b)); } finally { w.remove(); } },
      printable: () => renderAllFixed()
    };
  }

  /* ---------- registros (formularios) ---------- */
  const FT = { texto: 'Texto', largo: 'Texto largo', numero: 'Número', fecha: 'Fecha', lista: 'Lista de opciones', sino: 'Sí / No' };
  function mountRegister(host, data, onChange) {
    data = data && data.fields ? data : JSON.parse(JSON.stringify(T.register.blank.data));
    let view = 'list', editing = null, filter = '';
    const fmt = (f, v) => v == null || v === '' ? '' : f.type === 'fecha' ? new Date(v + 'T00:00:00').toLocaleDateString('es-ES') : f.type === 'sino' ? (v ? 'Sí' : 'No') : f.type === 'numero' ? (+v).toLocaleString('es-ES', { maximumFractionDigits: 4 }) : String(v);
    function draw() {
      host.innerHTML = '';
      const tb = el('div', { class: 'tb' });
      const bAdd = el('button', { class: 'pri' }, '+ Añadir registro'); bAdd.onclick = () => { editing = {}; view = 'form'; draw(); };
      const bList = el('button', { class: view === 'list' ? 'on' : '' }, 'Registros (' + data.rows.length + ')'); bList.onclick = () => { view = 'list'; draw(); };
      const bDesign = el('button', { class: view === 'design' ? 'on' : '' }, 'Campos'); bDesign.onclick = () => { view = 'design'; draw(); };
      const search = el('input', { type: 'text', placeholder: 'Buscar…', class: 'rg-search' }); search.value = filter; search.oninput = () => { filter = search.value; drawList(listBox); };
      tb.append(bAdd, bList, bDesign); if (view === 'list') tb.append(search);
      host.appendChild(tb);
      const box = el('div', { class: 'rg-body' }); host.appendChild(box);
      let listBox = box;
      if (view === 'list') drawList(box); else if (view === 'form') drawForm(box); else drawDesign(box);
    }
    function drawList(box) {
      box.innerHTML = '';
      if (!data.rows.length) { box.appendChild(el('p', { class: 'note' }, 'Sin registros todavía. Pulsa «+ Añadir registro».')); return; }
      const wrap = el('div', { class: 'tablewrap' }); const t = el('table', { class: 'xl rg' });
      const hr = t.createTHead().insertRow(); data.fields.forEach(f => hr.appendChild(el('th', {}, f.name))); hr.appendChild(el('th', {}, ''));
      const tb = t.createTBody(); const ql = filter.toLocaleLowerCase('es');
      const rows = data.rows.filter(r => !ql || data.fields.some(f => fmt(f, r[f.id]).toLocaleLowerCase('es').includes(ql)));
      rows.forEach(r => {
        const tr = tb.insertRow(); data.fields.forEach(f => { const c = tr.insertCell(); c.textContent = fmt(f, r[f.id]); if (f.type === 'numero') c.className = 'num'; });
        const c = tr.insertCell(); const e = el('button', { class: 'mini' }, '✎'); e.onclick = () => { editing = r; view = 'form'; draw(); };
        const d = el('button', { class: 'mini' }, '🗑'); d.onclick = async () => { if (await G.confirmMsg('¿Eliminar este registro?')) { data.rows.splice(data.rows.indexOf(r), 1); onChange(); draw(); } };
        c.append(e, d);
      });
      if (data.fields.some(f => f.type === 'numero')) {
        const tr = tb.insertRow(); tr.className = 'tot';
        data.fields.forEach((f, k) => { const c = tr.insertCell(); if (f.type === 'numero') { c.textContent = rows.reduce((s, r) => s + (+r[f.id] || 0), 0).toLocaleString('es-ES', { maximumFractionDigits: 4 }); c.className = 'num'; } else if (k === 0) c.textContent = 'Total (' + rows.length + ')'; });
        tr.insertCell();
      }
      wrap.appendChild(t); box.appendChild(wrap);
    }
    function drawForm(box) {
      const r = editing || {}; const form = el('form', { class: 'rg-form' });
      for (const f of data.fields) {
        form.appendChild(el('label', { for: 'rf_' + f.id }, f.name));
        let i;
        if (f.type === 'largo') i = el('textarea');
        else if (f.type === 'lista') { i = el('select'); ['', ...String(f.options || '').split(',').map(s => s.trim()).filter(Boolean)].forEach(o => i.appendChild(el('option', { value: o }, o))); }
        else if (f.type === 'sino') { i = el('select'); [['', ''], ['1', 'Sí'], ['0', 'No']].forEach(([v, n]) => i.appendChild(el('option', { value: v }, n))); }
        else i = el('input', { type: f.type === 'numero' ? 'number' : f.type === 'fecha' ? 'date' : 'text', step: 'any' });
        i.id = 'rf_' + f.id; i.name = f.id;
        const v = r[f.id]; if (v != null) i.value = f.type === 'sino' ? (v ? '1' : '0') : v;
        if (f.type === 'fecha' && v == null && !editing.__id) i.value = new Date().toLocaleDateString('sv-SE');
        form.appendChild(i);
      }
      const row = el('div', { class: 'row' }); const ok = el('button', { class: 'pri', type: 'submit' }, 'Guardar registro'); const cancel = el('button', { type: 'button' }, 'Cancelar'); cancel.onclick = () => { view = 'list'; draw(); };
      row.append(ok, cancel); form.appendChild(row);
      form.onsubmit = e => {
        e.preventDefault(); const obj = editing && data.rows.includes(editing) ? editing : {};
        for (const f of data.fields) { const v = form.elements[f.id].value; obj[f.id] = v === '' ? null : f.type === 'numero' ? +v : f.type === 'sino' ? v === '1' : v; }
        if (!data.rows.includes(obj)) data.rows.push(obj);
        onChange(); editing = {}; status('Registro guardado.', 'ok');
        if (data.rows.includes(editing)) view = 'list'; else { form.reset(); view = 'list'; }
        draw();
      };
      box.appendChild(form); setTimeout(() => form.querySelector('input,select,textarea')?.focus(), 30);
    }
    function drawDesign(box) {
      box.appendChild(el('p', { class: 'note' }, 'Define las columnas del registro. Cambiar el tipo no borra los datos ya guardados.'));
      data.fields.forEach((f, k) => {
        const row = el('div', { class: 'row rg-field' });
        const n = el('input', { type: 'text' }); n.value = f.name; n.oninput = () => { f.name = n.value; onChange(); };
        const t = el('select'); Object.entries(FT).forEach(([v, nm]) => t.appendChild(el('option', { value: v }, nm))); t.value = f.type; t.onchange = () => { f.type = t.value; onChange(); draw(); };
        row.append(n, t);
        if (f.type === 'lista') { const o = el('input', { type: 'text', placeholder: 'Opciones separadas por comas' }); o.value = f.options || ''; o.oninput = () => { f.options = o.value; onChange(); }; row.appendChild(o); }
        const up = el('button', { class: 'mini' }, '↑'); up.onclick = () => { if (k > 0) { [data.fields[k - 1], data.fields[k]] = [data.fields[k], data.fields[k - 1]]; onChange(); draw(); } };
        const del = el('button', { class: 'mini' }, '🗑'); del.onclick = async () => { if (await G.confirmMsg('¿Eliminar el campo «' + f.name + '» y sus datos?')) { data.fields.splice(k, 1); data.rows.forEach(r => delete r[f.id]); onChange(); draw(); } };
        row.append(up, del); box.appendChild(row);
      });
      const add = el('button', {}, '+ Añadir campo'); add.onclick = () => { data.fields.push({ id: 'f' + Date.now().toString(36), name: 'Nuevo campo', type: 'texto' }); onChange(); draw(); };
      box.appendChild(add);
    }
    const aoa = () => [data.fields.map(f => f.name), ...data.rows.map(r => data.fields.map(f => { const v = r[f.id]; return v == null ? '' : f.type === 'fecha' ? new Date(v + 'T00:00:00') : f.type === 'sino' ? (v ? 'Sí' : 'No') : v; }))];
    function printable() { const d = el('div'); const t = el('table', { class: 'xl print-sheet' }); const cap = el('caption', {}, $('ofTitle').value); t.appendChild(cap); aoa().forEach((row, k) => { const tr = t.insertRow(); row.forEach(v => { const c = tr.insertCell(); c.textContent = v instanceof Date ? v.toLocaleDateString('es-ES') : String(v); if (k === 0) c.style.fontWeight = '700'; }); }); d.appendChild(t); return d; }
    draw();
    return {
      serialize: () => JSON.parse(JSON.stringify(data)),
      toXlsxBlob: () => { const X = G.XLSX; const ws = X.utils.aoa_to_sheet(aoa(), { cellDates: true, dateNF: 'dd/mm/yyyy' }); ws['!cols'] = data.fields.map(f => ({ wch: Math.max(12, f.name.length + 2, f.type === 'largo' ? 40 : 0) })); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Registro'); return new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })]); },
      toCsv: () => '﻿' + aoa().map(r => r.map(v => { const t = v instanceof Date ? v.toLocaleDateString('es-ES') : String(v); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(';')).join('\r\n'),
      toPdf: prog => O.flowToPdf(printable(), { margin: 40 }, (a, b) => prog(a + '/' + b)),
      printable
    };
  }

  /* Hoja de cálculo: PDF e impresión */
  const calcExtras = api => Object.assign(api, { toPdf: prog => O.flowToPdf(api.printable(), { margin: 40 }, (a, b) => prog(a + '/' + b)) });
  const origMount = G.Calc.mount;
  G.Calc.mount = async (...a) => calcExtras(await origMount(...a));

  /* ---------- importar a los editores y convertir lo que se está viendo ---------- */
  async function importToEditor(file) {
    const ext = (file.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
    const title = file.name.replace(/\.[^.]+$/, '');
    try {
      status('Preparando para editar…');
      if (/^(xlsx|xlsm|xls|ods|csv|tsv)$/.test(ext)) { const data = await G.Calc.importWorkbook(file); const doc = { id: O.Store.newId(), type: 'sheet', title, data }; await O.Store.put(doc); return openEditor(doc); }
      let html = '';
      if (/^(docx|docm|dotx)$/.test(ext)) {
        await O.need('lib/mammoth.browser.min.js');
        const r = await G.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage: G.mammoth.images.imgElement(img => img.read('base64').then(b => ({ src: 'data:' + img.contentType + ';base64,' + b }))) });
        html = r.value.replace(/<table>/g, '<table class="wt">');
      } else if (ext === 'pdf') {
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        for (let i = 1; i <= pdf.numPages; i++) { const tc = await (await pdf.getPage(i)).getTextContent(); const t = tc.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(''); html += t.replace(/([^.:;!?])\n(?=[a-záéíóúñ0-9(])/g, '$1 ').split(/\n+/).filter(s => s.trim()).map(s => '<p>' + esc(s.trim()) + '</p>').join('') + (i < pdf.numPages ? '<hr class="pb">' : ''); }
        if (!html.replace(/<[^>]+>/g, '').trim()) throw new Error('El PDF no tiene texto (es escaneado). Usa primero el OCR.');
      } else if (/^(md|markdown)$/.test(ext)) html = G.marked.parse(await file.text());
      else if (/^(html|htm)$/.test(ext)) html = await file.text();
      else html = (await file.text()).split(/\r?\n\r?\n/).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join('');
      const doc = { id: O.Store.newId(), type: 'text', title, data: { html: G.DOMPurify.sanitize(html) } };
      await O.Store.put(doc); openEditor(doc);
      status('Documento listo para editar. Se guarda solo en este dispositivo; expórtalo a Word o PDF cuando quieras.', 'ok');
    } catch (e) { console.error(e); status('No se pudo preparar para editar: ' + e.message, 'err'); }
  }
  const EDITABLE = /\.(docx|docm|dotx|xlsx|xlsm|xls|ods|csv|tsv|txt|md|markdown|html|htm|rtf|log|pdf)$/i;

  async function convertCurrent(kind, file) {
    const host = $('docInner'); const name = O.safeName(file.name.replace(/\.[^.]+$/, '')) + '.pdf';
    const prog = (a, b) => status('Convirtiendo a PDF… ' + a + ' de ' + b);
    let bytes;
    if (kind === 'docx' && host.querySelector('section.docx') && !host.querySelector('.reflow')) bytes = await O.nodesToPdf([...host.querySelectorAll('section.docx')], prog);
    else if (kind === 'pptx') { const sl = host.querySelectorAll('.pptx-preview-slide-wrapper'); bytes = sl.length ? await O.nodesToPdf([...sl], prog) : await O.flowToPdf(host, {}, prog); }
    else if (kind === 'sheet' || kind === 'csv') {
      const X = G.XLSX; const wb = kind === 'csv' ? null : X.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true });
      const box = el('div');
      if (wb) wb.SheetNames.forEach(n => { const h = el('div'); h.appendChild(el('h3', {}, n)); const t = el('div'); t.innerHTML = G.DOMPurify.sanitize(X.utils.sheet_to_html(wb.Sheets[n], { header: '', footer: '' })); t.querySelector('table')?.classList.add('xl', 'print-sheet'); h.appendChild(t); box.appendChild(h); });
      else box.appendChild(host.cloneNode(true));
      bytes = await O.flowToPdf(box, { margin: 36 }, prog);
    }
    else bytes = await O.flowToPdf(host.querySelector('.reflow section.docx')?.parentNode || host, {}, prog);
    return { bytes, name };
  }

  /* ---------- cableado con la interfaz del visor ---------- */
  function wire() {
    renderHome();
    $('bHome').onclick = () => G.App.showHome();
    $('bConvPdf').onclick = async () => {
      const A = G.App.state(); if (!A.file) return;
      try {
        const kind = G.DocViewer.kindOf(A.file);
        const { bytes, name } = await convertCurrent(kind, A.file);
        G.App.openFile(new File([bytes], name, { type: 'application/pdf' }));
        status('Convertido a PDF. Ya puedes descargarlo, compartirlo o firmarlo.', 'ok');
      } catch (e) { console.error(e); status('No se pudo convertir: ' + e.message, 'err'); }
    };
    $('bPrintDoc').onclick = () => { const A = G.App.state(); const node = A.mode === 'doc' ? $('docInner') : $('docInner'); if (A.mode !== 'doc' && !$('cPdfText').checked) return G.alertMsg('Para imprimir un PDF usa el botón «Descargar PDF» y ábrelo con tu visor, o activa «Ver el PDF como texto adaptable».'); O.printNode(node, G.DocViewer.kindOf(A.file || { name: '' }) === 'pptx'); };
    $('bEditDoc').onclick = () => { const A = G.App.state(); if (A.mode === 'doc' && A.file) return importToEditor(A.file); if (A.bytes) importToEditor(new File([A.bytes], A.name, { type: 'application/pdf' })); };
    $('cxPdf').onclick = async () => {
      try { const blobs = await G.ComicViewer.blobs(); const name = O.safeName(G.ComicViewer.name()) + '.pdf'; const bytes = await O.imagesToPdf(blobs, (a, b) => status('Convirtiendo a PDF… ' + a + ' de ' + b)); O.saveBlob(new Blob([bytes], { type: 'application/pdf' }), name); status('Cómic convertido a PDF: ' + name, 'ok'); }
      catch (e) { status('No se pudo convertir: ' + e.message, 'err'); }
    };
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();

  Object.assign(O, { openEditor, closeEditor, create, renderHome, importToEditor, EDITABLE });
})(window);
