/* A.D. Engineering — Quotation maker (Main Admin → 📄 Quotation).
   Pick items from the price list → feet (per-foot items) or how many (per-piece items) → amounts and TOTAL are worked out
   → Save (gets the next number, continuing from 00533) → PDF exactly like the shop's own Word quotation → WhatsApp / print.
   Quotations are kept in the database table "quotations" (admins only). */
(() => {
  const CFG = window.AD_CONFIG || {};
  const D = window.QDOC;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const START_NO = 533;
  const DEFAULT_NOTES = ['0.47mm Korean Steel Sheet.', 'There is a 10 years warranty against corrosion of the sheet.', 'These Prices are valid for one week only.'];
  const K_DRAFT = 'ad-quote-draft', K_PREP = 'ad-quote-prep', K_MODE = 'ad-quote-mode';
  const UNIT_OF = { 'per ft': 'ft', 'each': 'Nos', 'per sq.ft': 'sq.ft', 'per meter': 'm', 'per sheet': 'Nos' };
  const UNIT_SI = { ft: 'අඩියට', Nos: 'එකට', 'sq.ft': 'වර්ග අඩියට', m: 'මීටරයට' };
  const Q_LABEL = { ft: 'අඩි කීයද? (ft)', Nos: 'කීයක් ද? (ගණන · Nos)', 'sq.ft': 'වර්ග අඩි කීයද? (sq.ft)', m: 'මීටර් කීයද? (m)' };
  const P_LABEL = { ft: 'අඩියක මිල (Rs.)', Nos: 'එකක මිල (Rs.)', 'sq.ft': 'වර්ග අඩියක මිල (Rs.)', m: 'මීටරයක මිල (Rs.)' };
  const U_OPTS = [['ft', 'අඩි'], ['Nos', 'ගණන'], ['sq.ft', 'ව.අඩි'], ['m', 'මීටර්']];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const { num, money, pad, dmy } = D;
  const nf = n => n === null || n === undefined ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ad-admin-auth' } });

  let Q = null, dirty = false, nextNo = START_NO, products = [], cats = [], saved = [], working = false, pending = null;
  let mode = localStorage.getItem(K_MODE) === 'sale' ? 'sale' : 'fix';
  const blank = () => ({ id: null, no: null, date: today(), customer: '', phone: '', prepared_by: localStorage.getItem(K_PREP) || 'Ms.Iresha',
    color: '', items: [], notes: DEFAULT_NOTES.slice() });

  // ------------------------------------------------------------------ messages
  let tT;
  function toast(msg, kind, ms){ const t = $('#toast'); t.textContent = msg; t.className = 'toast ' + (kind || ''); t.hidden = false;
    clearTimeout(tT); tT = setTimeout(() => t.hidden = true, ms || (kind === 'err' ? 6000 : 3000)); }
  const errText = e => {
    const m = String(e?.message || e || '');
    if (e?.code === '23505') return `No:#${pad(Q.no ?? nextNo)} දැනටමත් තියෙනවා — වෙන අංකයක් දාන්න`;
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Internet නැහැ වගේ — ආයෙ උත්සාහ කරන්න';
    if (/JWT|401|permission|PGRST301|row-level/i.test(m)) return 'Login එක ඉවර වෙලා — Main Admin එකෙන් ආයෙ login වෙන්න';
    return 'වැරැද්දක්: ' + m;
  };

  // ------------------------------------------------------------------ products → quotation names
  const priceOf = p => (Array.isArray(p.variants) && p.variants.length ? p.variants[0] : p);
  const salePrice = p => num(priceOf(p).price);
  const fixPrice = p => num(priceOf(p).fixing_price);
  const priceFor = (p, m) => m === 'sale' ? salePrice(p) : (fixPrice(p) ?? salePrice(p));
  const EN_MODEL = { 'pack-cn1': 'Concrete Nails 1"', 'pack-cn15': 'Concrete Nails 1½"', 'ceil-2x2': '2x2 Ceiling Tiles' };
  const SI = /[඀-෿]/;
  function enName(p){
    if (EN_MODEL[p.model]) return EN_MODEL[p.model];
    const parts = String(p.name || '').replace(/^\(පරණ\)\s*/, '').split(' · ');
    let base = parts.shift().trim();
    const extra = parts.map(s => s.trim().replace(/^මෝස්තර\s*(\d+)$/, 'Design $1').replace(/^උළු වහලය සඳහා$/, 'Tile Roof')).filter(s => s && !SI.test(s));
    const size = String(p.size || '').trim();
    if (size && !base.includes(size) && !SI.test(size)) base += ' ' + size;
    return extra.length ? `${base} (${extra.join(', ')})` : base;
  }

  // ------------------------------------------------------------------ the form
  const F = { no: '#f-no', date: '#f-date', customer: '#f-customer', phone: '#f-phone', prepared_by: '#f-prep', color: '#f-color' };
  function fill(){
    for (const [k, s] of Object.entries(F)) $(s).value = k === 'no' ? String(Q.no ?? nextNo) : (Q[k] ?? '');
    $$('#pm button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    renderLines(); renderNotes(); refresh();
  }
  for (const [k, s] of Object.entries(F)) $(s).addEventListener('input', e => {
    const v = e.target.value;
    if (k === 'no'){ const n = parseInt(v.replace(/\D/g, ''), 10); Q.no = Number.isFinite(n) && n > 0 ? n : null; }
    else Q[k] = v;
    changed();
  });
  $('#f-no').addEventListener('blur', () => { if (Q.no == null) $('#f-no').value = String(nextNo); });

  const hasContent = () => Q.items.length || Q.customer.trim() || Q.phone.trim();
  function changed(){ dirty = true; pending = null; saveDraft(); refresh(); }
  function saveDraft(){ try { localStorage.setItem(K_DRAFT, JSON.stringify({ Q, dirty })); } catch {} }
  function refresh(){
    $('#total').textContent = money(D.totalOf(Q.items));
    const st = $('#state');
    if (Q.id){ st.textContent = dirty ? `#${pad(Q.no)} · වෙනස් කළා — Save කරන්න` : `✓ #${pad(Q.no)} Saved`; st.className = 'state' + (dirty ? '' : ' saved'); }
    else { st.textContent = hasContent() ? 'අලුත් · තාම Save කරලා නැහැ' : 'අලුත් Quotation'; st.className = 'state'; }
    $('#copy').hidden = !Q.id;
    schedulePreview();
  }

  // ---- item lines
  const amountTxt = it => { const a = D.amountOf(it); return a === null ? '—' : money(a); };
  function renderLines(){
    const h = $('#lines');
    if (!Q.items.length){ h.innerHTML = '<div class="empty">තාම භාණ්ඩ නැහැ — <b>➕ භාණ්ඩයක් තෝරන්න</b> ඔබන්න</div>'; return; }
    h.innerHTML = Q.items.map((it, i) => `<div class="ln" data-i="${i}">
      <div class="ln-h"><span class="ln-no">${String(i + 1).padStart(2, '0')}.</span>
        <input class="ln-d" value="${esc(it.d)}" placeholder="Description (English)" aria-label="Description ${i + 1}">
        <span class="ln-x"><button type="button" data-a="up" aria-label="Move up"${i ? '' : ' disabled'}>▲</button><button type="button" data-a="down" aria-label="Move down"${i < Q.items.length - 1 ? '' : ' disabled'}>▼</button><button type="button" class="del" data-a="del" aria-label="Remove">✕</button></span></div>
      ${it.si ? `<div class="ln-si">${esc(it.si)}</div>` : ''}
      <div class="ln-g">
        <label>QTY<div class="qu"><input class="ln-q" inputmode="decimal" value="${esc(it.q ?? '')}" placeholder="0" aria-label="Quantity ${i + 1}"><select class="ln-u" aria-label="Unit ${i + 1}">${U_OPTS.map(([v, t]) => `<option value="${v}"${it.u === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div></label>
        <label>Unit price (Rs.)<input class="ln-p" inputmode="decimal" value="${esc(it.p ?? '')}" placeholder="0.00" aria-label="Unit price ${i + 1}"></label>
        <div class="ln-a"><span>Amount (Rs.)</span><b>${amountTxt(it)}</b></div>
      </div></div>`).join('');
  }
  $('#lines').addEventListener('input', e => {
    const ln = e.target.closest('.ln'); if (!ln) return; const it = Q.items[+ln.dataset.i];
    if (e.target.classList.contains('ln-d')) it.d = e.target.value;
    else if (e.target.classList.contains('ln-q')) it.q = e.target.value;
    else if (e.target.classList.contains('ln-p')){ it.p = e.target.value; it.k = null; }
    else return;
    ln.querySelector('.ln-a b').textContent = amountTxt(it);
    changed();
  });
  $('#lines').addEventListener('change', e => {
    if (!e.target.classList.contains('ln-u')) return;
    Q.items[+e.target.closest('.ln').dataset.i].u = e.target.value; changed();
  });
  $('#lines').addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const i = +b.closest('.ln').dataset.i, it = Q.items[i];
    if (b.dataset.a === 'del'){
      if ((String(it.d).trim() || num(it.q) !== null) && !confirm(`"${it.d || (i + 1) + ' වෙනි line එක'}" අයින් කරන්නද?`)) return;
      Q.items.splice(i, 1);
    } else {
      const j = b.dataset.a === 'up' ? i - 1 : i + 1; if (j < 0 || j >= Q.items.length) return;
      [Q.items[i], Q.items[j]] = [Q.items[j], Q.items[i]];
    }
    renderLines(); changed();
  });
  $('#pm').addEventListener('click', e => {
    const b = e.target.closest('button[data-m]'); if (!b || b.dataset.m === mode) return;
    mode = b.dataset.m; localStorage.setItem(K_MODE, mode);
    $$('#pm button').forEach(x => x.classList.toggle('on', x === b));
    let n = 0;
    for (const it of Q.items){ if (!it.pid || !it.k) continue; const p = products.find(x => x.id === it.pid); const v = p && priceFor(p, mode);
      if (v !== null && v !== undefined){ it.p = String(v); it.k = mode; n++; } }
    if (n){ renderLines(); changed(); }
    toast(mode === 'fix' ? '🔧 සවි කිරීම සමඟ මිල' + (n ? ` · line ${n}ක මිල මාරු කළා` : '') : '🛒 බඩු විතරක් මිල' + (n ? ` · line ${n}ක මිල මාරු කළා` : ''));
  });
  $('#add-custom').onclick = () => {
    Q.items.push({ d: '', q: '', u: 'ft', p: '', pid: null, si: '', k: null }); renderLines(); changed();
    const l = $('#lines').lastElementChild; l.scrollIntoView({ block: 'center', behavior: 'smooth' }); l.querySelector('.ln-d').focus();
  };

  // ---- notes
  function renderNotes(){
    $('#notes').innerHTML = Q.notes.map((n, i) => `<div class="note" data-i="${i}"><input value="${esc(n)}" aria-label="Note ${i + 1}"><button type="button" aria-label="Remove note">✕</button></div>`).join('')
      || '<div class="empty">Notes නැහැ</div>';
  }
  $('#notes').addEventListener('input', e => { const r = e.target.closest('.note'); if (r){ Q.notes[+r.dataset.i] = e.target.value; changed(); } });
  $('#notes').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; Q.notes.splice(+b.closest('.note').dataset.i, 1); renderNotes(); changed(); });
  $('#add-note').onclick = () => { Q.notes.push(''); renderNotes(); changed(); $('#notes').lastElementChild.querySelector('input').focus(); };
  $('#def-notes').onclick = () => { Q.notes = DEFAULT_NOTES.slice(); renderNotes(); changed(); };

  // ------------------------------------------------------------------ item picker
  let cur = null, qsMode = 'fix';
  function openPicker(){
    $('#picker').hidden = false; $('#pk-pick').hidden = false; $('#pk-qty').hidden = true; $('#pk-t').textContent = 'භාණ්ඩයක් තෝරන්න';
    $('#pk-s').value = ''; renderPicker(); setTimeout(() => $('#pk-s').focus(), 50);
  }
  const closePicker = () => { $('#picker').hidden = true; cur = null; };
  function renderPicker(){
    const s = $('#pk-s').value.trim().toLowerCase();
    const match = p => !s || [p.name, enName(p), p.size, p.model].join(' ').toLowerCase().includes(s);
    const groups = cats.map(c => [c.name, products.filter(p => p.category_id === c.id && match(p))]);
    const known = new Set(cats.map(c => c.id));
    groups.push(['වෙනත්', products.filter(p => !known.has(p.category_id) && match(p))]);
    const html = groups.filter(g => g[1].length).map(([name, list]) => `<div class="cat">${esc(name)}</div>` + list.map(p => {
      const u = UNIT_OF[p.unit] || 'Nos', f = fixPrice(p), sl = salePrice(p);
      const pr = f !== null || sl !== null ? `${f !== null ? '🔧 Rs.' + nf(f) : ''}${f !== null && sl !== null ? '<br>' : ''}${sl !== null ? '🛒 Rs.' + nf(sl) : ''}<br><small>${UNIT_SI[u]}</small>` : '<small>මිල දාන්න</small>';
      return `<button type="button" class="it" data-id="${esc(p.id)}"><span class="nm">${esc(p.name)}<small>${esc(enName(p))}</small></span><span class="pr">${pr}</span></button>`;
    }).join('')).join('');
    $('#pk-l').innerHTML = html || '<div class="empty">හම්බ වුණේ නැහැ — <b>✍ වෙනත් එකක්</b> භාවිතා කරන්න</div>';
  }
  $('#pk-s').addEventListener('input', renderPicker);
  $('#pk-l').addEventListener('click', e => {
    const b = e.target.closest('.it'); if (!b) return;
    cur = products.find(p => String(p.id) === b.dataset.id); if (!cur) return;
    qsMode = mode; const u = UNIT_OF[cur.unit] || 'Nos';
    $('#pk-pick').hidden = true; $('#pk-qty').hidden = false; $('#pk-t').textContent = 'කීයක් ද?';
    $('#qs-n').textContent = cur.name; $('#qs-si').textContent = [cur.size, UNIT_SI[u] && 'මිල ' + UNIT_SI[u]].filter(Boolean).join(' · ');
    $('#qs-u').value = u; $('#qs-d').value = enName(cur); $('#qs-q').value = ''; $('#qs-e').textContent = '';
    setQsMode(qsMode); setUnitLabels(); qsAmount();
    setTimeout(() => $('#qs-q').focus(), 50);
  });
  function setQsMode(m){
    qsMode = m; $$('#qs-pm button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    const v = priceFor(cur, m); $('#qs-p').value = v === null ? '' : String(v); qsAmount();
  }
  const setUnitLabels = () => { const u = $('#qs-u').value; $('#qs-ql').textContent = Q_LABEL[u]; $('#qs-pl').textContent = P_LABEL[u]; };
  const qsAmount = () => { const a = D.amountOf({ q: $('#qs-q').value, p: $('#qs-p').value }); $('#qs-a').textContent = '= Rs. ' + (a === null ? '0.00' : money(a)); };
  $('#qs-pm').addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) setQsMode(b.dataset.m); });
  $('#qs-u').addEventListener('change', setUnitLabels);
  $('#qs-q').addEventListener('input', qsAmount); $('#qs-p').addEventListener('input', qsAmount);
  $('#qs-q').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); addCur(); } });
  $('#qs-back').onclick = () => { $('#pk-pick').hidden = false; $('#pk-qty').hidden = true; $('#pk-t').textContent = 'භාණ්ඩයක් තෝරන්න'; cur = null; };
  $('#qs-add').onclick = () => addCur();
  function addCur(){
    if (!cur) return;
    const q = num($('#qs-q').value), p = num($('#qs-p').value), d = $('#qs-d').value.trim();
    if (q === null || q <= 0){ $('#qs-e').textContent = '⚠ ' + Q_LABEL[$('#qs-u').value] + ' — අංකයක් දාන්න'; $('#qs-q').focus(); return; }
    if (p === null || p < 0){ $('#qs-e').textContent = '⚠ මිල දාන්න (Rs.)'; $('#qs-p').focus(); return; }
    if (!d){ $('#qs-e').textContent = '⚠ Quotation එකේ නම දාන්න'; $('#qs-d').focus(); return; }
    const auto = priceFor(cur, qsMode);
    Q.items.push({ d, q: String(q), u: $('#qs-u').value, p: String(p), pid: cur.id, si: cur.name, k: auto !== null && p === auto ? qsMode : null });
    const name = d; closePicker(); renderLines(); changed();
    const l = $('#lines').lastElementChild; l?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast(`✓ ${name} එකතු කළා`, 'ok');
  }
  $('#add').onclick = openPicker;
  $('#pk-x').onclick = closePicker;
  $('#picker').addEventListener('click', e => { if (e.target.id === 'picker') closePicker(); });
  addEventListener('keydown', e => { if (e.key === 'Escape'){ if (!$('#picker').hidden) closePicker(); else if ($('#pv').classList.contains('open')) closePv(); } });

  // ------------------------------------------------------------------ preview (the PDF page itself)
  const docOf = (q = Q) => ({ no: q.no ?? nextNo, date: q.date || today(), customer: q.customer || '', phone: q.phone || '', prepared_by: q.prepared_by || '',
    color: q.color || '', items: (q.items || []).map(it => ({ d: String(it.d ?? ''), q: num(it.q), u: it.u || 'ft', p: num(it.p) })), notes: (q.notes || []).slice() });
  let pvT, pvBusy = false, pvAgain = false;
  const pvVisible = () => getComputedStyle($('#pv')).display !== 'none';
  function schedulePreview(){ clearTimeout(pvT); pvT = setTimeout(drawPreview, 220); }
  async function drawPreview(){
    if (!pvVisible() || !Q) return;
    if (pvBusy){ pvAgain = true; return; }
    pvBusy = true;
    try {
      const pv = $('#pv'), open = pv.classList.contains('open');
      const w = Math.min(860, (open ? innerWidth : pv.clientWidth) - (open ? 20 : 8));
      await D.preview(docOf(), $('#pages'), w);
    } catch (e) { console.error(e); }
    pvBusy = false; if (pvAgain){ pvAgain = false; drawPreview(); }
  }
  addEventListener('resize', schedulePreview);
  const closePv = () => { $('#pv').classList.remove('open'); document.body.style.overflow = ''; };
  $('#pv-open').onclick = () => { $('#pv').classList.add('open'); document.body.style.overflow = 'hidden'; drawPreview(); };
  $('#pv-close').onclick = closePv;

  // ------------------------------------------------------------------ save
  function problem(){
    if (!Q.customer.trim()) return ['To: (පාරිභෝගිකයාගේ නම) දාන්න', '#f-customer'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(Q.date || '')) return ['දිනය (Date) දාන්න', '#f-date'];
    if (!Q.items.length) return ['අඩුම තරමේ භාණ්ඩ එකක් දාන්න', '#add'];
    for (let i = 0; i < Q.items.length; i++){
      const it = Q.items[i], sel = c => `#lines .ln[data-i="${i}"] ${c}`, n = `${String(i + 1).padStart(2, '0')}. line එකේ`;
      if (!String(it.d ?? '').trim()) return [`${n} නම (Description) දාන්න`, sel('.ln-d')];
      const q = num(it.q); if (q === null || q <= 0) return [`${n} QTY (${it.u === 'ft' ? 'අඩි' : 'ගණන'}) දාන්න`, sel('.ln-q')];
      const p = num(it.p); if (p === null || p < 0) return [`${n} Unit price (මිල) දාන්න`, sel('.ln-p')];
    }
    return null;
  }
  const rowOf = no => {
    const items = Q.items.map(it => ({ d: String(it.d).trim(), q: num(it.q), u: it.u || 'ft', p: num(it.p), pid: it.pid || null, si: it.si || null, k: it.k || null }));
    return { no, qdate: Q.date, customer: Q.customer.trim(), phone: Q.phone.trim(), prepared_by: Q.prepared_by.trim(), color: Q.color.trim(),
      items, notes: Q.notes.map(s => String(s).trim()).filter(Boolean), total: D.totalOf(items) };
  };
  async function loadNext(){
    const { data, error } = await sb.from('quotations').select('no').order('no', { ascending: false }).limit(1);
    if (error) throw error;
    nextNo = Math.max(START_NO, (data?.[0]?.no || 0) + 1);
    if (Q && Q.no == null && !Q.id) $('#f-no').value = String(nextNo);
    return nextNo;
  }
  // 'ok' | 'invalid' | 'error'
  async function save(){
    const bad = problem();
    if (bad){ toast('⚠ ' + bad[0], 'err'); const el = $(bad[1]); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => el?.focus(), 250); return 'invalid'; }
    busy(true, '#save');
    try {
      let res;
      if (Q.id) res = await sb.from('quotations').update(rowOf(Q.no)).eq('id', Q.id).select().single();
      else {
        const auto = Q.no == null;
        let no = auto ? await loadNext() : Q.no;
        res = await sb.from('quotations').insert(rowOf(no)).select().single();
        if (res.error?.code === '23505' && auto){ no = await loadNext(); res = await sb.from('quotations').insert(rowOf(no)).select().single(); }
      }
      if (res.error) throw res.error;
      const r = res.data;
      Q.id = r.id; Q.no = r.no; dirty = false; saveDraft();
      try { localStorage.setItem(K_PREP, Q.prepared_by.trim()); } catch {}
      const k = saved.findIndex(x => x.id === r.id); if (k >= 0) saved[k] = r; else saved.unshift(r);
      saved.sort((a, b) => b.no - a.no); renderList();
      $('#f-no').value = String(Q.no); refresh();
      toast(`✓ Save කළා · No:#${pad(Q.no)}`, 'ok');
      loadNext().catch(() => {});
      return 'ok';
    } catch (e) { toast(errText(e), 'err'); return 'error'; }
    finally { busy(false); }
  }
  // before a PDF: save it first (so it has its number); offline → still allowed after asking
  async function readyForPdf(){
    if (Q.id && !dirty) return true;
    const r = await save();
    if (r === 'ok') return true;
    if (r === 'error') return confirm('Save කරන්න බැරි වුණා (internet?).\nSave නොකර PDF එක හදන්නද? (අංකය: #' + pad(Q.no ?? nextNo) + ')');
    return false;
  }
  function busy(on, which){
    working = on;
    for (const id of ['#save', '#share', '#dl', '#print']) $(id).disabled = on;
    if (on && which){ $(which).dataset.t = $(which).innerHTML; $(which).textContent = '⏳ …'; }
    if (!on) for (const id of ['#save', '#share', '#dl', '#print']) if ($(id).dataset.t){ $(id).innerHTML = $(id).dataset.t; delete $(id).dataset.t; }
  }

  // ------------------------------------------------------------------ PDF out: share / download / print
  const slug = s => String(s || '').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40);
  const fileName = d => `Quotation-${pad(d.no)}${slug(d.customer) ? '-' + slug(d.customer) : ''}.pdf`;
  function download(blob, name){
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function shareFile(file, d){
    try { await navigator.share({ files: [file], title: `Quotation No:#${pad(d.no)}` }); pending = null; return true; }
    catch (e){
      if (e.name === 'AbortError') return true;
      if (e.name === 'NotAllowedError'){ pending = file; $('#share').textContent = '📤 දැන් Share කරන්න'; toast('PDF එක හැදුවා — ආයෙ 📤 ඔබන්න', 'ok', 6000); return true; }
      return false;
    }
  }
  async function doShare(d, fromList){
    const blob = await D.pdf(d), name = fileName(d), file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })){
      if (await shareFile(file, d)) return;
    }
    download(blob, name);
    toast('⬇ PDF එක download වුණා — WhatsApp එකේ 📎 (Document) එකෙන් යවන්න', 'ok', 7000);
    if (fromList) return;
  }
  $('#save').onclick = () => { if (!working) save(); };
  $('#share').onclick = async () => {
    if (working) return;
    if (pending){ const f = pending; pending = null; $('#share').innerHTML = '📤 WhatsApp<span class="lg"> / Share</span>'; await shareFile(f, docOf()); return; }
    if (!await readyForPdf()) return;
    busy(true, '#share');
    try { await doShare(docOf()); } catch (e) { toast(errText(e), 'err'); } finally { busy(false); }
  };
  $('#dl').onclick = async () => {
    if (working || !await readyForPdf()) return;
    busy(true, '#dl');
    try { const d = docOf(); download(await D.pdf(d), fileName(d)); toast('⬇ PDF එක download වුණා', 'ok'); } catch (e) { toast(errText(e), 'err'); } finally { busy(false); }
  };
  function printFrame(){ const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0'; document.body.appendChild(f); setTimeout(() => f.remove(), 120000); return f; }
  async function doPrint(d){
    if (navigator.pdfViewerEnabled){
      const url = URL.createObjectURL(await D.pdf(d)), f = printFrame();
      f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { open(url, '_blank'); } }, 400);
      f.src = url;
    } else {
      const pics = await D.pictures(d, 200), f = printFrame();
      f.onload = () => setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); }, 300);
      f.srcdoc = `<!doctype html><html><head><title>${esc(fileName(d))}</title><style>@page{size:letter;margin:0}html,body{margin:0}img{width:8.5in;height:11in;display:block;break-after:page}</style></head><body>${pics.map(p => `<img src="${p}" alt="">`).join('')}</body></html>`;
    }
  }
  $('#print').onclick = async () => {
    if (working || !await readyForPdf()) return;
    busy(true, '#print');
    try { await doPrint(docOf()); } catch (e) { toast(errText(e), 'err'); } finally { busy(false); }
  };

  // ------------------------------------------------------------------ new / copy / open
  const fromRow = r => ({ id: r.id, no: r.no, date: r.qdate, customer: r.customer || '', phone: r.phone || '', prepared_by: r.prepared_by || '', color: r.color || '',
    items: (r.items || []).map(it => ({ d: it.d || '', q: it.q === null || it.q === undefined ? '' : String(it.q), u: it.u || 'ft', p: it.p === null || it.p === undefined ? '' : String(it.p), pid: it.pid || null, si: it.si || '', k: it.k || null })),
    notes: Array.isArray(r.notes) ? r.notes.slice() : [] });
  const okToLeave = () => !dirty || !hasContent() || confirm('Save නොකළ වෙනස්කම් නැති වෙනවා. ඉස්සරහට යන්නද?');
  function load(q, isDirty){ Q = q; dirty = !!isDirty; pending = null; $('#share').innerHTML = '📤 WhatsApp<span class="lg"> / Share</span>'; saveDraft(); fill(); view('form'); scrollTo(0, 0); }
  $('#new').onclick = () => { if (okToLeave()){ load(blank(), false); toast('➕ අලුත් Quotation'); } };
  $('#copy').onclick = () => { const c = { ...JSON.parse(JSON.stringify(Q)), id: null, no: null, date: today() }; load(c, true); toast('📋 Copy කළා — අලුත් අංකයකින් Save වෙයි'); };

  // ------------------------------------------------------------------ saved quotations list
  function view(v){
    $('#v-form').hidden = v !== 'form'; $('#v-list').hidden = v !== 'list'; $('#act').hidden = v !== 'form';
    $('#tab-form').classList.toggle('on', v === 'form'); $('#tab-list').classList.toggle('on', v === 'list');
    if (v === 'form') schedulePreview();
  }
  $('#tab-form').onclick = () => view('form');
  $('#tab-list').onclick = () => { view('list'); renderList(); loadList(); };
  async function loadList(){
    $('#list-msg').textContent = 'Loading…';
    const { data, error } = await sb.from('quotations').select('*').order('no', { ascending: false }).limit(2000);
    if (error){ $('#list-msg').textContent = errText(error); return; }
    saved = data || []; renderList();
  }
  function renderList(){
    $('#cnt').textContent = saved.length ? `(${saved.length})` : '';
    const s = $('#search').value.trim().toLowerCase(), digits = s.replace(/\D/g, '');
    const list = saved.filter(r => !s || (r.customer || '').toLowerCase().includes(s) || (digits && ((r.phone || '').replace(/\D/g, '').includes(digits) || pad(r.no).includes(digits))));
    $('#list-msg').textContent = saved.length ? (s ? `${list.length} ක් හම්බ වුණා` : `Quotations ${saved.length} යි`) : 'තාම Save කරපු quotations නැහැ';
    $('#qlist').innerHTML = list.map(r => `<div class="qi" data-id="${esc(r.id)}">
      <div class="qi-top"><span class="qi-no">#${pad(r.no)}</span><span class="qi-c">${esc(r.customer || '—')}</span><span class="qi-t">Rs. ${money(r.total)}</span></div>
      <div class="qi-m">${dmy(r.qdate)}${r.phone ? ' · ' + esc(r.phone) : ''} · භාණ්ඩ ${(r.items || []).length}${r.prepared_by ? ' · ' + esc(r.prepared_by) : ''}</div>
      <div class="qi-b"><button type="button" class="b navy" data-q="open">✏ Open</button><button type="button" class="b green" data-q="share">📤 Share</button><button type="button" class="b" data-q="dl">⬇ PDF</button><button type="button" class="b" data-q="copy">📋 Copy</button><button type="button" class="b red" data-q="del" aria-label="Delete">🗑</button></div></div>`).join('');
  }
  $('#search').addEventListener('input', renderList);
  $('#qlist').addEventListener('click', async e => {
    const b = e.target.closest('button[data-q]'); if (!b || working) return;
    const r = saved.find(x => x.id === b.closest('.qi').dataset.id); if (!r) return;
    const act = b.dataset.q, d = docOf(fromRow(r));
    if (act === 'open'){ if (okToLeave()) load(fromRow(r), false); return; }
    if (act === 'copy'){ if (okToLeave()){ load({ ...fromRow(r), id: null, no: null, date: today() }, true); toast('📋 Copy කළා — අලුත් අංකයකින් Save වෙයි'); } return; }
    if (act === 'del'){
      if (!confirm(`Quotation #${pad(r.no)} (${r.customer || ''}) මකන්නද? ආපහු ගන්න බැහැ.`)) return;
      const { error } = await sb.from('quotations').delete().eq('id', r.id);
      if (error){ toast(errText(error), 'err'); return; }
      saved = saved.filter(x => x.id !== r.id); renderList();
      if (Q.id === r.id){ Q.id = null; Q.no = null; dirty = true; saveDraft(); fill(); }
      toast(`🗑 #${pad(r.no)} මැකුවා`, 'ok'); loadNext().catch(() => {}); return;
    }
    working = true; const t = b.textContent; b.textContent = '⏳';
    try { if (act === 'share') await doShare(d, true); else { download(await D.pdf(d), fileName(d)); toast('⬇ PDF එක download වුණා', 'ok'); } }
    catch (err) { toast(errText(err), 'err'); }
    finally { working = false; b.textContent = t; }
  });

  // ------------------------------------------------------------------ start
  async function start(){
    const gate = msg => { $('#gate').innerHTML = msg; $('#gate').hidden = false; $('#app').hidden = true; };
    try {
      const { data } = await sb.auth.getSession();
      if (!data.session) return gate('🔒 Login වෙලා නැහැ.<br><br><a class="b navy" href="./" target="_top">Main Admin එකට login වෙන්න</a>');
      const { data: ok, error } = await sb.rpc('is_admin');
      if (error || !ok) return gate('🔒 මේ account එකට admin අවසර නැහැ · Not an admin');
    } catch (e) { return gate('Internet නැහැ වගේ — ආයෙ open කරන්න'); }
    $('#gate').hidden = true; $('#app').hidden = false;
    // last work (kept on this phone / computer even if the app was closed)
    try { const d = JSON.parse(localStorage.getItem(K_DRAFT) || 'null'); if (d?.Q && Array.isArray(d.Q.items)){ Q = { ...blank(), ...d.Q }; dirty = !!d.dirty; } } catch {}
    if (!Q) Q = blank();
    fill();
    const jobs = await Promise.allSettled([
      D.ready(),
      sb.from('products').select('id,name,unit,price,fixing_price,variants,size,model,category_id,sort,created_at').eq('in_stock', true)
        .order('sort', { ascending: true }).order('created_at', { ascending: false }).then(r => { if (r.error) throw r.error; products = r.data || []; }),
      sb.from('categories').select('id,name,sort').order('sort', { ascending: true }).order('id', { ascending: true }).then(r => { if (r.error) throw r.error; cats = r.data || []; }),
      loadNext(),
      loadList()
    ]);
    const bad = jobs.find(j => j.status === 'rejected');
    if (bad) toast(errText(bad.reason), 'err');
    refresh();
    window.AD_QUOTE = { get Q(){ return Q; }, get dirty(){ return dirty; }, get nextNo(){ return nextNo; }, docOf, ready: true };
  }
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT'){ $('#gate').innerHTML = '🔒 Logout වුණා. <a href="./" target="_top">Login</a>'; $('#gate').hidden = false; $('#app').hidden = true; } });
  start();
})();
