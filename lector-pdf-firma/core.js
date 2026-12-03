/* PDFCore — actualizaciones incrementales, firma PAdES (adbe.pkcs7.detached) y verificación.
   Requiere globalThis.PDFLib (pdf-lib 1.17) y globalThis.forge (node-forge 1.3). */
(function (G) {
  'use strict';
  const L = () => G.PDFLib;
  const F = () => G.forge;
  const enc = new TextEncoder();

  /* ---------- utilidades ---------- */
  function latin1(bytes, start = 0, end = bytes.length) {
    let s = '';
    const CH = 0x8000;
    for (let i = start; i < end; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(end, i + CH)));
    return s;
  }
  function fromLatin1(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  }
  function concat(parts) {
    let n = 0; parts.forEach(p => n += p.length);
    const out = new Uint8Array(n); let o = 0;
    parts.forEach(p => { out.set(p, o); o += p.length; });
    return out;
  }
  function objBytes(obj) {
    const b = new Uint8Array(obj.sizeInBytes());
    obj.copyBytesInto(b, 0);
    return b;
  }
  function hash(bytes) { // FNV-1a + djb2 + longitud
    let h1 = 0x811c9dc5, h2 = 5381;
    for (let i = 0; i < bytes.length; i++) {
      h1 ^= bytes[i]; h1 = Math.imul(h1, 0x01000193);
      h2 = (Math.imul(h2, 33) + bytes[i]) | 0;
    }
    return (h1 >>> 0).toString(16) + ':' + (h2 >>> 0).toString(16) + ':' + bytes.length;
  }
  const key = ref => ref.objectNumber + ' ' + ref.generationNumber;

  /* ---------- carga y estado del archivo original ---------- */
  function lastStartXref(bytes) {
    const tail = latin1(bytes, Math.max(0, bytes.length - 2048));
    const m = [...tail.matchAll(/startxref\s+(\d+)/g)];
    if (!m.length) throw new Error('PDF sin startxref: archivo dañado o no estándar.');
    return parseInt(m[m.length - 1][1], 10);
  }
  function maxObjNumber(bytes) {
    const s = latin1(bytes);
    let max = 0, m;
    const re = /(\d+)\s+\d+\s+obj\b/g;
    while ((m = re.exec(s))) { const n = +m[1]; if (n > max) max = n; }
    const re2 = /\/Size\s+(\d+)/g;
    while ((m = re2.exec(s))) { const n = +m[1] - 1; if (n > max && n < 1e7) max = n; }
    return max;
  }

  async function open(bytes) {
    const { PDFDocument } = L();
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
    if (doc.context.trailerInfo.Encrypt) throw new Error('El PDF está cifrado. Quita la contraseña de apertura antes de editarlo o firmarlo.');
    // Reservar números de objeto de ObjStm/XRef que pdf-lib descarta
    const mx = maxObjNumber(bytes);
    if (doc.context.largestObjectNumber < mx) doc.context.largestObjectNumber = mx;
    const snap = new Map();
    for (const [ref, obj] of doc.context.enumerateIndirectObjects()) snap.set(key(ref), hash(objBytes(obj)));
    return { doc, snap, bytes };
  }

  /* ---------- escritura incremental ---------- */
  async function saveIncremental(state) {
    const { PDFRef, PDFName, PDFNumber, PDFArray, PDFDict, PDFHexString } = L();
    const { doc, snap, bytes } = state;
    await doc.flush();
    const ctx = doc.context;
    const changed = [];
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      const b = objBytes(obj);
      if (snap.get(key(ref)) !== hash(b)) changed.push([ref, b]);
    }
    if (!changed.length) return bytes;
    changed.sort((a, b) => a[0].objectNumber - b[0].objectNumber);

    const prev = lastStartXref(bytes);
    const head = latin1(bytes, prev, Math.min(bytes.length, prev + 20));
    const useStream = !/^\s*xref/.test(head);
    const parts = [];
    let offset = bytes.length;
    const push = u8 => { parts.push(u8); offset += u8.length; };
    if (bytes[bytes.length - 1] !== 0x0a && bytes[bytes.length - 1] !== 0x0d) push(enc.encode('\n'));

    const entries = [];
    for (const [ref, b] of changed) {
      entries.push({ num: ref.objectNumber, gen: ref.generationNumber, off: offset });
      push(enc.encode(`${ref.objectNumber} ${ref.generationNumber} obj\n`));
      push(b);
      push(enc.encode('\nendobj\n'));
    }
    const ti = ctx.trailerInfo;
    const rootStr = ti.Root.toString();
    const infoStr = ti.Info ? ' /Info ' + ti.Info.toString() : '';
    let idStr = '';
    if (ti.ID) {
      const idArr = ti.ID instanceof PDFArray ? ti.ID : ctx.lookup(ti.ID);
      if (idArr && idArr.size && idArr.size() >= 1) {
        const first = idArr.get(0).toString();
        const rnd = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
        idStr = ` /ID [${first} <${rnd}>]`;
      }
    }

    const xrefOffset = offset;
    if (!useStream) {
      const size = ctx.largestObjectNumber + 1;
      let s = 'xref\n';
      const groups = groupEntries(entries);
      for (const g of groups) {
        s += `${g[0].num} ${g.length}\n`;
        for (const e of g) s += `${String(e.off).padStart(10, '0')} ${String(e.gen).padStart(5, '0')} n\r\n`;
      }
      s += `trailer\n<< /Size ${size} /Prev ${prev} /Root ${rootStr}${infoStr}${idStr} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
      push(enc.encode(s));
    } else {
      const xnum = ++ctx.largestObjectNumber;
      entries.push({ num: xnum, gen: 0, off: xrefOffset });
      entries.sort((a, b) => a.num - b.num);
      const groups = groupEntries(entries);
      const data = new Uint8Array(entries.length * 7);
      let p = 0;
      for (const g of groups) for (const e of g) {
        data[p++] = 1;
        data[p++] = (e.off >>> 24) & 255; data[p++] = (e.off >>> 16) & 255; data[p++] = (e.off >>> 8) & 255; data[p++] = e.off & 255;
        data[p++] = (e.gen >>> 8) & 255; data[p++] = e.gen & 255;
      }
      const index = groups.map(g => `${g[0].num} ${g.length}`).join(' ');
      const dict = `<< /Type /XRef /Size ${xnum + 1} /Prev ${prev} /Root ${rootStr}${infoStr}${idStr} /W [1 4 2] /Index [${index}] /Length ${data.length} >>`;
      push(enc.encode(`${xnum} 0 obj\n${dict}\nstream\n`));
      push(data);
      push(enc.encode(`\nendstream\nendobj\nstartxref\n${xrefOffset}\n%%EOF\n`));
    }
    return concat([bytes, ...parts]);
  }
  function groupEntries(entries) {
    const groups = [];
    for (const e of entries) {
      const g = groups[groups.length - 1];
      if (g && g[g.length - 1].num + 1 === e.num) g.push(e); else groups.push([e]);
    }
    return groups;
  }

  /* ---------- apariencias ---------- */
  const STD = {
    'sans': ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'],
    'serif': ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'],
    'mono': ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique']
  };
  async function stdFont(doc, family = 'sans', bold = false, italic = false) {
    const { StandardFonts } = L();
    const name = STD[family] ? STD[family][(bold ? 1 : 0) + (italic ? 2 : 0)] : 'Helvetica';
    doc.__fonts = doc.__fonts || {};
    if (!doc.__fonts[name]) doc.__fonts[name] = await doc.embedFont(StandardFonts[name]);
    return doc.__fonts[name];
  }
  function rgb(hex) {
    const n = parseInt((hex || '#000000').replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => +v.toFixed(3));
  }
  function wrapLines(font, text, size, width) {
    const out = [];
    for (const para of String(text).split(/\r?\n/)) {
      let line = '';
      for (const w of para.split(' ')) {
        const t = line ? line + ' ' + w : w;
        if (line && font.widthOfTextAtSize(t, size) > width) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  function safeText(font, s) { // sustituye caracteres no codificables en WinAnsi
    return Array.from(String(s)).map(ch => { try { font.encodeText(ch); return ch; } catch (e) { return '?'; } }).join('');
  }
  /** Crea un Form XObject. spec: {w,h,bg,border,image:{ref|pdfImage},lines:[{text,size,family,bold,italic,color}], padding} */
  async function appearance(doc, spec) {
    const { PDFName } = L();
    const ctx = doc.context;
    const w = spec.w, h = spec.h, pad = spec.padding ?? 2;
    let ops = '';
    const res = { Font: {}, XObject: {} };
    if (spec.bg) { const c = rgb(spec.bg); ops += `q ${c.join(' ')} rg 0 0 ${w} ${h} re f Q\n`; }
    if (spec.border) { const c = rgb(spec.border); ops += `q ${c.join(' ')} RG 0.8 w 0.4 0.4 ${w - 0.8} ${h - 0.8} re S Q\n`; }
    let textTop = h - pad;
    if (spec.image) {
      const img = spec.image;
      const ih = spec.lines && spec.lines.length ? h * 0.62 : h - 2 * pad;
      const ratio = img.width / img.height;
      let iw = ih * ratio, ihh = ih;
      if (iw > w - 2 * pad) { iw = w - 2 * pad; ihh = iw / ratio; }
      res.XObject.Im1 = img.ref;
      ops += `q ${iw.toFixed(2)} 0 0 ${ihh.toFixed(2)} ${pad} ${(h - pad - ihh).toFixed(2)} cm /Im1 Do Q\n`;
      textTop = h - pad - ihh - 1;
    }
    if (spec.lines) {
      let y = textTop, fi = 0;
      const fontsUsed = {};
      for (const ln of spec.lines) {
        const font = await stdFont(doc, ln.family, ln.bold, ln.italic);
        let fname = fontsUsed[font.name];
        if (!fname) { fname = 'F' + (++fi); fontsUsed[font.name] = fname; res.Font[fname] = font.ref; }
        const size = ln.size || 8;
        const c = rgb(ln.color);
        const wrapped = ln.nowrap ? [ln.text] : wrapLines(font, safeText(font, ln.text), size, w - 2 * pad);
        for (const t of wrapped) {
          y -= size;
          if (y < -size) break;
          const hex = font.encodeText(safeText(font, t)).toString();
          ops += `BT ${c.join(' ')} rg /${fname} ${size} Tf ${pad} ${(y + size * 0.2).toFixed(2)} Td ${hex} Tj ET\n`;
          y -= size * 0.18;
        }
      }
    }
    const resources = {};
    if (Object.keys(res.Font).length) resources.Font = res.Font;
    if (Object.keys(res.XObject).length) resources.XObject = res.XObject;
    const stream = ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Resources: resources });
    return { ref: ctx.register(stream), ops, res };
  }

  /* ---------- anotaciones (no alteran firmas previas) ---------- */
  /** Añade una anotación tocando SOLO /Annots (pdf-lib normalize() alteraría /Contents y /Resources) */
  function pushAnnot(page, ref) {
    const { PDFName, PDFArray } = L();
    const node = page.node, ctx = node.context;
    const raw = node.get(PDFName.of('Annots'));
    const arr = raw ? ctx.lookup(raw) : null;
    if (arr instanceof PDFArray) arr.push(ref);
    else node.set(PDFName.of('Annots'), ctx.obj([ref]));
  }

  function nowPdfDate(d = new Date()) {
    const p = n => String(n).padStart(2, '0');
    const tz = -d.getTimezoneOffset(), sg = tz >= 0 ? '+' : '-', a = Math.abs(tz);
    return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${sg}${p(Math.floor(a / 60))}'${p(a % 60)}'`;
  }
  async function addAnnotation(state, pageIndex, a) {
    const { PDFString, PDFHexString, PDFName } = L();
    const doc = state.doc, ctx = doc.context, page = doc.getPage(pageIndex);
    let [x, y, w, h] = a.rect;
    if (a.autoWidth && a.text) {
      const f0 = await stdFont(doc, a.family, a.bold, a.italic);
      const tw = Math.max(...String(a.text).split(/\r?\n/).map(t => f0.widthOfTextAtSize(safeText(f0, t), a.size || 10))) + 2;
      if (tw > w) w = tw;
      const lines = String(a.text).split(/\r?\n/).length;
      h = Math.max(h, lines * (a.size || 10) * 1.18 + 1);
    }
    const base = { Type: 'Annot', Rect: [x, y, x + w, y + h], F: 4, P: page.ref, M: PDFString.of(nowPdfDate()), NM: PDFString.of('kpdf-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)) };
    let dict;
    if (a.type === 'freetext' || a.type === 'replace') {
      const ap = await appearance(doc, { w, h, bg: a.bg || null, border: a.border || null, padding: a.type === 'replace' ? 0.5 : 2,
        lines: [{ text: a.text, size: a.size || 10, family: a.family, bold: a.bold, italic: a.italic, color: a.color }] });
      const c = rgb(a.color);
      const font = await stdFont(doc, a.family, a.bold, a.italic);
      dict = { ...base, Subtype: 'FreeText', Contents: PDFHexString.fromText(a.text),
        DA: PDFString.of(`/Helv ${a.size || 10} Tf ${c.join(' ')} rg`), AP: { N: ap.ref }, BS: { W: 0 },
        IT: a.type === 'replace' ? 'FreeTextTypeWriter' : 'FreeText' };
      if (a.bg) dict.C = rgb(a.bg);
      if (a.type === 'replace') { dict.Subj = PDFString.of('Sustitución de texto'); dict.F = 4 | 128; } // locked
    } else if (a.type === 'highlight') {
      const c = rgb(a.color || '#ffeb3b');
      const ops = `q /GS0 gs ${c.join(' ')} rg 0 0 ${w} ${h} re f Q`;
      const gs = ctx.obj({ Type: 'ExtGState', CA: 0.4, ca: 0.4, BM: 'Multiply' });
      const ap = ctx.register(ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Resources: { ExtGState: { GS0: gs } } }));
      dict = { ...base, Subtype: 'Highlight', C: c, CA: 0.4, QuadPoints: [x, y + h, x + w, y + h, x, y, x + w, y], AP: { N: ap } };
    } else if (a.type === 'note') {
      const ap = await appearance(doc, { w: 18, h: 18, bg: '#ffd54f', border: '#8d6e00', lines: [{ text: '¶', size: 12, bold: true }] });
      dict = { ...base, Rect: [x, y, x + 18, y + 18], Subtype: 'Text', Name: 'Comment', Open: false, Contents: PDFHexString.fromText(a.text), C: [1, 0.84, 0.31], T: PDFHexString.fromText(a.author || 'Usuario'), AP: { N: ap.ref } };
    } else if (a.type === 'stamp') {
      const img = await doc.embedPng(a.png);
      const lines = a.caption ? [{ text: a.caption, size: Math.max(5, Math.min(8, h / 8)), color: '#333333' }] : null;
      const ap = await appearance(doc, { w, h, image: img, lines, padding: 1 });
      dict = { ...base, Subtype: 'Stamp', Name: 'Firma', Contents: PDFHexString.fromText(a.caption || 'Firma manuscrita'), AP: { N: ap.ref } };
    } else throw new Error('Tipo de anotación desconocido: ' + a.type);
    const ref = ctx.register(ctx.obj(dict));
    pushAnnot(page, ref);
    return ref;
  }

  /* ---------- edición de contenido (altera firmas previas) ---------- */
  async function flattenText(state, pageIndex, a) {
    const L_ = L();
    const doc = state.doc, page = doc.getPage(pageIndex);
    const [x, y, w, h] = a.rect;
    if (a.bg !== null) page.drawRectangle({ x, y, width: w, height: h, color: L_.rgb(...rgb(a.bg || '#ffffff')) });
    const font = await stdFont(doc, a.family, a.bold, a.italic);
    const size = a.size || 10;
    const lines = wrapLines(font, safeText(font, a.text), size, Math.max(w, 10) + size * 4);
    let yy = y + h - size;
    for (const t of lines) { page.drawText(t, { x: x + 0.5, y: yy + size * 0.2, size, font, color: L_.rgb(...rgb(a.color)) }); yy -= size * 1.18; }
  }
  async function addBlankPage(state, afterIndex, size) {
    const doc = state.doc;
    const ref = afterIndex >= 0 && afterIndex < doc.getPageCount() ? doc.getPage(afterIndex).getSize() : null;
    const sz = size || (ref ? [ref.width, ref.height] : [595.28, 841.89]);
    doc.insertPage(afterIndex + 1, sz);
  }
  async function insertPdf(state, afterIndex, otherBytes) {
    const { PDFDocument } = L();
    const other = await PDFDocument.load(otherBytes, { ignoreEncryption: true, updateMetadata: false });
    const pages = await state.doc.copyPages(other, other.getPageIndices());
    pages.forEach((p, i) => state.doc.insertPage(afterIndex + 1 + i, p));
    return pages.length;
  }
  async function insertImagePage(state, afterIndex, imgBytes, isPng) {
    const doc = state.doc;
    const img = isPng ? await doc.embedPng(imgBytes) : await doc.embedJpg(imgBytes);
    const A4 = [595.28, 841.89];
    const landscape = img.width > img.height;
    const [pw, ph] = landscape ? [A4[1], A4[0]] : A4;
    const s = Math.min((pw - 40) / img.width, (ph - 40) / img.height);
    const page = doc.insertPage(afterIndex + 1, [pw, ph]);
    page.drawImage(img, { x: (pw - img.width * s) / 2, y: (ph - img.height * s) / 2, width: img.width * s, height: img.height * s });
  }
  function removePage(state, index) { state.doc.removePage(index); }
  function rotatePage(state, index, delta) {
    const { degrees } = L();
    const p = state.doc.getPage(index);
    p.setRotation(degrees(((p.getRotation().angle + delta) % 360 + 360) % 360));
  }

  /* ---------- formularios ---------- */
  function listFormFields(state) {
    const form = state.doc.getForm();
    return form.getFields().map(f => {
      const t = f.constructor.name.replace('PDF', '');
      let value = null, options = null;
      try {
        if (t === 'TextField') value = f.getText() || '';
        else if (t === 'CheckBox') value = f.isChecked();
        else if (t === 'Dropdown' || t === 'OptionList') { value = (f.getSelected() || [])[0] || ''; options = f.getOptions(); }
        else if (t === 'RadioGroup') { value = f.getSelected() || ''; options = f.getOptions(); }
      } catch (e) {}
      return { name: f.getName(), type: t, value, options, readOnly: f.isReadOnly() };
    });
  }
  async function fillForm(state, values) {
    const form = state.doc.getForm();
    for (const [name, v] of Object.entries(values)) {
      const f = form.getField(name);
      const t = f.constructor.name.replace('PDF', '');
      if (t === 'TextField') f.setText(String(v));
      else if (t === 'CheckBox') v ? f.check() : f.uncheck();
      else if (t === 'Dropdown' || t === 'OptionList' || t === 'RadioGroup') { if (v) f.select(String(v)); }
    }
    const font = await stdFont(state.doc, 'sans');
    form.updateFieldAppearances(font);
  }

  /* ---------- firma digital ---------- */
  function readP12(p12bytes, password) {
    const forge = F();
    const asn = forge.asn1.fromDer(latin1(new Uint8Array(p12bytes)));
    const p12 = forge.pkcs12.pkcs12FromAsn1(asn, false, password);
    const keyBags = [...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || []),
      ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [])];
    const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || []).map(b => b.cert).filter(Boolean);
    if (!keyBags.length || !keyBags[0].key) throw new Error('El archivo no contiene una clave privada utilizable (¿certificado ECDSA o formato no compatible?).');
    const key = keyBags[0].key;
    const signer = certs.find(c => c.publicKey && c.publicKey.n && c.publicKey.n.equals(key.n)) || certs[0];
    if (!signer) throw new Error('No se encontró el certificado del firmante en el archivo.');
    return { key, signer, certs, info: certInfo(signer) };
  }
  function certInfo(c) {
    const get = (attrs, sn) => { const a = attrs.find(x => x.shortName === sn || x.name === sn); return a ? a.value : ''; };
    const subj = c.subject.attributes, iss = c.issuer.attributes;
    const serial = get(subj, 'serialName') || (subj.find(x => x.type === '2.5.4.5') || {}).value || '';
    return { cn: get(subj, 'CN'), o: get(subj, 'O'), serial, issuer: get(iss, 'CN') || get(iss, 'O'),
      notBefore: c.validity.notBefore, notAfter: c.validity.notAfter,
      valid: Date.now() >= c.validity.notBefore.getTime() && Date.now() <= c.validity.notAfter.getTime() };
  }

  const SIG_LEN = 16384; // bytes reservados para el CMS
  /** Versión robusta: rehacemos el incremento con el marcador ya presente. */
  async function prepare(bytes, opts) {
    const { PDFName } = L();
    // Truco: pdf-lib no permite tokens arbitrarios, así que usamos un PDFName de 10 asteriscos que ocupa lo mismo que un entero de 10 dígitos + '/'
    const st = await open(bytes);
    const r = await buildSigObjects(st, opts);
    let out = await saveIncremental(st);
    const s = latin1(out, bytes.length);
    const brStart = s.indexOf('/ByteRange');
    if (brStart < 0) throw new Error('ByteRange no encontrado');
    const brOpen = s.indexOf('[', brStart), brClose = s.indexOf(']', brOpen);
    const cOpen = s.indexOf('<' + '0'.repeat(64), brStart);
    if (cOpen < 0) throw new Error('Contents no encontrado');
    const cClose = s.indexOf('>', cOpen);
    return { bytes: out, brOpen: bytes.length + brOpen, brClose: bytes.length + brClose, cOpen: bytes.length + cOpen, cClose: bytes.length + cClose + 1, sigRef: r };
  }
  async function buildSigObjects(st, opts) {
    const { PDFName, PDFString, PDFHexString, PDFNumber, PDFArray } = L();
    const { doc } = st, ctx = doc.context;
    const page = doc.getPage(opts.pageIndex || 0);
    const sigDict = ctx.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', M: PDFString.of(nowPdfDate()) });
    const br = PDFArray.withContext(ctx);
    br.push(PDFNumber.of(0)); for (let i = 0; i < 3; i++) br.push(PDFName.of('**********'));
    sigDict.set(PDFName.of('ByteRange'), br);
    sigDict.set(PDFName.of('Contents'), PDFHexString.of('0'.repeat(SIG_LEN * 2)));
    if (opts.name) sigDict.set(PDFName.of('Name'), PDFHexString.fromText(opts.name));
    if (opts.reason) sigDict.set(PDFName.of('Reason'), PDFHexString.fromText(opts.reason));
    if (opts.location) sigDict.set(PDFName.of('Location'), PDFHexString.fromText(opts.location));
    if (opts.contact) sigDict.set(PDFName.of('ContactInfo'), PDFHexString.fromText(opts.contact));
    sigDict.set(PDFName.of('Prop_Build'), ctx.obj({ App: { Name: PDFName.of('Kass_PDF_Firma') } }));
    const sigRef = ctx.register(sigDict);
    const form = doc.getForm();
    const existing = new Set(form.getFields().map(f => f.getName()));
    let n = 1; while (existing.has('Firma' + n)) n++;
    const rect = opts.rect || [0, 0, 0, 0];
    const widget = { Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Firma' + n), V: sigRef, F: 132, P: page.ref,
      Rect: [rect[0], rect[1], rect[0] + rect[2], rect[1] + rect[3]] };
    if (opts.rect) {
      let img = null;
      if (opts.png) img = await doc.embedPng(opts.png);
      const ap = await appearance(doc, { w: rect[2], h: rect[3], image: img, border: '#1a4d8f', bg: '#ffffff', padding: 3, lines: opts.lines });
      widget.AP = { N: ap.ref };
    }
    const wRef = ctx.register(ctx.obj(widget));
    pushAnnot(page, wRef);
    const acro = doc.catalog.getOrCreateAcroForm();
    acro.addField(wRef);
    acro.dict.set(PDFName.of('SigFlags'), PDFNumber.of(3));
    return 'Firma' + n;
  }

  async function sign(bytes, p12, opts) {
    const forge = F();
    const p = await prepare(bytes, opts);
    const out = p.bytes;
    const a = p.cOpen, b = p.cClose;
    const br = [0, a, b, out.length - b];
    const brText = br.join(' ');
    const width = p.brClose - p.brOpen - 1;
    if (brText.length > width) throw new Error('Documento demasiado grande para el marcador ByteRange.');
    out.set(enc.encode(brText.padEnd(width, ' ')), p.brOpen + 1);
    const data = latin1(out, 0, a) + latin1(out, b);
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(data);
    p12.certs.forEach(c => p7.addCertificate(c));
    p7.addSigner({ key: p12.key, certificate: p12.signer, digestAlgorithm: forge.pki.oids.sha256,
      authenticatedAttributes: [
        { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
        { type: forge.pki.oids.messageDigest },
        { type: forge.pki.oids.signingTime, value: new Date() }] });
    p7.sign({ detached: true });
    const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
    const hex = forge.util.bytesToHex(der).toUpperCase();
    if (hex.length > SIG_LEN * 2) throw new Error('La firma ocupa más del espacio reservado.');
    out.set(enc.encode(hex.padEnd(SIG_LEN * 2, '0')), a + 1);
    return out;
  }

  /* ---------- verificación ---------- */
  const OID = { md: '1.2.840.113549.1.9.4', sha1: '1.3.14.3.2.26', sha256: '2.16.840.1.101.3.4.2.1', sha384: '2.16.840.1.101.3.4.2.2', sha512: '2.16.840.1.101.3.4.2.3' };
  function mdFor(oid) {
    const forge = F();
    return { [OID.sha1]: () => forge.md.sha1.create(), [OID.sha256]: () => forge.md.sha256.create(), [OID.sha384]: () => forge.md.sha384.create(), [OID.sha512]: () => forge.md.sha512.create() }[oid];
  }
  function verifyCMS(derStr, data) {
    const forge = F(), asn1 = forge.asn1;
    const res = { digestOk: null, sigOk: null, signer: null, chain: [], algo: '', time: null, error: null };
    try {
      const root = asn1.fromDer(derStr, { parseAllBytes: false });
      const sd = root.value[1].value[0]; // [0] EXPLICIT SignedData
      const parts = sd.value;
      const signerInfos = parts[parts.length - 1];
      const certsNode = parts.find(p => p.tagClass === asn1.Class.CONTEXT_SPECIFIC && p.type === 0);
      const certs = [];
      if (certsNode) for (const c of certsNode.value) { try { certs.push(forge.pki.certificateFromAsn1(c)); } catch (e) {} }
      res.chain = certs.map(certInfo);
      const si = signerInfos.value[0];
      const digOid = asn1.derToOid(si.value[2].value[0].value);
      res.algo = Object.keys(OID).find(k => OID[k] === digOid) || digOid;
      const sa = si.value.find(p => p.tagClass === asn1.Class.CONTEXT_SPECIFIC && p.type === 0);
      const sig = si.value[si.value.length - 1].tagClass === asn1.Class.UNIVERSAL && si.value[si.value.length - 1].type === asn1.Type.OCTETSTRING
        ? si.value[si.value.length - 1].value : si.value.filter(p => p.type === asn1.Type.OCTETSTRING && p.tagClass === asn1.Class.UNIVERSAL).pop().value;
      const mk = mdFor(digOid);
      if (!mk) throw new Error('Algoritmo de resumen no soportado: ' + digOid);
      const md = mk(); md.update(data);
      const actual = md.digest().getBytes();
      let expected = null;
      if (sa) {
        for (const attr of sa.value) {
          const t = asn1.derToOid(attr.value[0].value);
          if (t === OID.md) expected = attr.value[1].value[0].value;
          if (t === '1.2.840.113549.1.9.5') { try { const v = attr.value[1].value[0]; res.time = v.type === asn1.Type.UTCTIME ? asn1.utcTimeToDate(v.value) : asn1.generalizedTimeToDate(v.value); } catch (e) {} }
        }
        res.digestOk = expected === actual;
        const setNode = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, sa.value);
        const md2 = mk(); md2.update(asn1.toDer(setNode).getBytes());
        for (const c of certs) {
          try { if (c.publicKey.verify(md2.digest().getBytes(), sig)) { res.sigOk = true; res.signer = certInfo(c); break; } } catch (e) {}
        }
      } else {
        res.digestOk = null;
        for (const c of certs) { try { if (c.publicKey.verify(actual, sig)) { res.sigOk = true; res.digestOk = true; res.signer = certInfo(c); break; } } catch (e) {} }
      }
      if (res.sigOk !== true) { res.sigOk = certs.length ? false : null; if (!res.signer && res.chain.length) res.signer = res.chain[0]; }
    } catch (e) { res.error = e.message; }
    return res;
  }

  async function listSignatures(bytes) {
    const s = latin1(bytes);
    const out = [];
    const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
    let m;
    const seen = new Set();
    while ((m = re.exec(s))) {
      const br = m.slice(1, 5).map(Number);
      const k = br.join(',');
      if (seen.has(k)) continue; seen.add(k);
      const end = br[2] + br[3];
      if (end > bytes.length || br[1] <= 0) continue;
      const hexStr = s.slice(br[1] + 1, br[2] - 1).replace(/[^0-9a-fA-F]/g, '');
      const der = latin1(hexToBin(hexStr));
      const data = s.slice(br[0], br[0] + br[1]) + s.slice(br[2], end);
      const v = verifyCMS(der, data);
      // metadatos del diccionario
      const dictStart = s.lastIndexOf('obj', m.index), dictEnd = s.indexOf('endobj', m.index);
      const dict = s.slice(dictStart, br[1]) + s.slice(br[2], dictEnd);
      const field = k => { const mm = dict.match(new RegExp('/' + k + '\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)')); return mm ? decodePdfString(mm[1]) : ''; };
      const sub = (dict.match(/\/SubFilter\s*\/([A-Za-z0-9.]+)/) || [])[1] || '';
      out.push({ byteRange: br, revisionEnd: end, coversWholeFile: end === bytes.length || /^\s*$/.test(s.slice(end)),
        laterRevisions: countRevisions(s.slice(end)), subFilter: sub, name: field('Name'), reason: field('Reason'), location: field('Location'), m: field('M'),
        certification: /\/Reference\s*\[[\s\S]*?\/TransformMethod\s*\/DocMDP/.test(dict), mdpP: ((dict.match(/\/P\s+(\d)/) || [])[1]) || null, ...v });
    }
    return out;
  }
  function countRevisions(tail) { return (tail.match(/%%EOF/g) || []).length; }
  function hexToBin(h) { const out = new Uint8Array(h.length >> 1); for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16); return out; }
  function decodePdfString(tok) {
    if (tok[0] === '<') {
      const b = hexToBin(tok.slice(1, -1).replace(/\s/g, ''));
      if (b[0] === 0xfe && b[1] === 0xff) { let s = ''; for (let i = 2; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]); return s; }
      return latin1(b);
    }
    let s = tok.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, e) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[e] ?? String.fromCharCode(parseInt(e, 8))));
    if (s.charCodeAt(0) === 0xfe && s.charCodeAt(1) === 0xff) { let r = ''; for (let i = 2; i + 1 < s.length; i += 2) r += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1)); return r; }
    return s;
  }

  /** Rectángulos de campos de firma existentes por página (para zonas protegidas) */
  function signatureWidgets(state) {
    const { PDFName, PDFDict, PDFArray } = L();
    const res = [];
    state.doc.getPages().forEach((page, i) => {
      const annots = page.node.Annots();
      if (!annots) return;
      for (let k = 0; k < annots.size(); k++) {
        const a = annots.lookup(k);
        if (!(a instanceof PDFDict)) continue;
        let ft = a.lookup(PDFName.of('FT'));
        if (!ft) { const par = a.lookup(PDFName.of('Parent')); if (par instanceof PDFDict) ft = par.lookup(PDFName.of('FT')); }
        if (ft && ft.toString() === '/Sig') {
          const r = a.lookup(PDFName.of('Rect'), PDFArray).asRectangle();
          if (r.width > 0 && r.height > 0) res.push({ page: i, x: r.x, y: r.y, w: r.width, h: r.height });
        }
      }
    });
    return res;
  }

  G.PDFCore = { open, saveIncremental, addAnnotation, flattenText, addBlankPage, insertPdf, insertImagePage, removePage, rotatePage,
    listFormFields, fillForm, readP12, sign, listSignatures, signatureWidgets, certInfo, latin1 };
})(typeof window !== 'undefined' ? window : globalThis);
