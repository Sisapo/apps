/* PDFEdit — edición del texto real de un PDF conservando fuente, tamaño, color y posición.
   Interpreta el contenido de la página, localiza las órdenes de texto, las vacía sin mover el resto
   y escribe el texto nuevo con la misma fuente incrustada (o una métricamente equivalente si faltan letras). */
(function (G) {
  'use strict';
  const L = () => G.PDFLib;
  let AGL = null;
  async function agl() { if (!AGL) { try { AGL = await (await fetch('agl.json')).json(); } catch (e) { AGL = {}; } } return AGL; }

  /* ---------- utilidades ---------- */
  const latin1 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; };
  const fromLatin1 = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const mul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
  const I = () => [1, 0, 0, 1, 0, 0];
  const fmt = n => { const r = Math.round(n * 10000) / 10000; return Object.is(r, -0) ? '0' : String(r); };
  const WS = c => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';
  const DL = c => '()<>[]{}/%'.includes(c);
  const cp1252 = new TextDecoder('windows-1252'), macRoman = (() => { try { return new TextDecoder('macintosh'); } catch (e) { return cp1252; } })();

  /* ---------- análisis léxico del contenido ---------- */
  function lex(s) {
    const t = []; let i = 0; const n = s.length;
    while (i < n) {
      const c = s[i];
      if (WS(c)) { i++; continue; }
      if (c === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
      const st = i;
      if (c === '(') { let d = 1; i++; while (i < n && d > 0) { if (s[i] === '\\') { i += 2; continue; } if (s[i] === '(') d++; else if (s[i] === ')') d--; i++; } t.push({ t: 'str', s: st, e: i }); continue; }
      if (c === '<') { if (s[i + 1] === '<') { t.push({ t: '<<', s: i, e: i + 2 }); i += 2; continue; } const j = s.indexOf('>', i); i = j < 0 ? n : j + 1; t.push({ t: 'hex', s: st, e: i }); continue; }
      if (c === '>' && s[i + 1] === '>') { t.push({ t: '>>', s: i, e: i + 2 }); i += 2; continue; }
      if ('[]{}'.includes(c)) { t.push({ t: c, s: i, e: i + 1 }); i++; continue; }
      if (c === '/') { i++; while (i < n && !WS(s[i]) && !DL(s[i])) i++; t.push({ t: 'name', v: s.slice(st + 1, i), s: st, e: i }); continue; }
      while (i < n && !WS(s[i]) && !DL(s[i])) i++;
      if (i === st) { i++; continue; }
      const w = s.slice(st, i);
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) t.push({ t: 'num', v: +w, s: st, e: i });
      else {
        t.push({ t: 'op', v: w, s: st, e: i });
        if (w === 'ID') { const m = s.slice(i).search(/[\s]EI(?=[\s]|$)/); i = m < 0 ? n : i + m + 3; t.push({ t: 'op', v: 'EI', s: i - 2, e: i }); }
      }
    }
    return t;
  }
  function strBytes(s, tok) { // bytes de una cadena literal o hexadecimal
    const raw = s.slice(tok.s + 1, tok.e - 1);
    if (tok.t === 'hex') { const h = raw.replace(/[^0-9a-fA-F]/g, ''); const out = []; for (let i = 0; i < h.length; i += 2) out.push(parseInt((h[i] + (h[i + 1] || '0')), 16)); return out; }
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c !== '\\') { out.push(raw.charCodeAt(i) & 255); continue; }
      const d = raw[++i];
      if (d === undefined) break;
      if (d === 'n') out.push(10); else if (d === 'r') out.push(13); else if (d === 't') out.push(9); else if (d === 'b') out.push(8); else if (d === 'f') out.push(12);
      else if (d === '\r') { if (raw[i + 1] === '\n') i++; } else if (d === '\n') { }
      else if (/[0-7]/.test(d)) { let o = d; while (o.length < 3 && /[0-7]/.test(raw[i + 1])) o += raw[++i]; out.push(parseInt(o, 8) & 255); }
      else out.push(d.charCodeAt(0) & 255);
    }
    return out;
  }

  /* ---------- fuentes ---------- */
  function parseCMap(text) {
    const map = new Map(); let nb = 1;
    const hexToCode = h => parseInt(h, 16);
    const hexToStr = h => { let s = ''; for (let i = 0; i + 3 < h.length + 1; i += 4) s += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return s; };
    for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { nb = Math.max(nb, m[1].length / 2); map.set(hexToCode(m[1]), hexToStr(m[2])); }
    for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
        nb = Math.max(nb, m[1].length / 2); const lo = hexToCode(m[1]), hi = hexToCode(m[2]);
        if (hi - lo > 65535) continue;
        if (m[3][0] === '<') { const base = m[3].slice(1, -1); const last = parseInt(base.slice(-4), 16); const pre = hexToStr(base.slice(0, -4)); for (let c = lo; c <= hi; c++) map.set(c, pre + String.fromCharCode(last + c - lo)); }
        else { const arr = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map(x => hexToStr(x[1])); for (let c = lo; c <= hi && c - lo < arr.length; c++) map.set(c, arr[c - lo]); }
      }
    }
    return { map, nb };
  }
  const STD_NAMES = /^(Times|Helvetica|Courier|Symbol|ZapfDingbats|Arial|TimesNewRoman|CourierNew)/i;
  async function fontInfo(ctx, dict, resName, stdDoc) {
    const { PDFName, PDFArray, PDFDict, PDFNumber, PDFStream, PDFRawStream } = L();
    const get = (d, k) => d && d.lookup(PDFName.of(k));
    const num = o => o instanceof PDFNumber ? o.asNumber() : (o && o.asNumber ? o.asNumber() : null);
    const nameOf = o => o ? o.toString().replace(/^\//, '') : '';
    const subtype = nameOf(get(dict, 'Subtype'));
    const baseFont = nameOf(get(dict, 'BaseFont')).replace(/#20/g, ' ');
    const fi = { res: resName, subtype, baseFont, clean: baseFont.replace(/^[A-Z]{6}\+/, ''), subset: /^[A-Z]{6}\+/.test(baseFont), twoByte: false, unsupported: false, used: new Set() };
    let toU = null;
    const tu = get(dict, 'ToUnicode');
    if (tu instanceof PDFRawStream || tu instanceof PDFStream) { try { toU = parseCMap(latin1(L().decodePDFRawStream(tu).decode())); } catch (e) { } }
    let desc = get(dict, 'FontDescriptor');
    if (subtype === 'Type0') {
      fi.twoByte = true;
      const enc = nameOf(get(dict, 'Encoding'));
      if (enc !== 'Identity-H') fi.unsupported = true;
      const df = get(dict, 'DescendantFonts'); const d0 = df instanceof PDFArray ? df.lookup(0) : null;
      desc = get(d0, 'FontDescriptor');
      const DW = num(get(d0, 'DW')) ?? 1000; const W = new Map();
      const w = get(d0, 'W');
      if (w instanceof PDFArray) {
        const a = w.asArray().map(x => ctx.lookup(x)); let k = 0;
        while (k < a.length) {
          const c1 = num(a[k]); const nx = a[k + 1];
          if (nx instanceof PDFArray) { nx.asArray().forEach((v, j) => W.set(c1 + j, num(ctx.lookup(v)))); k += 2; }
          else { const c2 = num(nx), wv = num(a[k + 2]); for (let c = c1; c <= c2 && c - c1 < 65536; c++) W.set(c, wv); k += 3; }
        }
      }
      fi.width = c => W.has(c) ? W.get(c) : DW;
      fi.toUni = c => (toU && toU.map.get(c)) || '';
      fi.encodable = toU ? new Map([...toU.map].filter(([c, u]) => u.length === 1).map(([c, u]) => [u, c])) : new Map();
    } else {
      const first = num(get(dict, 'FirstChar')) ?? 0; const widths = get(dict, 'Widths');
      const wArr = widths instanceof PDFArray ? widths.asArray().map(x => num(ctx.lookup(x)) || 0) : null;
      const missing = num(get(desc, 'MissingWidth')) || 0;
      let stdFont = null;
      if (!wArr && STD_NAMES.test(fi.clean)) {
        const nm = /courier/i.test(fi.clean) ? 'Courier' : /times/i.test(fi.clean) ? 'TimesRoman' : /symbol/i.test(fi.clean) ? 'Symbol' : /zapf/i.test(fi.clean) ? 'ZapfDingbats' : 'Helvetica';
        const b = /bold/i.test(fi.clean), it = /italic|oblique/i.test(fi.clean);
        const key = nm === 'Symbol' || nm === 'ZapfDingbats' ? nm : nm + (b && it ? (nm === 'TimesRoman' ? 'BoldItalic' : 'BoldOblique') : b ? 'Bold' : it ? (nm === 'TimesRoman' ? 'Italic' : 'Oblique') : '');
        try { stdFont = stdDoc.embedStandardFont(L().StandardFonts[key] || L().StandardFonts.Helvetica); } catch (e) { }
      }
      // codificación base + Differences
      const encObj = get(dict, 'Encoding'); let base = 'WinAnsiEncoding'; const diffs = new Map();
      if (encObj instanceof PDFDict) {
        const be = get(encObj, 'BaseEncoding'); if (be) base = nameOf(be);
        const d = get(encObj, 'Differences');
        if (d instanceof PDFArray) { let code = 0; for (const x of d.asArray()) { const v = ctx.lookup(x); if (v instanceof PDFNumber) code = v.asNumber(); else { diffs.set(code++, nameOf(v)); } } }
      } else if (encObj) base = nameOf(encObj);
      const A = await agl();
      const glyphUni = nm => A[nm] || (/^uni([0-9A-F]{4})$/.test(nm) ? String.fromCharCode(parseInt(nm.slice(3), 16)) : /^u([0-9A-F]{4,6})$/.test(nm) ? String.fromCodePoint(parseInt(nm.slice(1), 16)) : '');
      const baseUni = c => base === 'MacRomanEncoding' ? macRoman.decode(new Uint8Array([c])) : c < 32 ? '' : cp1252.decode(new Uint8Array([c]));
      fi.toUni = c => (toU && toU.map.get(c)) || (diffs.has(c) ? glyphUni(diffs.get(c)) : baseUni(c));
      fi.width = c => { if (wArr) { const w = wArr[c - first]; return w == null ? missing : w; } if (stdFont) { try { const ch = fi.toUni(c); return ch ? stdFont.widthOfTextAtSize(ch, 1000) : 0; } catch (e) { return 500; } } return 500; };
      fi.encodable = new Map();
      for (let c = 0; c < 256; c++) { const u = fi.toUni(c); if (u && u.length === 1 && !fi.encodable.has(u)) fi.encodable.set(u, c); }
    }
    const fontFile = desc && (get(desc, 'FontFile') || get(desc, 'FontFile2') || get(desc, 'FontFile3'));
    fi.embedded = !!fontFile;
    const flags = num(get(desc, 'Flags')) || 0; const weight = num(get(desc, 'FontWeight')) || 0; const angle = num(get(desc, 'ItalicAngle')) || 0;
    fi.bold = /bold|black|heavy|semibold|demi/i.test(fi.clean) || weight >= 600 || !!(flags & 0x40000);
    fi.italic = /italic|oblique/i.test(fi.clean) || angle !== 0 || !!(flags & 0x40);
    fi.serif = !!(flags & 2);
    fi.split = bytes => { const out = []; if (fi.twoByte) { for (let i = 0; i + 1 < bytes.length; i += 2) out.push((bytes[i] << 8) | bytes[i + 1]); } else for (const b of bytes) out.push(b); return out; };
    return fi;
  }

  /* ---------- interpretación de la página ---------- */
  async function analyze(state, pageIndex) {
    const { PDFName, PDFArray, PDFDict, PDFRawStream, PDFContentStream } = L();
    const doc = state.doc, ctx = doc.context, page = doc.getPage(pageIndex);
    const node = page.node;
    const contents = node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map(r => ctx.lookup(r)) : contents ? [contents] : [];
    const parts = streams.map(st => {
      if (st instanceof PDFRawStream) return latin1(L().decodePDFRawStream(st).decode());
      if (st && st.getContents) return latin1(st.getContents());
      return '';
    });
    const s = parts.join('\n');
    const res = node.Resources();
    const fontsDict = res && res.lookup(PDFName.of('Font'));
    const stdDoc = await L().PDFDocument.create();
    const fonts = {};
    const font = async nm => {
      if (fonts[nm] !== undefined) return fonts[nm];
      const d = fontsDict instanceof PDFDict ? fontsDict.lookup(PDFName.of(nm)) : null;
      fonts[nm] = d instanceof PDFDict ? await fontInfo(ctx, d, nm, stdDoc) : null;
      return fonts[nm];
    };
    const toks = lex(s);
    const runs = [];
    let gs = { ctm: I(), fill: [], cs: '', Tc: 0, Tw: 0, Th: 1, TL: 0, font: null, fname: '', fs: 0, Tr: 0, Ts: 0 };
    const stack = []; let Tm = I(), Tlm = I(); let ops = [];
    const showBytes = (bytes, run) => {
      const f = gs.font; if (!f) return;
      for (const c of f.split(bytes)) {
        const w0 = f.width(c) || 0; const sp = !f.twoByte && c === 32 ? gs.Tw : 0;
        const tx = ((w0 / 1000) * gs.fs + gs.Tc + sp) * gs.Th;
        Tm = mul([1, 0, 0, 1, tx, 0], Tm);
        run.adv += tx; const u = f.toUni(c); run.text += u; if (u) for (const ch of u) f.used.add(ch);
        if (u && u.trim()) run.lastNs = Tm.slice();
      }
    };
    const beginRun = (opTok, kind, startTok) => {
      const Trm = mul(mul([gs.fs * gs.Th, 0, 0, gs.fs, 0, gs.Ts], Tm), gs.ctm);
      return { kind, opS: startTok.s, opE: opTok.e, fname: gs.fname, font: gs.font, fs: gs.fs, Th: gs.Th, Tc: gs.Tc, Tw: gs.Tw, Ts: gs.Ts, Tr: gs.Tr,
        fill: gs.cs ? [gs.cs, ...gs.fill] : gs.fill.slice(), Tm: Tm.slice(), ctm: gs.ctm.slice(), x: Trm[4], y: Trm[5], size: Math.hypot(Trm[2], Trm[3]), text: '', adv: 0, kern: 0 };
    };
    const finishRun = (r) => { const End = mul(mul([1, 0, 0, 1, 0, gs.Ts], Tm), gs.ctm); r.x2 = End[4]; r.y2 = End[5]; r.x2t = r.lastNs ? mul(mul([1, 0, 0, 1, 0, gs.Ts], r.lastNs), gs.ctm)[4] : r.x; delete r.lastNs; runs.push(r); };
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (tk.t !== 'op') {
        if (tk.t === '[') { let d = 1, j = k + 1; const items = []; while (j < toks.length && d > 0) { if (toks[j].t === '[') d++; else if (toks[j].t === ']') { d--; if (!d) break; } else if (d === 1) items.push(toks[j]); j++; } ops.push({ t: 'arr', items, s: tk.s, e: (toks[j] || tk).e }); k = j; continue; }
        if (tk.t === '<<') { let d = 1, j = k + 1; while (j < toks.length && d > 0) { if (toks[j].t === '<<') d++; else if (toks[j].t === '>>') d--; j++; } ops.push({ t: 'dict', s: tk.s, e: toks[j - 1].e }); k = j - 1; continue; }
        ops.push(tk); continue;
      }
      const op = tk.v, a = ops; ops = [];
      const n = i => a[i] && a[i].t === 'num' ? a[i].v : 0;
      const first = a[0] || tk;
      const raw = () => s.slice(first.s, tk.e);
      switch (op) {
        case 'q': stack.push(JSON.parse(JSON.stringify({ ...gs, font: null })) ); stack[stack.length - 1].__font = gs.font; break;
        case 'Q': if (stack.length) { const p = stack.pop(); const f = p.__font; delete p.__font; gs = { ...p, font: f }; } break;
        case 'cm': gs.ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], gs.ctm); break;
        case 'g': case 'rg': case 'k': gs.fill = [raw()]; gs.cs = ''; break;
        case 'cs': gs.cs = raw(); gs.fill = []; break;
        case 'sc': case 'scn': gs.fill = [raw()]; break;
        case 'BT': Tm = I(); Tlm = I(); break;
        case 'Tf': gs.fname = a[0] && a[0].v || ''; gs.fs = n(1); gs.font = await font(gs.fname); break;
        case 'Tc': gs.Tc = n(0); break; case 'Tw': gs.Tw = n(0); break; case 'Tz': gs.Th = n(0) / 100; break;
        case 'TL': gs.TL = n(0); break; case 'Ts': gs.Ts = n(0); break; case 'Tr': gs.Tr = n(0); break;
        case 'Td': Tlm = mul([1, 0, 0, 1, n(0), n(1)], Tlm); Tm = Tlm.slice(); break;
        case 'TD': gs.TL = -n(1); Tlm = mul([1, 0, 0, 1, n(0), n(1)], Tlm); Tm = Tlm.slice(); break;
        case 'Tm': Tlm = [n(0), n(1), n(2), n(3), n(4), n(5)]; Tm = Tlm.slice(); break;
        case 'T*': Tlm = mul([1, 0, 0, 1, 0, -gs.TL], Tlm); Tm = Tlm.slice(); break;
        case 'Tj': case "'": case '"': {
          if (op === "'" || op === '"') { if (op === '"') { gs.Tw = n(0); gs.Tc = n(1); } Tlm = mul([1, 0, 0, 1, 0, -gs.TL], Tlm); Tm = Tlm.slice(); }
          const st = a[a.length - 1]; if (!st || (st.t !== 'str' && st.t !== 'hex')) break;
          const r = beginRun(tk, op, first); showBytes(strBytes(s, st), r); finishRun(r); break;
        }
        case 'TJ': {
          const arr = a[0]; if (!arr || arr.t !== 'arr') break;
          const r = beginRun(tk, 'TJ', first);
          for (const it of arr.items) {
            if (it.t === 'num') { const tx = -it.v / 1000 * gs.fs * gs.Th; Tm = mul([1, 0, 0, 1, tx, 0], Tm); r.kern += tx; if (it.v < -200 && r.text && !r.text.endsWith(' ')) r.text += ' '; }
            else if (it.t === 'str' || it.t === 'hex') showBytes(strBytes(s, it), r);
          }
          finishRun(r); break;
        }
        default: break;
      }
    }
    return { s, runs, fonts, streams: streams.length };
  }

  /* runs de la línea indicada por un elemento de pdf.js */
  function runsForItem(an, item) {
    const t = item.transform; const h = Math.hypot(t[2], t[3]) || 10; const x0 = t[4], y0 = t[5], x1 = x0 + (item.width || 0);
    const sel = an.runs.filter(r => r.Tr !== 3 && r.Tr !== 7 && Math.abs(r.y - y0) < h * 0.35 && r.x >= x0 - h * 0.6 && r.x <= x1 + h * 0.2 && r.text.trim());
    return sel.sort((a, b) => a.x - b.x);
  }

  /* ---------- fuentes equivalentes (métricamente compatibles) ---------- */
  function equivalent(fi) {
    const n = (fi ? fi.clean : '').toLowerCase();
    const fam = /calibri|carlito/.test(n) ? 'Carlito' : /cambria|caladea/.test(n) ? 'Caladea'
      : /courier|consol|mono|typewriter|lucida console/.test(n) ? 'Cousine'
      : /times|georgia|garamond|book ?antiqua|palatino|minion|serif(?!-)|roman|cambria/.test(n) && !/sans/.test(n) ? 'Tinos'
      : fi && fi.serif && !/sans|arial|helvetica|verdana|tahoma|segoe/.test(n) ? 'Tinos' : 'LiberationSans';
    const b = fi && fi.bold, it = fi && fi.italic;
    const style = b && it ? 'BoldItalic' : b ? 'Bold' : it ? 'Italic' : 'Regular';
    const label = { Carlito: 'Carlito (equivale a Calibri)', Caladea: 'Caladea (equivale a Cambria)', Cousine: 'Cousine (equivale a Courier New)', Tinos: 'Tinos (equivale a Times New Roman)', LiberationSans: 'Liberation Sans (equivale a Arial)' }[fam];
    return { file: 'fonts/' + fam + '-' + style + '.ttf', label: label + (style !== 'Regular' ? ' ' + { Bold: 'negrita', Italic: 'cursiva', BoldItalic: 'negrita cursiva' }[style] : '') };
  }
  function colorOf(fill) {
    const { rgb, grayscale, cmyk } = L();
    const last = fill[fill.length - 1] || ''; const nums = (last.match(/-?\d*\.?\d+/g) || []).map(Number);
    const op = (last.trim().split(/\s+/).pop() || '');
    if (op === 'g' || (op.startsWith('sc') && nums.length === 1)) return grayscale(nums[0] ?? 0);
    if (op === 'rg' || (op.startsWith('sc') && nums.length === 3)) return rgb(nums[0], nums[1], nums[2]);
    if (op === 'k' || (op.startsWith('sc') && nums.length === 4)) return cmyk(nums[0], nums[1], nums[2], nums[3]);
    return rgb(0, 0, 0);
  }

  /* ---------- sustitución ---------- */
  /** Agrupa los runs consecutivos con la misma fuente y tamaño (tramos de estilo). */
  function segments(runs) {
    const out = [];
    for (const r of runs) { const l = out[out.length - 1]; if (l && l.fname === r.fname && Math.abs(l.fs - r.fs) < 0.01) l.runs.push(r); else out.push({ fname: r.fname, fs: r.fs, font: r.font, runs: [r] }); }
    out.forEach(g => { g.text = g.runs.map(r => r.text).join(''); g.size = g.runs[0].size; g.label = (g.font ? g.font.clean : g.fname) + ' · ' + (Math.round(g.size * 10) / 10) + ' pt'; });
    return out;
  }
  function missingFor(fi, text) {
    const chars = [...new Set([...text])]; if (!fi || fi.unsupported) return chars;
    return chars.filter(ch => { const code = fi.encodable.get(ch); return !(code !== undefined && (!fi.embedded || !fi.subset || fi.used.has(ch) || (ch === ' ' && fi.width(code) > 0))); });
  }
  /** segs: [{runs, text}] (o runs + texto). Devuelve {mode, font, missing}. */
  async function replace(state, pageIndex, an, segs, newText) {
    const { PDFName } = L();
    if (!segs[0] || !segs[0].runs) segs = [{ runs: segs, text: newText }];
    segs = segs.map(g => ({ ...g, r0: g.runs[0], fi: g.runs[0].font }));
    const multi = segs.length > 1;
    if (multi) segs.forEach(g => g.text = String(g.text).replace(/\r?\n/g, ' '));
    const all = segs.flatMap(g => g.runs);
    const doc = state.doc, ctx = doc.context, page = doc.getPage(pageIndex);
    segs.forEach(g => g.missing = missingFor(g.fi, String(g.text).replace(/\r?\n/g, '')));
    const missing = [...new Set(segs.flatMap(g => g.missing))];
    // 1) vaciar las órdenes originales sin alterar la posición del texto posterior
    let s = an.s;
    for (const r of all.slice().sort((a, b) => b.opS - a.opS)) {
      const total = r.adv + r.kern; const kern = r.fs && r.Th ? -(total / (r.fs * r.Th)) * 1000 : 0;
      let rep = '[' + fmt(kern) + '] TJ';
      if (r.kind === "'") rep = 'T* ' + rep;
      if (r.kind === '"') rep = fmt(r.Tw) + ' Tw ' + fmt(r.Tc) + ' Tc T* ' + rep;
      s = s.slice(0, r.opS) + rep + s.slice(r.opE);
    }
    const R0 = segs[0].r0; const M = mul(R0.Tm, R0.ctm);
    let block = '', mode, fontLabel;
    if (!missing.length) {
      mode = 'original'; fontLabel = [...new Set(segs.map(g => g.fi.clean))].join(' + ');
      block = '\nq BT ' + M.map(fmt).join(' ') + ' Tm ';
      for (const g of segs) {
        const r0 = g.r0, fi = g.fi;
        const enc = t => '<' + [...t].map(ch => { const c = fi.encodable.get(ch); return fi.twoByte ? c.toString(16).padStart(4, '0') : c.toString(16).padStart(2, '0'); }).join('').toUpperCase() + '>';
        block += r0.fill.join(' ') + ' /' + r0.fname + ' ' + fmt(r0.fs) + ' Tf ' + fmt(r0.Tc) + ' Tc ' + fmt(r0.Tw) + ' Tw ' + fmt(r0.Th * 100) + ' Tz ' + fmt(r0.Ts) + ' Ts ' + (r0.Tr || 0) + ' Tr ';
        String(g.text).split(/\r?\n/).forEach((ln, i) => { if (i) block += '0 ' + fmt(-r0.fs * 1.2) + ' Td '; block += enc(ln) + ' Tj '; });
      }
      block += 'ET Q\n';
    }
    const stream = ctx.flateStream(fromLatin1('q\n' + s + '\nQ' + block));
    page.node.set(PDFName.of('Contents'), ctx.register(stream));
    if (missing.length) {
      // 2) fuente equivalente incrustada (subconjunto), tramo a tramo
      mode = 'equivalente';
      if (!G.fontkit) await G.Office.need('lib/fontkit.umd.min.js');
      doc.registerFontkit(G.fontkit);
      const cache = {}; const labels = new Set();
      const ang = Math.atan2(M[1], M[0]); const cos = Math.cos(ang), sin = Math.sin(ang);
      let x = R0.x, y = R0.y;
      for (const g of segs) {
        const eq = equivalent(g.fi); labels.add(eq.label);
        if (!cache[eq.file]) cache[eq.file] = await doc.embedFont(new Uint8Array(await (await fetch(eq.file)).arrayBuffer()), { subset: true });
        const f = cache[eq.file]; const size = g.r0.size; const color = colorOf(g.r0.fill);
        const lines = String(g.text).split(/\r?\n/);
        lines.forEach((ln, i) => {
          const lx = x + sin * i * size * 1.2, ly = y - cos * i * size * 1.2;
          page.drawText(ln, { x: lx, y: ly, size, font: f, color, rotate: L().degrees(ang * 180 / Math.PI) });
          if (i === lines.length - 1) { const w = f.widthOfTextAtSize(ln, size); x = lx + cos * w; y = ly + sin * w; }
        });
      }
      fontLabel = [...labels].join(' + ');
    }
    return { mode, font: fontLabel, missing, original: [...new Set(segs.map(g => g.fi ? g.fi.clean : g.fname))].join(' + ') };
  }

  G.PDFEdit = { analyze, runsForItem, segments, replace, equivalent, missingFor, _lex: lex, _mul: mul, _fmt: fmt, _latin1: latin1, _fromLatin1: fromLatin1, _colorOf: colorOf };
})(window);
