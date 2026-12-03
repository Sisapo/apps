/* DocViewer — visor de documentos no PDF, 100 % local.
   Usa docx-preview, SheetJS, pptx-preview, JSZip, marked y DOMPurify. */
(function (G) {
  'use strict';
  const EXT = {
    docx: 'docx', docm: 'docx', dotx: 'docx',
    xlsx: 'sheet', xlsm: 'sheet', xls: 'sheet', xlsb: 'sheet', ods: 'sheet', csv: 'csv', tsv: 'csv',
    pptx: 'pptx', ppsx: 'pptx', pptm: 'pptx',
    odt: 'odf', odp: 'odf', epub: 'epub', rtf: 'rtf',
    md: 'md', markdown: 'md', html: 'html', htm: 'html', xhtml: 'html',
    json: 'json', xml: 'code', svg: 'code', txt: 'text', log: 'text', ini: 'text', cfg: 'text', conf: 'text', yaml: 'code', yml: 'code',
    js: 'code', css: 'code', py: 'code', sql: 'code', srt: 'text', vtt: 'text', tex: 'code',
    doc: 'legacy', ppt: 'legacy'
  };
  const NAMES = { docx: 'Documento de Word', sheet: 'Hoja de cálculo', csv: 'Datos CSV', pptx: 'Presentación de PowerPoint', odf: 'Documento OpenDocument',
    epub: 'Libro EPUB', rtf: 'Texto enriquecido (RTF)', md: 'Markdown', html: 'Página HTML', json: 'JSON', code: 'Texto con formato', text: 'Texto', legacy: 'Formato antiguo de Office' };
  const ext = n => (n.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const kindOf = f => EXT[ext(f.name)] || (/^text\//.test(f.type) ? 'text' : null);

  function decodeText(u8) {
    if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder('utf-8').decode(u8.subarray(3));
    if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { return new TextDecoder('windows-1252').decode(u8); }
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clean = html => G.DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed'], FORBID_ATTR: ['style'] });

  async function open(file, host, opts = {}) {
    const kind = kindOf(file);
    if (!kind) throw new Error('Formato no reconocido: .' + (ext(file.name) || '?'));
    const buf = new Uint8Array(await file.arrayBuffer());
    host.innerHTML = '';
    const info = { kind, label: NAMES[kind], parts: 0, note: '' };
    if (kind === 'docx') await renderDocx(buf, host, info, opts);
    else if (kind === 'sheet' || kind === 'csv') renderSheet(buf, host, info, kind, file.name);
    else if (kind === 'pptx') await renderPptx(buf, host, info);
    else if (kind === 'odf') await renderOdf(buf, host, info);
    else if (kind === 'epub') await renderEpub(buf, host, info);
    else if (kind === 'rtf') textView(host, rtfToText(decodeText(buf)), info);
    else if (kind === 'md') { const d = el('article', 'reader md'); d.innerHTML = clean(G.marked.parse(decodeText(buf))); host.appendChild(d); }
    else if (kind === 'html') { const d = el('article', 'reader'); d.innerHTML = clean(decodeText(buf)); host.appendChild(d); }
    else if (kind === 'json') { let t = decodeText(buf); try { t = JSON.stringify(JSON.parse(t), null, 2); } catch (e) { info.note = 'JSON no válido: se muestra tal cual.'; } host.appendChild(el('pre', 'reader code', t)); }
    else if (kind === 'code') host.appendChild(el('pre', 'reader code', decodeText(buf)));
    else if (kind === 'text') textView(host, decodeText(buf), info);
    else if (kind === 'legacy') { info.note = 'Formato binario antiguo (.' + ext(file.name) + '): se muestra solo el texto aproximado. Para ver el formato, guárdalo como .docx o .pptx.'; textView(host, legacyText(buf), info); }
    info.text = host.innerText;
    return info;
  }

  function textView(host, txt, info) {
    const a = el('article', 'reader');
    for (const para of txt.replace(/\r\n?/g, '\n').split(/\n{2,}/)) { const p = el('p', null); p.textContent = para; a.appendChild(p); }
    host.appendChild(a);
  }

  async function renderDocx(buf, host, info, opts) {
    const box = el('div', 'docxbox' + (opts.reflow ? ' reflow' : ''));
    host.appendChild(box);
    await (G.docxPreview || G.docx).renderAsync(buf, box, null, { inWrapper: true, breakPages: !opts.reflow, ignoreLastRenderedPageBreak: true, renderHeaders: !opts.reflow, renderFooters: !opts.reflow,
      renderFootnotes: true, renderEndnotes: true, useBase64URL: true, experimental: true });
    info.parts = box.querySelectorAll('section.docx').length;
  }

  function renderSheet(buf, host, info, kind, name) {
    const X = G.XLSX;
    let wb;
    if (kind === 'csv') {
      const t = decodeText(buf);
      const first = t.split(/\r?\n/, 1)[0] || '';
      const cand = [/\.tsv$/i.test(name) ? '\t' : null, ';', ',', '\t', '|'].filter(Boolean);
      const FS = cand.reduce((b, c) => (first.split(c).length > first.split(b).length ? c : b), cand[0]);
      wb = X.read(t, { type: 'string', FS, raw: true });
      info.note = 'Separador detectado: ' + ({ ';': 'punto y coma', ',': 'coma', '\t': 'tabulador', '|': 'barra' }[FS]);
    } else wb = X.read(buf, { type: 'array', cellDates: true, cellNF: true });
    info.parts = wb.SheetNames.length;
    const tabs = el('div', 'sheettabs'); const body = el('div', 'sheetbody');
    host.append(tabs, body);
    const show = i => {
      [...tabs.children].forEach((b, k) => b.classList.toggle('on', k === i));
      const ws = wb.Sheets[wb.SheetNames[i]]; body.innerHTML = '';
      if (!ws || !ws['!ref']) { body.appendChild(el('p', 'note', 'Hoja vacía.')); return; }
      const r = X.utils.decode_range(ws['!ref']); const LIM = 3000; let cut = false;
      const ref0 = ws['!ref'];
      if (r.e.r - r.s.r > LIM) { r.e.r = r.s.r + LIM; ws['!ref'] = X.utils.encode_range(r); cut = true; }
      const html = X.utils.sheet_to_html(ws, { header: '', footer: '' });
      ws['!ref'] = ref0;
      const wrap = el('div', 'tablewrap'); wrap.innerHTML = clean(html); body.appendChild(wrap);
      const t = wrap.querySelector('table'); if (t) t.className = 'xl';
      if (cut) body.appendChild(el('p', 'note', 'Se muestran las primeras ' + LIM + ' filas de ' + (X.utils.decode_range(ref0).e.r + 1) + '.'));
    };
    wb.SheetNames.forEach((n, i) => { const b = el('button', null, n); b.onclick = () => show(i); tabs.appendChild(b); });
    if (wb.SheetNames.length < 2) tabs.classList.add('hide');
    show(0);
    // texto completo para búsquedas / IA
    info.sheetsText = wb.SheetNames.map(n => '[Hoja ' + n + ']\n' + X.utils.sheet_to_csv(wb.Sheets[n], { FS: '\t' })).join('\n\n');
  }

  async function renderPptx(buf, host, info) {
    const box = el('div', 'pptxbox'); host.appendChild(box);
    const w = Math.max(280, Math.min(1100, host.clientWidth - 24));
    const p = G.pptxPreview.init(box, { width: w, height: Math.round(w * 9 / 16), mode: 'list' });
    await p.preview(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    info.parts = box.querySelectorAll('.pptx-preview-slide-wrapper, [class*=slide-wrapper]').length || 0;
  }

  async function renderOdf(buf, host, info) {
    const zip = await G.JSZip.loadAsync(buf);
    const xml = new DOMParser().parseFromString(await zip.file('content.xml').async('string'), 'application/xml');
    const a = el('article', 'reader'); host.appendChild(a);
    let slide = 0;
    const walk = (node, out) => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { out.appendChild(document.createTextNode(n.nodeValue)); continue; }
        if (n.nodeType !== 1) continue;
        const ln = n.localName; let target = out;
        if (ln === 'h') target = out.appendChild(el('h3'));
        else if (ln === 'p') target = out.appendChild(el('p'));
        else if (ln === 'list') target = out.appendChild(el('ul'));
        else if (ln === 'list-item') target = out.appendChild(el('li'));
        else if (ln === 'table') target = out.appendChild(el('table', 'xl'));
        else if (ln === 'table-row') target = out.appendChild(el('tr'));
        else if (ln === 'table-cell') target = out.appendChild(el('td'));
        else if (ln === 'page') { slide++; const s = out.appendChild(el('section', 'slide')); s.appendChild(el('h4', null, 'Diapositiva ' + slide)); target = s; }
        else if (ln === 's') { out.appendChild(document.createTextNode(' '.repeat(+n.getAttribute('text:c') || 1))); continue; }
        else if (ln === 'tab') { out.appendChild(document.createTextNode('\t')); continue; }
        else if (ln === 'line-break') { out.appendChild(el('br')); continue; }
        else if (/^(annotation|tracked-changes|forms|scripts|font-face-decls|automatic-styles)$/.test(ln)) continue;
        walk(n, target);
      }
    };
    walk(xml.documentElement, a);
    info.parts = slide;
  }

  async function renderEpub(buf, host, info) {
    const zip = await G.JSZip.loadAsync(buf);
    const cont = new DOMParser().parseFromString(await zip.file('META-INF/container.xml').async('string'), 'application/xml');
    const opfPath = cont.querySelector('rootfile').getAttribute('full-path');
    const base = opfPath.includes('/') ? opfPath.replace(/[^/]+$/, '') : '';
    const opf = new DOMParser().parseFromString(await zip.file(opfPath).async('string'), 'application/xml');
    const items = {}; opf.querySelectorAll('manifest > item').forEach(i => items[i.getAttribute('id')] = i.getAttribute('href'));
    const title = opf.querySelector('metadata > title, metadata title'); if (title) host.appendChild(el('h2', 'booktitle', title.textContent));
    const resolve = (from, rel) => { const parts = (from.replace(/[^/]+$/, '') + rel).split('/'); const out = []; for (const p of parts) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); } return out.join('/'); };
    const spine = [...opf.querySelectorAll('spine > itemref')].map(r => items[r.getAttribute('idref')]).filter(Boolean);
    for (const href of spine) {
      const path = base + decodeURIComponent(href.split('#')[0]);
      const f = zip.file(path); if (!f) continue;
      const doc = new DOMParser().parseFromString(await f.async('string'), 'application/xhtml+xml');
      const bodyEl = doc.querySelector('body'); if (!bodyEl) continue;
      for (const img of bodyEl.querySelectorAll('img, image')) {
        const attr = img.hasAttribute('src') ? 'src' : (img.hasAttribute('href') ? 'href' : 'xlink:href');
        const src = img.getAttribute(attr) || img.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
        const zf = src && zip.file(resolve(path, src));
        if (zf) { const blob = await zf.async('blob'); const u = URL.createObjectURL(blob); img.setAttribute('src', u); if (img.localName === 'image') { const n = doc.createElement('img'); n.setAttribute('src', u); img.replaceWith(n); } }
      }
      const art = el('article', 'reader chapter'); art.innerHTML = G.DOMPurify.sanitize(bodyEl.innerHTML, { FORBID_ATTR: ['style'], ADD_URI_SAFE_ATTR: ['src'], ALLOWED_URI_REGEXP: /^(blob:|#)/i });
      host.appendChild(art);
    }
    info.parts = spine.length;
  }

  function rtfToText(r) {
    let out = '', depth = 0; const skip = []; let i = 0;
    const cp = new TextDecoder('windows-1252');
    while (i < r.length) {
      const c = r[i];
      if (c === '{') { depth++; i++; if (r.startsWith('\\*', i) || /^\\(fonttbl|colortbl|stylesheet|info|pict|header|footer|themedata|datastore|latentstyles|listtable|listoverridetable|rsidtbl|xmlnstbl|generator)/.test(r.slice(i, i + 20))) skip.push(depth); continue; }
      if (c === '}') { if (skip.length && skip[skip.length - 1] === depth) skip.pop(); depth--; i++; continue; }
      if (c === '\\') {
        const m = /^\\([a-z]+)(-?\d+)? ?|^\\'([0-9a-f]{2})|^\\(.)/i.exec(r.slice(i, i + 40));
        if (!m) { i++; continue; }
        i += m[0].length;
        if (skip.length) continue;
        if (m[3]) out += cp.decode(new Uint8Array([parseInt(m[3], 16)]));
        else if (m[4]) { if (m[4] === '\n' || m[4] === '\r') out += '\n'; else if ('\\{}'.includes(m[4])) out += m[4]; else if (m[4] === '~') out += ' '; }
        else if (m[1] === 'par' || m[1] === 'line') out += '\n';
        else if (m[1] === 'tab') out += '\t';
        else if (m[1] === 'u') { let n = +m[2]; if (n < 0) n += 65536; out += String.fromCharCode(n); if (r[i] === '?') i++; }
        continue;
      }
      if (!skip.length && c !== '\r' && c !== '\n') out += c;
      i++;
    }
    return out.replace(/\n{3,}/g, '\n\n');
  }

  function legacyText(u8) {
    const runs = []; let cur = '';
    for (let i = 0; i + 1 < u8.length; i += 2) {
      const ch = u8[i] | (u8[i + 1] << 8);
      if ((ch >= 32 && ch < 0xd800) || ch === 13 || ch === 10 || ch === 9) cur += ch === 13 ? '\n' : String.fromCharCode(ch);
      else { if (cur.replace(/\s/g, '').length > 12) runs.push(cur); cur = ''; }
    }
    if (cur.replace(/\s/g, '').length > 12) runs.push(cur);
    const t = runs.filter(r => /[a-záéíóúñ]{3}/i.test(r)).join('\n');
    if (t.length > 40) return t;
    // 8 bits
    return (decodeText(u8).match(/[\x20-\x7e\xa0-\xff\n\r\t]{12,}/g) || []).join('\n');
  }

  G.DocViewer = { open, kindOf, ext, NAMES };
})(window);
