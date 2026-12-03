/* Calc — hoja de cálculo con HyperFormula (fórmulas, varias hojas, referencias cruzadas). */
(function (G) {
  'use strict';
  const O = () => G.Office;
  let ES = null, ES2EN = null;
  async function ready() {
    await O().need('lib/hyperformula.full.min.js');
    if (!G.HyperFormula.languages || !G.HyperFormula.languages.esES) await O().need('lib/hf-esES.js');
    if (!ES) {
      ES = G.HyperFormula.languages.esES.functions; ES2EN = {};
      for (const [en, es] of Object.entries(ES)) ES2EN[es.toUpperCase()] = en;
    }
  }
  const colName = c => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; };
  // Fórmula en español (SUMA; ;) ⇄ interna (SUM, ,)
  function mapOutsideStrings(f, fn) { return f.split(/("(?:[^"]|"")*")/).map((p, i) => i % 2 ? p : fn(p)).join(''); }
  const toEN = f => mapOutsideStrings(f, p => p.replace(/([A-ZÁÉÍÓÚÑa-záéíóúñ][A-ZÁÉÍÓÚÑa-záéíóúñ0-9.]*)\s*\(/g, (m, n) => (ES2EN[n.toUpperCase()] || n.toUpperCase()) + '(').replace(/;/g, ','));
  const toES = f => mapOutsideStrings(f, p => p.replace(/,/g, ';').replace(/([A-Z][A-Z0-9.]*)\(/g, (m, n) => (ES[n] || n) + '('));
  const NUMFMT = { gen: 'General', n2: '#,##0.00', n0: '#,##0', pct: '0.00%', eur: '#,##0.00 €', date: 'dd/mm/yyyy' };

  function parseInput(raw) {
    const s = String(raw).trim();
    if (s === '') return { v: null };
    if (s.startsWith('=')) return { v: '=' + toEN(s.slice(1)) };
    if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(s)) return { v: +s.replace(/\./g, '').replace(',', '.') };
    if (/^-?\d+(\.\d+)?$/.test(s)) return { v: +s };
    if (/^-?\d+([.,]\d+)?\s*%$/.test(s)) return { v: +s.replace('%', '').replace(',', '.') / 100, fmt: 'pct' };
    if (/^-?\d+([.,]\d+)?\s*€$/.test(s)) return { v: +s.replace(/[€\s]/g, '').replace(',', '.'), fmt: 'eur' };
    const d = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
    if (d) { const y = d[3].length === 2 ? 2000 + +d[3] : +d[3]; return { v: excelDate(new Date(Date.UTC(y, d[2] - 1, d[1]))), fmt: 'date' }; }
    return { v: s };
  }
  const excelDate = dt => Math.round(dt.getTime() / 86400000 + 25569);
  const fromExcelDate = n => new Date((n - 25569) * 86400000);

  function fmtValue(v, fmt) {
    if (v == null || v === '') return '';
    if (typeof v === 'object' && v.value) return v.value; // error
    if (typeof v === 'boolean') return v ? 'VERDADERO' : 'FALSO';
    if (typeof v !== 'number') return String(v);
    if (fmt === 'date') return fromExcelDate(v).toLocaleDateString('es-ES', { timeZone: 'UTC' });
    if (fmt === 'pct') return (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' %';
    if (fmt === 'eur') return v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    if (fmt === 'n2') return v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (fmt === 'n0') return v.toLocaleString('es-ES', { maximumFractionDigits: 0 });
    return v.toLocaleString('es-ES', { maximumFractionDigits: 10, useGrouping: Math.abs(v) >= 10000 });
  }

  /** Crea el editor dentro de host. data: {sheets:[{name, cells:{"r,c":valor}, style:{"r,c":{b,al,bg,fmt}}, colW:{c:px}, rows, cols}]} */
  async function mount(host, data, onChange) {
    await ready();
    const H = G.HyperFormula;
    data = data && data.sheets ? data : { sheets: [{ name: 'Hoja1', cells: {}, style: {}, colW: {}, rows: 60, cols: 12 }] };
    const sheetsObj = {};
    for (const sh of data.sheets) {
      const arr = [];
      for (const [k, v] of Object.entries(sh.cells || {})) { const [r, c] = k.split(',').map(Number); (arr[r] = arr[r] || [])[c] = v; }
      for (let r = 0; r < arr.length; r++) if (!arr[r]) arr[r] = [];
      sheetsObj[sh.name] = arr;
    }
    const hf = H.buildFromSheets(sheetsObj, { licenseKey: 'gpl-v3', dateFormats: ['DD/MM/YYYY', 'DD/MM/YY', 'YYYY-MM-DD'], useArrayArithmetic: true, precisionRounding: 10 });
    const meta = data.sheets.map(s => ({ name: s.name, style: s.style || {}, colW: s.colW || {}, rows: s.rows || 60, cols: s.cols || 12 }));
    let si = 0, sel = { r: 0, c: 0 }, anchor = null;
    host.innerHTML = `
      <div class="ct-bar"><span class="ct-ref" id="ctRef">A1</span><input type="text" id="ctIn" class="ct-in" autocomplete="off" spellcheck="false" placeholder="Valor o fórmula, p. ej. =SUMA(B2:B10)"></div>
      <div class="tb" id="ctTools">
        <button data-a="b" title="Negrita"><b>N</b></button>
        <button data-a="al-left" title="Alinear izquierda">⟸</button><button data-a="al-center" title="Centrar">≡</button><button data-a="al-right" title="Alinear derecha">⟹</button>
        <label class="clr" title="Color de fondo">▧<input type="color" id="ctBg" value="#fff3b0"></label><button data-a="nobg" title="Quitar fondo">⌫▧</button>
        <select id="ctFmt" title="Formato de número"><option value="gen">General</option><option value="n2">1.234,56</option><option value="n0">1.235</option><option value="pct">%</option><option value="eur">€</option><option value="date">Fecha</option></select>
        <button data-a="sum" title="Autosuma">Σ</button>
        <button data-a="row+" title="Insertar fila encima">+ Fila</button><button data-a="row-" title="Eliminar fila">− Fila</button>
        <button data-a="col+" title="Insertar columna a la izquierda">+ Col</button><button data-a="col-" title="Eliminar columna">− Col</button>
        <button data-a="wide" title="Ensanchar columna">↔+</button><button data-a="narrow" title="Estrechar columna">↔−</button>
        <button data-a="undo" title="Deshacer">↶</button><button data-a="redo" title="Rehacer">↷</button>
      </div>
      <div class="ct-grid" id="ctGrid" tabindex="0"></div>
      <div class="ct-foot"><div class="ct-tabs" id="ctTabs"></div><button data-a="addsheet" id="ctAdd" title="Nueva hoja">+ Hoja</button><button id="ctMore">+ 50 filas</button><span id="ctSum" class="note"></span></div>`;
    const $ = s => host.querySelector(s);
    const grid = $('#ctGrid'), inp = $('#ctIn');
    const key = (r, c) => r + ',' + c;
    const st = () => meta[si];
    const addr = (r, c) => ({ sheet: si, row: r, col: c });

    function render() {
      const m = st(); const dims = hf.getSheetDimensions(si);
      m.rows = Math.max(m.rows, dims.height + 5); m.cols = Math.max(m.cols, dims.width + 2);
      let h = '<table class="ct"><colgroup><col style="width:44px">';
      for (let c = 0; c < m.cols; c++) h += `<col style="width:${m.colW[c] || 96}px">`;
      h += '</colgroup><thead><tr><th class="corner"></th>';
      for (let c = 0; c < m.cols; c++) h += `<th data-c="${c}">${colName(c)}</th>`;
      h += '</tr></thead><tbody>';
      for (let r = 0; r < m.rows; r++) {
        h += `<tr><th data-r="${r}">${r + 1}</th>`;
        for (let c = 0; c < m.cols; c++) h += `<td data-r="${r}" data-c="${c}"></td>`;
        h += '</tr>';
      }
      grid.innerHTML = h + '</tbody></table>';
      paintAll(); renderTabs(); select(sel.r, sel.c, true);
    }
    function td(r, c) { return grid.querySelector(`td[data-r="${r}"][data-c="${c}"]`); }
    function paint(r, c) {
      const el = td(r, c); if (!el) return;
      const s = st().style[key(r, c)] || {};
      const v = hf.getCellValue(addr(r, c));
      let fmt = s.fmt;
      if (!fmt) { try { const t = hf.getCellValueDetailedType(addr(r, c)); if (t === 'NUMBER_DATE') fmt = 'date'; else if (t === 'NUMBER_PERCENT') fmt = 'pct'; else if (t === 'NUMBER_CURRENCY') fmt = 'eur'; } catch (e) {} }
      el.textContent = fmtValue(v, fmt);
      el.className = (typeof v === 'number' ? 'num' : '') + (v && typeof v === 'object' ? ' err' : '') + (s.b ? ' b' : '') + (s.al ? ' al-' + s.al : '');
      el.style.background = s.bg || '';
    }
    function paintAll() { const m = st(); for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) paint(r, c); }
    function inRange(r, c) { if (!anchor) return r === sel.r && c === sel.c; return r >= Math.min(anchor.r, sel.r) && r <= Math.max(anchor.r, sel.r) && c >= Math.min(anchor.c, sel.c) && c <= Math.max(anchor.c, sel.c); }
    function range() { const a = anchor || sel; return { r0: Math.min(a.r, sel.r), r1: Math.max(a.r, sel.r), c0: Math.min(a.c, sel.c), c1: Math.max(a.c, sel.c) }; }
    function select(r, c, keepAnchor) {
      grid.querySelectorAll('td.csel,td.crng').forEach(e => e.classList.remove('csel', 'crng'));
      sel = { r: Math.max(0, r), c: Math.max(0, c) };
      if (!keepAnchor) anchor = null;
      const R = range(); for (let i = R.r0; i <= R.r1; i++) for (let j = R.c0; j <= R.c1; j++) { const e = td(i, j); if (e) e.classList.add('crng'); }
      const e = td(sel.r, sel.c); if (e) { e.classList.add('csel'); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      $('#ctRef').textContent = colName(sel.c) + (sel.r + 1) + (anchor ? ':' + colName(anchor.c) + (anchor.r + 1) : '');
      const f = hf.getCellFormula(addr(sel.r, sel.c));
      const raw = hf.getCellSerialized(addr(sel.r, sel.c));
      const sty = st().style[key(sel.r, sel.c)] || {};
      inp.value = f ? '=' + toES(f.slice(1)) : raw == null ? '' : typeof raw === 'number' ? (sty.fmt === 'date' ? fromExcelDate(raw).toLocaleDateString('es-ES', { timeZone: 'UTC' }) : String(raw).replace('.', ',')) : String(raw);
      $('#ctFmt').value = sty.fmt || 'gen';
      // suma de selección
      let s = 0, n = 0; for (let i = R.r0; i <= R.r1; i++) for (let j = R.c0; j <= R.c1; j++) { const v = hf.getCellValue(addr(i, j)); if (typeof v === 'number') { s += v; n++; } }
      $('#ctSum').textContent = n > 1 ? 'Suma: ' + fmtValue(s) + ' · Recuento: ' + n + ' · Promedio: ' + fmtValue(s / n) : '';
    }
    function changed() { onChange && onChange(); }
    function commit(val, move) {
      const p = parseInput(val);
      try { hf.setCellContents(addr(sel.r, sel.c), [[p.v]]); }
      catch (e) { G.alertMsg && G.alertMsg('Fórmula no válida: ' + e.message); return; }
      if (p.fmt) { const k = key(sel.r, sel.c); st().style[k] = Object.assign(st().style[k] || {}, { fmt: p.fmt }); }
      paintAll(); changed();
      if (move === 'down') select(sel.r + 1, sel.c); else if (move === 'right') select(sel.r, sel.c + 1); else select(sel.r, sel.c);
    }
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); commit(inp.value, 'down'); grid.focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); commit(inp.value, 'right'); grid.focus(); }
      else if (e.key === 'Escape') { select(sel.r, sel.c); grid.focus(); }
    });
    let down = false;
    grid.addEventListener('pointerdown', e => {
      const t = e.target.closest('td'); if (!t) return;
      const r = +t.dataset.r, c = +t.dataset.c;
      if (document.activeElement === inp && inp.value.startsWith('=') && inp.value !== '=' + toES((hf.getCellFormula(addr(sel.r, sel.c)) || '=').slice(1))) {
        e.preventDefault(); inp.setRangeText(colName(c) + (r + 1), inp.selectionStart, inp.selectionEnd, 'end'); inp.focus(); return; // referencia al escribir fórmula
      }
      const again = r === sel.r && c === sel.c && !anchor;
      if (e.shiftKey) { if (!anchor) anchor = { ...sel }; select(r, c, true); }
      else { select(r, c); anchor = { r, c }; down = true; }
      if (again && e.pointerType !== 'mouse') { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    grid.addEventListener('pointerover', e => { if (!down || e.pointerType !== 'mouse') return; const t = e.target.closest('td'); if (t) select(+t.dataset.r, +t.dataset.c, true); });
    document.addEventListener('pointerup', () => { down = false; if (anchor && anchor.r === sel.r && anchor.c === sel.c) anchor = null; });
    grid.addEventListener('dblclick', e => { if (e.target.closest('td')) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } });
    grid.addEventListener('keydown', e => {
      if (e.target !== grid) return;
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (mv) { e.preventDefault(); if (e.shiftKey && !anchor) anchor = { ...sel }; select(sel.r + mv[0], sel.c + mv[1], e.shiftKey); return; }
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); inp.focus(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const R = range(); for (let i = R.r0; i <= R.r1; i++) for (let j = R.c0; j <= R.c1; j++) hf.setCellContents(addr(i, j), [[null]]); paintAll(); select(sel.r, sel.c, true); changed(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); act('undo'); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); act('redo'); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { copySel(); return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); inp.value = e.key; inp.focus(); }
    });
    function copySel() { const R = range(); const rows = []; for (let i = R.r0; i <= R.r1; i++) { const row = []; for (let j = R.c0; j <= R.c1; j++) row.push(td(i, j)?.textContent || ''); rows.push(row.join('\t')); } navigator.clipboard?.writeText(rows.join('\n')).catch(() => {}); }
    grid.addEventListener('paste', e => {
      const t = e.clipboardData.getData('text/plain'); if (!t) return; e.preventDefault();
      t.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, i) => line.split('\t').forEach((v, j) => { const p = parseInput(v); hf.setCellContents(addr(sel.r + i, sel.c + j), [[p.v]]); }));
      paintAll(); select(sel.r, sel.c); changed();
    });
    function styleRange(fn) { const R = range(); for (let i = R.r0; i <= R.r1; i++) for (let j = R.c0; j <= R.c1; j++) { const k = key(i, j); st().style[k] = fn(Object.assign({}, st().style[k] || {})); paint(i, j); } changed(); }
    function shiftStyles(dim, at, delta) {
      const m = st(); const ns = {};
      for (const [k, v] of Object.entries(m.style)) { let [r, c] = k.split(',').map(Number); if (dim === 'r' && r >= at) r += delta; if (dim === 'c' && c >= at) c += delta; if (r >= 0 && c >= 0 && !(delta < 0 && (dim === 'r' ? r === at - 1 : c === at - 1) && false)) ns[key(r, c)] = v; }
      m.style = ns;
    }
    function act(a) {
      const m = st();
      if (a === 'b') { const on = !(st().style[key(sel.r, sel.c)] || {}).b; styleRange(s => (s.b = on, s)); }
      else if (a.startsWith('al-')) styleRange(s => (s.al = a.slice(3), s));
      else if (a === 'nobg') styleRange(s => (delete s.bg, s));
      else if (a === 'sum') {
        let r = sel.r - 1; while (r >= 0 && typeof hf.getCellValue(addr(r, sel.c)) === 'number') r--;
        const from = r + 1; if (from < sel.r) commit('=SUMA(' + colName(sel.c) + (from + 1) + ':' + colName(sel.c) + sel.r + ')');
        else { inp.value = '=SUMA()'; inp.focus(); inp.setSelectionRange(6, 6); }
      }
      else if (a === 'row+') { hf.addRows(si, [sel.r, 1]); shiftStyles('r', sel.r, 1); m.rows++; render(); changed(); }
      else if (a === 'row-') { hf.removeRows(si, [sel.r, 1]); for (const k of Object.keys(m.style)) if (+k.split(',')[0] === sel.r) delete m.style[k]; shiftStyles('r', sel.r + 1, -1); render(); changed(); }
      else if (a === 'col+') { hf.addColumns(si, [sel.c, 1]); shiftStyles('c', sel.c, 1); m.cols++; render(); changed(); }
      else if (a === 'col-') { hf.removeColumns(si, [sel.c, 1]); for (const k of Object.keys(m.style)) if (+k.split(',')[1] === sel.c) delete m.style[k]; shiftStyles('c', sel.c + 1, -1); render(); changed(); }
      else if (a === 'wide' || a === 'narrow') { const R = range(); for (let j = R.c0; j <= R.c1; j++) m.colW[j] = Math.max(40, Math.min(600, (m.colW[j] || 96) + (a === 'wide' ? 32 : -24))); render(); changed(); }
      else if (a === 'undo' && hf.isThereSomethingToUndo()) { hf.undo(); paintAll(); select(sel.r, sel.c); changed(); }
      else if (a === 'redo' && hf.isThereSomethingToRedo()) { hf.redo(); paintAll(); select(sel.r, sel.c); changed(); }
      else if (a === 'addsheet') {
        let n = hf.countSheets() + 1, name; do { name = 'Hoja' + n++; } while (hf.doesSheetExist(name));
        hf.addSheet(name); meta.push({ name, style: {}, colW: {}, rows: 60, cols: 12 }); si = meta.length - 1; sel = { r: 0, c: 0 }; render(); changed();
      }
    }
    $('#ctTools').addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(b.dataset.a); });
    $('#ctAdd').onclick = () => act('addsheet');
    $('#ctMore').onclick = () => { st().rows += 50; render(); };
    $('#ctBg').addEventListener('input', () => styleRange(s => (s.bg = $('#ctBg').value, s)));
    $('#ctFmt').onchange = () => { const f = $('#ctFmt').value; styleRange(s => (f === 'gen' ? delete s.fmt : s.fmt = f, s)); };
    function renderTabs() {
      const t = $('#ctTabs'); t.innerHTML = '';
      meta.forEach((m, i) => {
        const b = document.createElement('button'); b.textContent = m.name; b.className = i === si ? 'on' : '';
        b.onclick = () => { if (i === si) return; si = i; sel = { r: 0, c: 0 }; anchor = null; render(); };
        b.ondblclick = async () => {
          const nn = await G.promptMsg('Nombre de la hoja', m.name); if (!nn || nn === m.name) return;
          if (hf.doesSheetExist(nn)) return G.alertMsg('Ya existe una hoja con ese nombre.');
          hf.renameSheet(i, nn); m.name = nn; renderTabs(); changed();
        };
        b.oncontextmenu = async e => { e.preventDefault(); if (meta.length < 2) return; if (await G.confirmMsg('¿Eliminar la hoja «' + m.name + '»? Las fórmulas que la usen darán error.')) { hf.removeSheet(i); meta.splice(i, 1); si = 0; render(); changed(); } };
        t.appendChild(b);
      });
    }
    render(); grid.focus();

    function serialize() {
      return { sheets: meta.map((m, i) => {
        const cells = {}; const vals = hf.getSheetSerialized(i);
        vals.forEach((row, r) => row && row.forEach((v, c) => { if (v !== null && v !== undefined && v !== '') cells[key(r, c)] = v; }));
        return { name: m.name, cells, style: m.style, colW: m.colW, rows: m.rows, cols: m.cols };
      }) };
    }
    function toXlsxBlob() {
      const X = G.XLSX; const wb = X.utils.book_new();
      meta.forEach((m, i) => {
        const ws = {}; const dims = hf.getSheetDimensions(i); const ser = hf.getSheetSerialized(i);
        for (let r = 0; r < dims.height; r++) for (let c = 0; c < dims.width; c++) {
          const s = ser[r] && ser[r][c]; if (s === null || s === undefined || s === '') continue;
          const v = hf.getCellValue({ sheet: i, row: r, col: c }); const sty = m.style[key(r, c)] || {};
          const cell = {};
          if (typeof s === 'string' && s.startsWith('=')) cell.f = s.slice(1);
          if (typeof v === 'number') { cell.t = 'n'; cell.v = v; } else if (typeof v === 'boolean') { cell.t = 'b'; cell.v = v; } else if (v && typeof v === 'object') { cell.t = 'e'; cell.v = 0x07; } else { cell.t = 's'; cell.v = v == null ? '' : String(v); }
          if (sty.fmt) cell.z = NUMFMT[sty.fmt];
          ws[X.utils.encode_cell({ r, c })] = cell;
        }
        ws['!ref'] = X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, dims.height - 1), c: Math.max(0, dims.width - 1) } });
        ws['!cols'] = Array.from({ length: Math.max(dims.width, 1) }, (_, c) => ({ wpx: m.colW[c] || 96 }));
        X.utils.book_append_sheet(wb, ws, m.name.slice(0, 31));
      });
      return new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    function toCsv() { const dims = hf.getSheetDimensions(si); const rows = []; for (let r = 0; r < dims.height; r++) { const row = []; for (let c = 0; c < dims.width; c++) { const t = fmtValue(hf.getCellValue(addr(r, c)), (st().style[key(r, c)] || {}).fmt); row.push(/[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); } rows.push(row.join(';')); } return '﻿' + rows.join('\r\n'); }
    function printable() { // tabla de la hoja activa con el rango usado
      const dims = hf.getSheetDimensions(si); const t = document.createElement('table'); t.className = 'xl print-sheet';
      const cap = document.createElement('caption'); cap.textContent = st().name; t.appendChild(cap);
      for (let r = 0; r < Math.max(1, dims.height); r++) { const tr = t.insertRow(); for (let c = 0; c < Math.max(1, dims.width); c++) { const s = st().style[key(r, c)] || {}; const tdd = tr.insertCell(); const v = hf.getCellValue(addr(r, c)); tdd.textContent = fmtValue(v, s.fmt); if (typeof v === 'number') tdd.style.textAlign = 'right'; if (s.al) tdd.style.textAlign = s.al; if (s.b) tdd.style.fontWeight = '700'; if (s.bg) tdd.style.background = s.bg; } }
      const w = document.createElement('div'); w.appendChild(t); return w;
    }
    return { serialize, toXlsxBlob, toCsv, printable, destroy: () => hf.destroy() };
  }

  /** xlsx/xls/ods/csv → datos del editor */
  async function importWorkbook(file) {
    await ready();
    const X = G.XLSX; const buf = new Uint8Array(await file.arrayBuffer());
    let wb;
    if (/\.(csv|tsv)$/i.test(file.name)) { const t = G.DocViewer ? null : null; const text = new TextDecoder('utf-8').decode(buf); const first = text.split(/\r?\n/, 1)[0]; const FS = [';', ',', '\t'].reduce((b, c) => first.split(c).length > first.split(b).length ? c : b, ';'); wb = X.read(text, { type: 'string', FS, raw: true }); }
    else wb = X.read(buf, { type: 'array', cellFormula: true, cellNF: true, cellDates: false });
    return { sheets: wb.SheetNames.map(n => {
      const ws = wb.Sheets[n]; const cells = {}, style = {}, colW = {};
      if (ws['!ref']) {
        const R = X.utils.decode_range(ws['!ref']);
        for (let r = R.s.r; r <= Math.min(R.e.r, 5000); r++) for (let c = R.s.c; c <= Math.min(R.e.c, 200); c++) {
          const cell = ws[X.utils.encode_cell({ r, c })]; if (!cell) continue;
          if (cell.f) cells[r + ',' + c] = '=' + cell.f;
          else if (cell.t === 'n') { cells[r + ',' + c] = cell.v; const z = String(cell.z || ''); if (/[dmy]{2}/i.test(z) && !/0\.0/.test(z)) style[r + ',' + c] = { fmt: 'date' }; else if (/%/.test(z)) style[r + ',' + c] = { fmt: 'pct' }; else if (/€/.test(z)) style[r + ',' + c] = { fmt: 'eur' }; else if (/0\.00/.test(z)) style[r + ',' + c] = { fmt: 'n2' }; }
          else if (cell.t === 'b') cells[r + ',' + c] = cell.v;
          else if (cell.t === 'd') { cells[r + ',' + c] = excelDate(cell.v); style[r + ',' + c] = { fmt: 'date' }; }
          else if (cell.v != null) { const s = String(cell.w ?? cell.v); const p = /\.(csv|tsv)$/i.test(file.name) ? parseInput(s) : { v: s }; cells[r + ',' + c] = p.v; if (p.fmt) style[r + ',' + c] = { fmt: p.fmt }; }
        }
        (ws['!cols'] || []).forEach((cw, c) => { if (cw && (cw.wpx || cw.wch)) colW[c] = Math.round(cw.wpx || cw.wch * 7.5); });
      }
      return { name: n, cells, style, colW, rows: 60, cols: 12 };
    }) };
  }

  G.Calc = { mount, importWorkbook, ready };
})(window);
