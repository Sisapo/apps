/* Reflow — recomposición de párrafos y celdas al editar texto de un PDF.
   Reajusta los cortes de línea con las medidas reales de la fuente, conserva estilos y alineación
   y desplaza lo que hay debajo (texto, líneas de tabla, imágenes) para que todo siga encajando. */
(function (G) {
  'use strict';
  const E = () => G.PDFEdit;
  const L = () => G.PDFLib;
  const inv = m => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
  const ap = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  const lin = (m, x, y) => [x * m[0] + y * m[2], x * m[1] + y * m[3]];

  /* ---------- geometría de la página: segmentos (bordes de tabla) y límites ---------- */
  function geometry(s, box) {
    const PW = box ? box[2] - box[0] : 1e9, PH = box ? box[3] - box[1] : 1e9;
    const { _lex: lex, _mul: mul } = E();
    const toks = lex(s); const segs = []; const imgs = [];
    let ctm = [1, 0, 0, 1, 0, 0]; const st = []; let ops = []; let cur = null, start = null;
    const add = (a, b) => segs.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t !== 'op') { if (t.t === '[' ) { let d = 1; while (++k < toks.length && d) { if (toks[k].t === '[') d++; else if (toks[k].t === ']') d--; } k--; ops = []; continue; } ops.push(t); continue; }
      const n = i => ops[i] && ops[i].t === 'num' ? ops[i].v : 0; const o = t.v;
      if (o === 'q') st.push(ctm.slice()); else if (o === 'Q') ctm = st.pop() || ctm;
      else if (o === 'cm') ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], ctm);
      else if (o === 'm') { cur = start = ap(ctm, n(0), n(1)); }
      else if (o === 'l') { const p = ap(ctm, n(0), n(1)); if (cur) add(cur, p); cur = p; }
      else if (o === 'c') cur = ap(ctm, n(4), n(5)); else if (o === 'v' || o === 'y') cur = ap(ctm, n(2), n(3));
      else if (o === 'h') { if (cur && start) add(cur, start); cur = start; }
      else if (o === 're') { const x = n(0), y = n(1), w = n(2), h = n(3); const a = ap(ctm, x, y), cc = ap(ctm, x + w, y + h); if (Math.abs(cc[0] - a[0]) > 0.8 * PW && Math.abs(cc[1] - a[1]) > 0.5 * PH) { ops = []; continue; } const b = ap(ctm, x + w, y), c = ap(ctm, x + w, y + h), d = ap(ctm, x, y + h); if (Math.abs(w) < 2.5 || Math.abs(h) < 2.5) { if (Math.abs(w) < Math.abs(h)) add([(a[0] + b[0]) / 2, Math.min(a[1], c[1])], [(a[0] + b[0]) / 2, Math.max(a[1], c[1])]); else add([Math.min(a[0], b[0]), (a[1] + d[1]) / 2], [Math.max(a[0], b[0]), (a[1] + d[1]) / 2]); } else { add(a, b); add(b, c); add(c, d); add(d, a); } }
      else if (o === 'Do') { const a = ap(ctm, 0, 0), c = ap(ctm, 1, 1); imgs.push({ x1: Math.min(a[0], c[0]), y1: Math.min(a[1], c[1]), x2: Math.max(a[0], c[0]), y2: Math.max(a[1], c[1]) }); }
      ops = [];
    }
    const V = segs.filter(g => Math.abs(g.x1 - g.x2) < 0.8 && Math.abs(g.y1 - g.y2) > 4).map(g => ({ x: (g.x1 + g.x2) / 2, y1: Math.min(g.y1, g.y2), y2: Math.max(g.y1, g.y2) }));
    const H = segs.filter(g => Math.abs(g.y1 - g.y2) < 0.8 && Math.abs(g.x1 - g.x2) > 4).map(g => ({ y: (g.y1 + g.y2) / 2, x1: Math.min(g.x1, g.x2), x2: Math.max(g.x1, g.x2) }));
    return { segs, V, H, imgs, box };
  }

  /* ---------- líneas de texto ---------- */
  function lines(runs) {
    const rs = runs.filter(r => r.Tr !== 3 && r.Tr !== 7 && r.text && r.text.trim() && Math.abs((r.y2 ?? r.y) - r.y) < 0.5 * r.size).sort((a, b) => b.y - a.y || a.x - b.x);
    const out = [];
    for (const r of rs) {
      // misma línea: misma línea base y continuidad horizontal (sin un hueco de columna/celda)
      const l = out.find(l => Math.abs(l.y - r.y) < 0.3 * Math.max(l.size, r.size) && r.x >= l.x2 - 0.5 * r.size && r.x - l.x2 < 1.6 * Math.max(l.size, r.size) && !l.closed);
      if (l) { l.runs.push(r); l.x2 = Math.max(l.x2, r.x2t ?? r.x2); l.size = Math.max(l.size, r.size); }
      else out.push({ runs: [r], y: r.y, x: r.x, x2: r.x2t ?? r.x2, size: r.size });
    }
    out.forEach(l => l.runs.sort((a, b) => a.x - b.x));
    return out.sort((a, b) => b.y - a.y || a.x - b.x);
  }
  function cellAround(geo, x, x2, y, size) {
    const cov = v => v.y1 <= y + size * 0.3 && v.y2 >= y - size * 0.1;
    const lefts = geo.V.filter(v => v.x <= x + 0.5 && cov(v)).sort((a, b) => b.x - a.x);
    const rights = geo.V.filter(v => v.x >= x2 - 0.5 && cov(v)).sort((a, b) => a.x - b.x);
    if (!lefts.length || !rights.length) return null;
    const L0 = lefts[0].x, R0 = rights[0].x;
    const inX = h => h.x1 <= L0 + 2 && h.x2 >= R0 - 2;
    const tops = geo.H.filter(h => h.y > y && inX(h)).sort((a, b) => a.y - b.y);
    const bots = geo.H.filter(h => h.y < y && inX(h)).sort((a, b) => b.y - a.y);
    if (!tops.length || !bots.length) return null;
    const c = { left: L0, right: R0, top: tops[0].y, bottom: bots[0].y };
    if (geo.box && (c.right - c.left > 0.85 * (geo.box[2] - geo.box[0]) || c.top - c.bottom > 0.5 * (geo.box[3] - geo.box[1]))) return null;
    return c;
  }

  /* ---------- plan: qué párrafo/celda se edita ---------- */
  function plan(an, item, pageBox) {
    const runs0 = E().runsForItem(an, item); if (!runs0.length) return null;
    const LS = lines(an.runs);
    const target = LS.find(l => l.runs.some(r => runs0.includes(r))); if (!target) return null;
    const M0 = E()._mul(target.runs[0].Tm, target.runs[0].ctm);
    if (Math.abs(M0[1]) > 1e-3 || Math.abs(M0[2]) > 1e-3) return null; // texto girado: no se recompone
    const geo = geometry(an.s, pageBox);
    const cell = cellAround(geo, target.x, target.x2, target.y, target.size);
    const inCell = l => !cell || (l.x >= cell.left - 0.5 && l.x2 <= cell.right + 0.5 && l.y < cell.top && l.y > cell.bottom);
    const sameCol = l => l.x2 > target.x - 1 && l.x < target.x2 + 1;
    let cand = LS.filter(l => inCell(l) && (cell ? true : sameCol(l)));
    // borde derecho de la columna de texto
    const colRight = cell ? cell.right - Math.max(1.5, target.x - cell.left) : Math.max(...LS.filter(l => !cellAround(geo, l.x, l.x2, l.y, l.size) && sameCol(l)).map(l => l.x2), target.x2);
    const colLeft = cell ? cell.left + (target.x - cell.left) : target.x;
    const full = l => l.x2 >= colRight - Math.max(2.2 * l.size, 0.1 * (colRight - Math.min(colLeft, l.x)));
    const similar = (a, b) => Math.abs(a.size - b.size) < 0.6 && Math.abs(a.runs[0].fs * 0 + a.x - b.x) < 2.5 * a.size;
    const idx = cand.indexOf(target); const para = [target];
    let lead = null;
    for (let i = idx - 1; i >= 0; i--) { const up = cand[i], below = para[0]; const d = up.y - below.y; if (!similar(up, below) || d > 1.9 * below.size || d < 0.9 * below.size || (lead && Math.abs(d - lead) > 0.2 * lead) || !full(up)) break; lead = lead || d; para.unshift(up); }
    for (let i = idx + 1; i < cand.length; i++) { const dn = cand[i], above = para[para.length - 1]; const d = above.y - dn.y; if (!similar(dn, above) || d > 1.9 * above.size || d < 0.9 * above.size || (lead && Math.abs(d - lead) > 0.2 * lead) || !full(above)) break; lead = lead || d; para.push(dn); }
    const size = target.size;
    if (!lead) { // interlineado típico de la página para ese tamaño
      const ds = []; for (let i = 1; i < LS.length; i++) { const d = LS[i - 1].y - LS[i].y; if (Math.abs(LS[i].size - size) < 0.6 && d > 0.9 * size && d < 1.9 * size) ds.push(d); }
      ds.sort((a, b) => a - b); lead = ds.length ? ds[Math.floor(ds.length / 2)] : size * 1.17;
    }
    const left = cell ? Math.min(...para.map(l => l.x)) : Math.min(...para.map(l => l.x));
    const indent = para.length > 1 ? Math.max(0, para[0].x - Math.min(...para.slice(1).map(l => l.x))) : 0;
    const baseLeft = para.length > 1 ? Math.min(...para.slice(1).map(l => l.x)) : left;
    const right = Math.max(colRight, ...para.map(l => l.x2));
    // alineación
    let align = 'left';
    const body = para.slice(0, -1);
    if (para.length > 1 && body.every(l => Math.abs(l.x2 - right) < 1.5) && (body.length >= 2 || para[para.length - 1].x2 < right - 3) && !para.every(l => l.x > baseLeft + 3)) align = 'justify';
    else if (para.length > 1 && para.every(l => Math.abs(l.x2 - right) < 1.5) && para.some(l => l.x > baseLeft + 3)) align = 'right';
    else if (para.length > 1 && para.every(l => Math.abs((l.x + l.x2) / 2 - (baseLeft + right) / 2) < 2) && para.some(l => Math.abs(l.x - baseLeft) > 3)) align = 'center';
    else if (cell && Math.abs((target.x + target.x2) / 2 - (cell.left + cell.right) / 2) < 2 && target.x - cell.left > 6) align = 'center';
    // texto con estilos
    const styles = []; const chars = [];
    const styleOf = r => { const key = r.fname + '|' + r.fs + '|' + r.fill.join(' '); let i = styles.findIndex(s => s.key === key); if (i < 0) { i = styles.length; styles.push({ key, r0: r, fi: r.font, M: E()._mul(r.Tm, r.ctm) }); } return i; };
    para.forEach((l, li) => {
      l.runs.forEach((r, ri) => {
        const si = styleOf(r);
        if (ri) { const prev = l.runs[ri - 1]; if (r.x - prev.x2 > 0.18 * r.size && !/\s$/.test(prev.text) && !/^\s/.test(r.text)) chars.push({ c: ' ', s: si }); }
        for (const c of r.text) chars.push({ c, s: si });
      });
      if (li < para.length - 1) {
        const last = chars[chars.length - 1];
        if (last && last.c === '-' && /^[a-záéíóúñü]/.test(para[li + 1].runs[0].text)) chars.pop();
        else if (last && last.c === '-') chars.push({ c: '\u200B', s: last.s }); // corte posible tras guion, sin espacio
        else if (last && !/\s/.test(last.c)) chars.push({ c: ' ', s: last.s });
      }
    });
    while (chars.length && /\s/.test(chars[chars.length - 1].c)) chars.pop();
    return { para, cell, left: baseLeft, indent, right, lead, align, styles, chars, text: chars.map(c => c.c).join('').replace(/[ \t\n]+/g, ' '),
      yFirst: para[0].y, yLast: para[para.length - 1].y, size, geo, pageBox, multi: para.length > 1 };
  }

  /* estilos para el texto nuevo: se conservan los del texto que no cambia */
  function styleNew(pl, text) {
    const oc = []; { let prevSp = false; for (const c of pl.chars) { const sp = /[ \t\n]/.test(c.c); if (sp && prevSp) continue; oc.push(sp ? { c: ' ', s: c.s } : c); prevSp = sp; } }
    const nt = text.replace(/[ \t\n]+/g, ' ').trim();
    let p = 0; while (p < oc.length && p < nt.length && oc[p].c === nt[p]) p++;
    let q = 0; while (q < oc.length - p && q < nt.length - p && oc[oc.length - 1 - q].c === nt[nt.length - 1 - q]) q++;
    const res = [];
    for (let i = 0; i < nt.length; i++) {
      if (i < p) res.push({ c: nt[i], s: oc[i].s });
      else if (i >= nt.length - q) res.push({ c: nt[i], s: oc[oc.length - (nt.length - i)].s });
      else res.push({ c: nt[i], s: p ? oc[p - 1].s : (oc[oc.length - q] || oc[0] || { s: 0 }).s });
    }
    return res;
  }

  /* ---------- aplicar ---------- */
  async function apply(state, pageIndex, an, pl, newText, opts = {}) {
    const { _fmt: fmt, _fromLatin1: fromLatin1, _colorOf: colorOf, missingFor, equivalent } = E();
    const doc = state.doc, ctx = doc.context, page = doc.getPage(pageIndex);
    const chars = styleNew(pl, newText);
    // palabras con sus estilos; decide fuente original o equivalente por palabra
    const words = []; let cur = null;
    for (const ch of chars) { if (ch.c === ' ' || ch.c === '\u200B') { cur = null; if (ch.c === '\u200B' && words.length) words[words.length - 1].tight = true; continue; } if (!cur) { cur = []; words.push(cur); } cur.push(ch); }
    const S = pl.styles;
    const sx = st => Math.hypot(st.M[0], st.M[1]);
    const eqFonts = {};
    if (!G.fontkit) await G.Office.need('lib/fontkit.umd.min.js');
    doc.registerFontkit(G.fontkit);
    const eqFont = async st => { const eq = equivalent(st.fi); if (!eqFonts[eq.file]) eqFonts[eq.file] = { f: await doc.embedFont(new Uint8Array(await (await fetch(eq.file)).arrayBuffer()), { subset: true }), label: eq.label }; return eqFonts[eq.file]; };
    const usedEq = new Set(); const missingAll = new Set();
    const pieces = []; // por palabra: [{text, s, eq}]
    for (const w of words) {
      const ps = [];
      for (const ch of w) { const l = ps[ps.length - 1]; if (l && l.s === ch.s) l.text += ch.c; else ps.push({ text: ch.c, s: ch.s }); }
      for (const p of ps) { const m = missingFor(S[p.s].fi, p.text); if (m.length) { p.eq = await eqFont(S[p.s]); usedEq.add(p.eq.label); m.forEach(c => missingAll.add(c)); } }
      pieces.push(ps);
    }
    const widthOf = (p, k) => {
      const st = S[p.s], r = st.r0;
      if (p.eq) return p.eq.f.widthOfTextAtSize(p.text, r.size) * k;
      let w = 0; for (const ch of p.text) { const code = st.fi.encodable.get(ch); w += ((st.fi.width(code) / 1000) * r.fs + r.Tc) * r.Th; }
      return w * sx(st) * k;
    };
    const spaceOf = (s, k) => { const st = S[s], r = st.r0; const code = st.fi && st.fi.encodable.get(' '); if (code !== undefined && st.fi.width(code) > 0) return (((st.fi.width(code) / 1000) * r.fs + r.Tc + r.Tw) * r.Th) * sx(st) * k; const e = Object.values(eqFonts)[0]; return (e ? e.f.widthOfTextAtSize(' ', r.size) : r.size * 0.25) * k; };
    const layout = k => {
      const out = []; let line = [], w = 0;
      words.forEach((wd, i) => {
        const ww = pieces[i].reduce((a, p) => a + widthOf(p, k), 0); const sp = line.length ? (words[i - 1] && words[i - 1].tight ? 0 : spaceOf(wd[0].s, k)) : 0;
        const avail = (pl.right - pl.left) - (out.length === 0 ? pl.indent : 0);
        if (line.length && w + sp + ww > avail + 0.3) { out.push({ items: line, w }); line = []; w = 0; }
        line.push({ i, w: ww, sp }); w += (line.length > 1 ? line[line.length - 1].sp : 0) + ww;
      });
      if (line.length) out.push({ items: line, w });
      return out;
    };
    // ¿Cuántas líneas caben sin salirse de la página?
    const oldN = pl.para.length; const descent = pl.size * 0.3;
    const footer = pl.pageBox[1] + 0.07 * (pl.pageBox[3] - pl.pageBox[1]); // zona de pie: no se mueve
    const body = y => y < pl._yT && y > footer;
    const belowMin = yT => { pl._yT = yT; let m = Infinity; for (const r of an.runs) if (body(r.y) && r.Tr !== 3 && !pl.para.some(l => l.runs.includes(r))) m = Math.min(m, r.y - r.size * 0.3); for (const g of pl.geo.segs) { if (body(g.y1)) m = Math.min(m, g.y1); if (body(g.y2)) m = Math.min(m, g.y2); } for (const im of pl.geo.imgs) if (body(im.y1)) m = Math.min(m, im.y1); return m; };
    const shiftFor = n => {
      if (pl.cell) { const padB = (pl.yLast - descent) - pl.cell.bottom; const newBottom = pl.yFirst - (n - 1) * pl.lead - descent; return { extra: Math.max(0, (pl.cell.bottom + Math.max(1, padB)) - newBottom), yT: pl.cell.bottom + 0.6 }; }
      return { extra: (n - oldN) * pl.lead, yT: pl.yLast - descent };
    };
    let k = 1, lay = layout(1), sh = shiftFor(lay.length), compressed = false;
    const fits = (sh) => { if (sh.extra <= 0) return true; const m = belowMin(sh.yT); return m === Infinity || m - sh.extra >= footer + 2; };
    while (!fits(sh) && k > 0.82) { k -= 0.02; lay = layout(k); sh = shiftFor(lay.length); compressed = true; }
    if (!fits(sh)) throw new Error('El texto nuevo no cabe en la página aunque se ajuste. Acórtalo o edita por líneas.');
    if (opts.dryRun) return { lines: lay.length, oldLines: oldN, extra: sh.extra, compressed: compressed ? Math.round(k * 100) : 0 };
    // 1) vaciar el texto original del párrafo sin mover lo demás
    let s = an.s; const all = pl.para.flatMap(l => l.runs);
    for (const r of all.slice().sort((a, b) => b.opS - a.opS)) {
      const total = r.adv + r.kern; const kern = r.fs && r.Th ? -(total / (r.fs * r.Th)) * 1000 : 0;
      let rep = '[' + fmt(kern) + '] TJ';
      if (r.kind === "'") rep = 'T* ' + rep;
      if (r.kind === '"') rep = fmt(r.Tw) + ' Tw ' + fmt(r.Tc) + ' Tc T* ' + rep;
      s = s.slice(0, r.opS) + rep + s.slice(r.opE);
    }
    // 2) desplazar lo que queda debajo
    if (Math.abs(sh.extra) > 0.05) {
      const xr = pl.cell ? null : (pl.right - pl.left > 0.6 * (pl.pageBox[2] - pl.pageBox[0]) ? null : [pl.left - 2, pl.right + 2]);
      s = shiftContent(s, sh.yT, sh.extra, xr, footer, pl.pageBox);
      shiftAnnots(doc, page, sh.yT, sh.extra, xr, footer);
    }
    // 3) escribir las líneas nuevas
    let block = '\n';
    const eqDraws = [];
    lay.forEach((ln, li) => {
      const y = pl.yFirst - li * pl.lead;
      const avail = (pl.right - pl.left) - (li === 0 ? pl.indent : 0);
      const last = li === lay.length - 1;
      let gap = 0, x0 = pl.left + (li === 0 ? pl.indent : 0);
      if (pl.align === 'justify' && !last && ln.items.length > 1) gap = (avail - ln.w) / (ln.items.length - 1);
      else if (pl.align === 'center') x0 += (avail - ln.w) / 2;
      else if (pl.align === 'right') x0 += avail - ln.w;
      let x = x0;
      ln.items.forEach((it, j) => {
        if (j) x += it.sp + gap;
        for (const p of pieces[it.i]) {
          const st = S[p.s], r = st.r0; const wpx = widthOf(p, k);
          if (p.eq) eqDraws.push({ text: p.text, x, y, size: r.size, f: p.eq.f, color: colorOf(r.fill), k });
          else {
            const enc = '<' + [...p.text].map(ch => { const c = st.fi.encodable.get(ch); return st.fi.twoByte ? c.toString(16).padStart(4, '0') : c.toString(16).padStart(2, '0'); }).join('').toUpperCase() + '>';
            block += 'BT ' + r.fill.join(' ') + ' /' + r.fname + ' ' + fmt(r.fs) + ' Tf ' + fmt(r.Tc) + ' Tc 0 Tw ' + fmt(r.Th * 100 * k) + ' Tz ' + fmt(r.Ts) + ' Ts ' + (r.Tr || 0) + ' Tr ' + [st.M[0], st.M[1], st.M[2], st.M[3]].map(fmt).join(' ') + ' ' + fmt(x) + ' ' + fmt(y) + ' Tm ' + enc + ' Tj ET\n';
          }
          x += wpx;
        }
      });
    });
    const stream = ctx.flateStream(fromLatin1('q\n' + s + '\nQ\nq' + block + 'Q\n'));
    page.node.set(L().PDFName.of('Contents'), ctx.register(stream));
    for (const d of eqDraws) page.drawText(d.text, { x: d.x, y: d.y, size: d.size, font: d.f, color: d.color, ...(d.k < 1 ? {} : {}) });
    return { lines: lay.length, oldLines: oldN, extra: sh.extra, compressed: compressed ? Math.round(k * 100) : 0, align: pl.align, cell: !!pl.cell, fonts: [...usedEq], missing: [...missingAll] };
  }

  /* ---------- desplazamiento del contenido por debajo de yT ---------- */
  function shiftContent(s, yT, extra, xr, footer = -1e9, box = null) {
    const { _lex: lex, _mul: mul, _fmt: fmt } = E();
    const toks = lex(s); const edits = [];
    let ctm = [1, 0, 0, 1, 0, 0]; const st = []; let ops = [];
    let Tm = [1, 0, 0, 1, 0, 0], Tlm = Tm.slice(), fs = 0, Ts = 0, Th = 1, TL = 0, shifted = false;
    const inX = x => !xr || (x >= xr[0] && x <= xr[1]);
    const below = (x, y) => y < yT && y > footer && inX(x);
    const mv = (x, y) => { // punto local → punto local desplazado (si está debajo)
      const u = ap(ctm, x, y); if (!below(u[0], u[1])) return null;
      const back = ap(inv(ctm), u[0], u[1] - extra); return back;
    };
    const numsEdit = (from, to, vals) => edits.push({ s: from.s, e: to.e, t: vals.map(fmt).join(' ') });
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t !== 'op') {
        if (t.t === '[') { let d = 1, j = k + 1; while (j < toks.length && d) { if (toks[j].t === '[') d++; else if (toks[j].t === ']') d--; j++; } ops.push({ t: 'arr', s: t.s, e: toks[j - 1].e }); k = j - 1; continue; }
        if (t.t === '<<') { let d = 1, j = k + 1; while (j < toks.length && d) { if (toks[j].t === '<<') d++; else if (toks[j].t === '>>') d--; j++; } ops.push({ t: 'dict', s: t.s, e: toks[j - 1].e }); k = j - 1; continue; }
        ops.push(t); continue;
      }
      const o = t.v, a = ops; ops = [];
      const n = i => a[i] && a[i].t === 'num' ? a[i].v : 0;
      switch (o) {
        case 'q': st.push(ctm.slice()); break;
        case 'Q': ctm = st.pop() || ctm; break;
        case 'cm': ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], ctm); break;
        case 'm': case 'l': { const p = mv(n(0), n(1)); if (p && a.length >= 2) numsEdit(a[0], a[1], p); break; }
        case 'c': { if (a.length < 6) break; const v = []; let any = false; for (let i = 0; i < 6; i += 2) { const p = mv(n(i), n(i + 1)); any = any || !!p; v.push(...(p || [n(i), n(i + 1)])); } if (any) numsEdit(a[0], a[5], v); break; }
        case 'v': case 'y': { if (a.length < 4) break; const v = []; let any = false; for (let i = 0; i < 4; i += 2) { const p = mv(n(i), n(i + 1)); any = any || !!p; v.push(...(p || [n(i), n(i + 1)])); } if (any) numsEdit(a[0], a[3], v); break; }
        case 're': {
          if (a.length < 4) break; const x = n(0), y = n(1), w = n(2), h = n(3);
          if (box) { const p1 = ap(ctm, x, y), p2 = ap(ctm, x + w, y + h); if (Math.abs(p2[0] - p1[0]) > 0.8 * (box[2] - box[0]) && Math.abs(p2[1] - p1[1]) > 0.5 * (box[3] - box[1])) break; }
          const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => ({ o: [px, py], p: mv(px, py) }));
          const cnt = pts.filter(q => q.p).length; if (!cnt) break;
          if (cnt === 4 && Math.abs(ctm[1]) < 1e-6 && Math.abs(ctm[2]) < 1e-6) { const p0 = pts[0].p; numsEdit(a[0], a[3], [p0[0], p0[1], w, h]); }
          else { const P = pts.map(q => q.p || q.o); edits.push({ s: a[0].s, e: t.e, t: `${fmt(P[0][0])} ${fmt(P[0][1])} m ${fmt(P[1][0])} ${fmt(P[1][1])} l ${fmt(P[2][0])} ${fmt(P[2][1])} l ${fmt(P[3][0])} ${fmt(P[3][1])} l h` }); }
          break;
        }
        case 'Do': { // M×ctm = ctm×T  ⇒  M = ctm×T×ctm⁻¹
          const u = ap(ctm, 0, 0);
          if (below(u[0], u[1] + 0.01) && a[0]) { const T = [1, 0, 0, 1, 0, -extra]; edits.push({ s: a[0].s, e: a[0].s, t: 'q ' + mul(mul(ctm, T), inv(ctm)).map(fmt).join(' ') + ' cm ' }); edits.push({ s: t.e, e: t.e, t: ' Q' }); }
          break;
        }
        case 'BT': Tm = [1, 0, 0, 1, 0, 0]; Tlm = Tm.slice(); shifted = false; break;
        case 'Tf': fs = n(1); break; case 'Ts': Ts = n(0); break; case 'Tz': Th = n(0) / 100; break; case 'TL': TL = n(0); break;
        case 'Td': Tlm = mul([1, 0, 0, 1, n(0), n(1)], Tlm); Tm = Tlm.slice(); break;
        case 'TD': TL = -n(1); Tlm = mul([1, 0, 0, 1, n(0), n(1)], Tlm); Tm = Tlm.slice(); break;
        case 'T*': Tlm = mul([1, 0, 0, 1, 0, -TL], Tlm); Tm = Tlm.slice(); break;
        case 'Tm': {
          Tlm = [n(0), n(1), n(2), n(3), n(4), n(5)]; Tm = Tlm.slice();
          const u = ap(mul(Tm, ctm), 0, Ts);
          if (below(u[0], u[1]) && a.length >= 6) { const d = lin(inv(ctm), 0, -extra); numsEdit(a[0], a[5], [n(0), n(1), n(2), n(3), n(4) + d[0], n(5) + d[1]]); shifted = true; } else shifted = false;
          break;
        }
        case 'Tj': case 'TJ': case "'": case '"': {
          let M = Tm;
          if (o === "'" || o === '"') M = mul([1, 0, 0, 1, 0, -TL], Tlm);
          const u = ap(mul(M, ctm), 0, Ts);
          if (below(u[0], u[1]) && !shifted && a[0]) {
            const d = lin(inv(mul(Tlm, ctm)), 0, -extra);
            edits.push({ s: a[0].s, e: a[0].s, t: fmt(d[0]) + ' ' + fmt(d[1]) + ' Td ' });
            shifted = true;
          } else if (!below(u[0], u[1]) && shifted && u[1] >= yT) { /* volvió por encima: no se corrige */ }
          if (o === "'" || o === '"') { Tlm = mul([1, 0, 0, 1, 0, -TL], Tlm); Tm = Tlm.slice(); }
          break;
        }
        default: break;
      }
    }
    edits.sort((x, y) => y.s - x.s || y.e - x.e);
    for (const e of edits) s = s.slice(0, e.s) + e.t + s.slice(e.e);
    return s;
  }
  function shiftAnnots(doc, page, yT, extra, xr, footer = -1e9) {
    const { PDFName, PDFArray, PDFDict, PDFNumber } = L();
    const annots = page.node.Annots(); if (!annots) return;
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i); if (!(a instanceof PDFDict)) continue;
      const ft = a.lookup(PDFName.of('FT')); const st = a.lookup(PDFName.of('Subtype'));
      if ((ft && ft.toString() === '/Sig') || (st && st.toString() === '/Widget')) continue; // firmas y campos: no se tocan
      const r = a.lookup(PDFName.of('Rect'), PDFArray); if (!r) continue;
      const v = r.asArray().map(x => doc.context.lookup(x).asNumber());
      if (v[3] < yT && v[1] > footer && (!xr || (v[0] >= xr[0] - 2 && v[2] <= xr[1] + 2))) a.set(PDFName.of('Rect'), doc.context.obj([v[0], v[1] - extra, v[2], v[3] - extra]));
    }
  }

  G.Reflow = { plan, apply, lines, geometry, _shift: shiftContent };
})(window);
