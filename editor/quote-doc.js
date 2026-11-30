/* A.D. Engineering — the quotation page, a copy of the owner's own Word quotation (Letter size, measured in points).
   ONE layout is drawn two ways: on a <canvas> for the preview and into jsPDF for the PDF, so the preview is the PDF.
   Fonts: "AD Bonum" (a Bookman Old Style design, see fonts/README.txt) — the same letter widths as the original.
   Text that the font has no letters for (e.g. Sinhala) is drawn by the browser and placed in the PDF as a sharp picture. */
(() => {
  const W = 612, H = 792;
  const NAVY = [0, 32, 96], RED = [255, 0, 0], BLACK = [0, 0, 0], WHITE = [255, 255, 255], GREY = [100, 100, 100];
  const X = [66.36, 100.34, 339.53, 389.11, 456.55, 537.58];      // table column lines
  const LW = 0.48;                                                 // table line width
  const STEP = 16.02;                                              // one table row
  const HEAD_H = 46.70, FIRST = 27.84, PAD_B = 20.76, TOT_H = 26.52, TOT_BASE = 11.76;
  const NOTE_FIRST = 28.47, NOTE_STEP = 16.86;
  const TOP2 = 72;                                                 // table top on page 2, 3, …
  const LIMIT = 738;                                               // the table never goes below this
  const FONT = '"AD Bonum", "Noto Serif Sinhala", "Noto Sans Sinhala", "Iskoola Pota", serif';
  // letters inside the AD Bonum font (everything else is drawn as a picture in the PDF)
  const LATIN = /^[\x20-\x7e -ķĹ-ňŊ-ťŨ-ſ–—‘’“”•…]*$/;
  const UNIT_EN = { ft: 'ft', Nos: 'Nos', 'sq.ft': 'sq.ft', m: 'm' };
  const HERE = new URL('.', document.currentScript ? document.currentScript.src : location.href);   // the /editor/ folder

  const fontStr = (size, bold) => `${bold ? 700 : 400} ${size}px ${FONT}`;
  const mctx = document.createElement('canvas').getContext('2d');
  const width = (s, size, bold) => { mctx.font = fontStr(100, bold); return mctx.measureText(String(s)).width * size / 100; };
  const fit = (s, size, bold, maxW, min = 7) => { let z = size; while (z > min && width(s, z, bold) > maxW) z -= 0.25; return z; };
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

  const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const money = n => round2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qtyStr = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 });
  const pad = n => String(n ?? '').padStart(5, '0');
  const dmy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/,/g, '').trim()); return Number.isFinite(n) ? n : null; };
  const amountOf = it => { const q = num(it.q), p = num(it.p); return q === null || p === null ? null : round2(q * p); };
  const totalOf = items => round2((items || []).reduce((a, it) => a + (amountOf(it) || 0), 0));

  function wrap(s, size, bold, maxW){
    const words = String(s ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const out = []; let cur = '';
    for (const w of words){
      const t = cur ? cur + ' ' + w : w;
      if (!cur || width(t, size, bold) <= maxW) cur = t; else { out.push(cur); cur = w; }
      while (cur.length > 1 && width(cur, size, bold) > maxW){         // one very long word: cut it
        let i = cur.length - 1; while (i > 1 && width(cur.slice(0, i), size, bold) > maxW) i--;
        out.push(cur.slice(0, i)); cur = cur.slice(i);
      }
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
  }

  // ---------------------------------------------------------------- layout → pages of drawing steps
  function layout(q){
    const pages = []; let ops;
    const page = () => { ops = []; pages.push(ops); };
    const T = (s, x, y, o = {}) => {
      s = String(s ?? ''); if (!s.trim()) return;
      const size = o.size || 12, bold = !!o.bold, w = width(s, size, bold);
      const ax = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
      ops.push({ t: 'text', s, x: ax, y, size, bold, color: o.color || BLACK, w });
    };
    const V = (s, x, y, maxW) => T(s, x, y, { size: fit(String(s ?? ''), 12, false, maxW) });
    const L = (x1, y1, x2, y2) => ops.push({ t: 'line', x1, y1, x2, y2 });
    const C = { align: 'center' };

    page();
    // ---- letterhead (exactly where the Word file has it)
    ops.push({ t: 'img', k: 'logo', x: 80.2, y: 45.0, w: 139.2, h: 77.2 });
    ops.push({ t: 'img', k: 'title', x: 324.88, y: 80.44, w: 185.52, h: 31.08 });
    // the fixed letterhead words sit exactly where Word put each word
    const Wd = (words, y, o) => words.forEach(([w, x]) => T(w, x, y, o));
    Wd([['KUMARAGE', 72.024], ['PILI', 202.825], ['KADE', 251.643]], 151.82, { size: 20.04, bold: true, color: RED });
    Wd([['No:', 72.024], ['357/2,', 93.364], ['Peellawatta,', 134.290], ['Yatiyana,', 202.053], ['Minuwangoda.', 256.028]], 180.02, { size: 11.04 });
    Wd([['WP/GAM/MNWG/2025/00039', 72.024]], 192.98, { size: 11.04 });
    Wd([['075-5350030', 72.024], ['/', 148.221], ['0764493749.', 158.300]], 205.82, { size: 11.04 });
    ops.push({ t: 'rrect', x: 419.12, y: 147.68, w: 148.8, h: 45.36, r: 8.2, fill: NAVY });
    const noTxt = 'No:#' + pad(q.no);
    T(noTxt, 492.9, 173.9, { size: fit(noTxt, 20.04, false, 136), color: WHITE, align: 'center' });

    // ---- customer
    T('Date:', 357.67, 233.81, { bold: true });        V(dmy(q.date), 394.39, 233.81, 172);
    T('To:', 72.024, 263.81, { bold: true });          V(q.customer, 99.624, 263.81, 250);
    T('Prepared by:', 358.63, 263.81, { bold: true }); V(q.prepared_by, 440.47, 263.81, 126);
    V(q.phone, 98.904, 293.81, 250);
    T('Color:', 357.67, 293.81, { bold: true });       V(q.color, 398.95, 293.81, 168);

    // ---- table
    const items = (q.items || []).filter(it => String(it.d ?? '').trim() || num(it.q) !== null || num(it.p) !== null);
    const units = [...new Set(items.map(it => UNIT_EN[it.u] || 'ft'))];
    const oneUnit = units.length === 1 ? units[0] : units.length === 0 ? 'ft' : null;
    let top = 343.61;
    const header = () => {
      const b1 = top + 11.88, b2 = top + 27.86, b3 = top + 43.94;
      T('No.', 83.54, b1, C); T('DESCRIPTION', 220.15, b1, C);
      T('QTY', 364.45, b1, C); if (oneUnit) T(`(${oneUnit})`, 364.51, b2, C);
      T('UNIT', 423.12, b1, C); T('PRICE', 423.12, b2, C); T('(Rs.)', 423.07, b3, C);
      T('AMOUNT', 497.23, b1, C); T('(Rs.)', 497.23, b2, C);
      L(X[0], top, X[5], top); L(X[0], top + HEAD_H, X[5], top + HEAD_H);
    };
    const close = bottom => { for (const x of X) L(x, top, x, bottom); L(X[0], bottom, X[5], bottom); };
    header();
    let y = top + HEAD_H + FIRST, last = y - STEP, onPage = 0;
    items.forEach((it, i) => {
      const lines = wrap(it.d, 12, false, X[2] - 105.98 - 5).slice(0, 8);
      const h = (lines.length - 1) * STEP;
      const need = y + h + PAD_B + (i === items.length - 1 ? TOT_H : 0);
      if (need > LIMIT && onPage > 0){ close(last + PAD_B); page(); top = TOP2; header(); y = top + HEAD_H + FIRST; onPage = 0; }
      T(String(i + 1).padStart(2, '0') + '.', 83.54, y, C);
      lines.forEach((ln, k) => T(ln, 105.98, y + k * STEP));
      const qn = num(it.q), pn = num(it.p), an = amountOf(it);
      if (qn !== null){ const s = qtyStr(qn) + (oneUnit ? '' : ' ' + (UNIT_EN[it.u] || 'ft')); T(s, 364.51, y, { align: 'center', size: fit(s, 12, false, X[3] - X[2] - 4) }); }
      if (pn !== null){ const s = money(pn); T(s, 451.39, y, { align: 'right', size: fit(s, 12, false, 451.39 - X[3] - 2) }); }
      if (an !== null){ const s = money(an); T(s, 532.42, y, { align: 'right', size: fit(s, 12, false, 532.42 - X[4] - 2) }); }
      last = y + h; y = last + STEP; onPage++;
    });
    const bodyBottom = last + PAD_B; close(bodyBottom);
    const tb = bodyBottom + TOT_H;
    L(X[3], bodyBottom, X[3], tb); L(X[4], bodyBottom, X[4], tb); L(X[5], bodyBottom, X[5], tb); L(X[3], tb, X[5], tb);
    T('TOTAL', 423.0, bodyBottom + TOT_BASE, C);
    const tot = money(totalOf(items)); T(tot, 532.42, bodyBottom + TOT_BASE, { align: 'right', size: fit(tot, 12, false, 532.42 - X[4] - 2) });

    // ---- notes, thank you, owner
    const notes = (q.notes || []).map(s => String(s ?? '').trim()).filter(Boolean).map(n => wrap(n, 12, false, 540 - 108.02));
    const nLines = notes.reduce((a, l) => a + l.length, 0);
    const closeH = (notes.length ? NOTE_FIRST + (nLines - 1) * NOTE_STEP + 30.0 : 36) + 25.92 + 16.08 + 15.96 + 6;
    let base = tb + NOTE_FIRST;
    if (tb + closeH > H - 36){ page(); base = 90; }
    let ty;
    if (notes.length){
      notes.forEach(lines => {
        ops.push({ t: 'dot', x: 92.92, y: base - 3.38, r: 2.1 });
        lines.forEach(ln => { T(ln, 108.02, base); base += NOTE_STEP; });
      });
      ty = base - NOTE_STEP + 30.0;
    } else ty = base - NOTE_FIRST + 36;
    Wd([['Thank', 72.024], ['You.', 113.424]], ty);
    Wd([['The', 72.024], ['Owner.', 97.344]], ty + 25.92);
    Wd([['Mr.A.D.S.J.', 72.024], ['Kumara.', 144.264]], ty + 25.92 + 16.08);
    Wd([['KUMARAGE', 72.024], ['PILI', 148.104], ['KADE.', 174.840]], ty + 25.92 + 16.08 + 15.96);

    if (pages.length > 1) pages.forEach((p, i) => { ops = p; T(`No:#${pad(q.no)}  ·  Page ${i + 1} of ${pages.length}`, 306, 768, { size: 9, color: GREY, align: 'center' }); });
    return pages;
  }

  // ---------------------------------------------------------------- assets (fonts, logo, title)
  let A = null;
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function ready(){
    if (A) return A;
    const get = async u => { const r = await fetch(new URL(u, HERE)); if (!r.ok) throw new Error(u + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
    const [reg, bold, logo, title] = await Promise.all(['fonts/ADBonum-Regular.ttf', 'fonts/ADBonum-Bold.ttf', 'quote-logo.jpg', 'quote-title.png'].map(get));
    const reg64 = b64(reg), bold64 = b64(bold);
    const faces = [new FontFace('AD Bonum', reg.slice().buffer, { weight: '400' }), new FontFace('AD Bonum', bold.slice().buffer, { weight: '700' })];
    await Promise.all(faces.map(f => f.load())); faces.forEach(f => document.fonts.add(f));
    const img = async (b, type) => { const im = new Image(); im.src = URL.createObjectURL(new Blob([b], { type })); await im.decode(); return im; };
    A = { reg64, bold64,
      logo: { bytes: logo, fmt: 'JPEG', img: await img(logo, 'image/jpeg') },
      title: { bytes: title, fmt: 'PNG', img: await img(title, 'image/png') } };
    return A;
  }
  // Sinhala (or other) letters: make sure the fall-back font is loaded before measuring
  async function needFonts(q){
    const all = [q.customer, q.phone, q.prepared_by, q.color, ...(q.items || []).map(i => i.d), ...(q.notes || [])].join(' ');
    if (!LATIN.test(all)) await Promise.race([
      Promise.all([document.fonts.load('400 12px "Noto Serif Sinhala"', 'අආ'), document.fonts.load('700 12px "Noto Serif Sinhala"', 'අආ')]).catch(() => {}),
      new Promise(r => setTimeout(r, 4000))]);
  }

  // ---------------------------------------------------------------- canvas (preview, print pictures)
  function draw(ctx, ops, s){
    const a = A;
    ctx.save(); ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.lineCap = 'square'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    for (const o of ops){
      if (o.t === 'text'){ ctx.font = fontStr(o.size, o.bold); ctx.fillStyle = rgb(o.color); ctx.fillText(o.s, o.x, o.y); }
      else if (o.t === 'line'){ ctx.strokeStyle = '#000'; ctx.lineWidth = LW; ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); ctx.stroke(); }
      else if (o.t === 'dot'){ ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill(); }
      else if (o.t === 'rrect'){
        const { x, y, w, h, r } = o; ctx.fillStyle = rgb(o.fill); ctx.beginPath();
        ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath(); ctx.fill();
      }
      else if (o.t === 'img' && a?.[o.k]) ctx.drawImage(a[o.k].img, o.x, o.y, o.w, o.h);
    }
    ctx.restore();
  }
  // draw every page into canvases; returns the canvases
  async function preview(q, holder, cssW){
    await ready(); await needFonts(q);
    const pages = layout(q), dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.max(200, cssW || holder.clientWidth || 612);
    while (holder.children.length > pages.length) holder.lastChild.remove();
    pages.forEach((ops, i) => {
      let c = holder.children[i];
      if (!c){ c = document.createElement('canvas'); c.className = 'qpage'; holder.appendChild(c); }
      c.width = Math.round(w * dpr); c.height = Math.round(w * dpr * H / W);
      c.style.width = w + 'px'; c.style.height = (w * H / W) + 'px';
      draw(c.getContext('2d'), ops, c.width / W);
    });
    return pages.length;
  }
  // full-size pictures of the pages (for printing on phones)
  async function pictures(q, dpi = 300){
    await ready(); await needFonts(q);
    return layout(q).map(ops => { const c = document.createElement('canvas'); c.width = Math.round(W * dpi / 72); c.height = Math.round(H * dpi / 72);
      draw(c.getContext('2d'), ops, c.width / W); return c.toDataURL('image/png'); });
  }

  // ---------------------------------------------------------------- PDF
  function raster(o){                                   // text the PDF font can't show → sharp picture
    const k = 8, c = document.createElement('canvas'), x = c.getContext('2d');
    x.font = fontStr(o.size * k, o.bold); const m = x.measureText(o.s);
    const asc = Math.ceil(Math.max(m.actualBoundingBoxAscent || 0, o.size * k * 0.9)) + 2;
    const desc = Math.ceil(Math.max(m.actualBoundingBoxDescent || 0, o.size * k * 0.3)) + 2;
    const padL = Math.ceil(Math.max(0, m.actualBoundingBoxLeft || 0)) + 2;
    const wpx = Math.ceil(Math.max(m.width, m.actualBoundingBoxRight || 0)) + padL + 2;
    c.width = wpx; c.height = asc + desc;
    x.font = fontStr(o.size * k, o.bold); x.fillStyle = rgb(o.color); x.textBaseline = 'alphabetic'; x.fillText(o.s, padL, asc);
    return { url: c.toDataURL('image/png'), padL: padL / k, asc: asc / k, w: wpx / k, h: (asc + desc) / k };
  }
  async function pdf(q){
    const a = await ready(); await needFonts(q);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait', compress: true });
    doc.addFileToVFS('ADBonum-Regular.ttf', a.reg64); doc.addFont('ADBonum-Regular.ttf', 'ADBonum', 'normal');
    doc.addFileToVFS('ADBonum-Bold.ttf', a.bold64); doc.addFont('ADBonum-Bold.ttf', 'ADBonum', 'bold');
    doc.setProperties({ title: `Quotation No:#${pad(q.no)}${q.customer ? ' - ' + q.customer : ''}`, author: 'KUMARAGE PILI KADE', creator: 'A.D. Engineering', subject: 'Quotation' });
    doc.setLineCap('square'); doc.setLineWidth(LW); doc.setDrawColor(0, 0, 0);
    layout(q).forEach((ops, i) => {
      if (i) doc.addPage('letter', 'portrait');
      doc.setLineWidth(LW);
      for (const o of ops){
        if (o.t === 'text'){
          if (LATIN.test(o.s)){ doc.setFont('ADBonum', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size); doc.setTextColor(...o.color); doc.text(o.s, o.x, o.y, { baseline: 'alphabetic' }); }
          else { const r = raster(o); doc.addImage(r.url, 'PNG', o.x - r.padL, o.y - r.asc, r.w, r.h); }
        }
        else if (o.t === 'line') doc.line(o.x1, o.y1, o.x2, o.y2);
        else if (o.t === 'dot'){ doc.setFillColor(0, 0, 0); doc.circle(o.x, o.y, o.r, 'F'); }
        else if (o.t === 'rrect'){ doc.setFillColor(...o.fill); doc.roundedRect(o.x, o.y, o.w, o.h, o.r, o.r, 'F'); }
        else if (o.t === 'img') doc.addImage(a[o.k].bytes, a[o.k].fmt, o.x, o.y, o.w, o.h, o.k, 'FAST');
      }
    });
    return doc.output('blob');
  }

  const QDOC = window.QDOC = { ready, layout, preview, pictures, pdf, money, qtyStr, pad, dmy, num, amountOf, totalOf, round2 };
})();
