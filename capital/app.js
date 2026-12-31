/* نقشهٔ افزایش سرمایه — رابط کاربری */
{
  const C = window.CI, K = window.CALC, L = window.LOGIC, F = window.FX, LV = window.CILIVE;
  window.CI_VERSION = 'ci-v5';
  const $ = s => document.querySelector(s);
  const app = $('#app');
  const RBY = Object.fromEntries(C.R.map(r => [r.id, r]));
  const SELL = { cash: 1, debt: 1, prem: 1, waiver: 1, noncash: 1 };

  /* ---------- ابزار ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fa = (n, d = 0) => (Number.isFinite(n) ? n : 0).toLocaleString('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const pct = (x, d = 1) => fa(x * 100, d) + '٪';
  const rial = n => fa(n) + ' ریال';
  const bn = n => fa(n, 1);
  const signed = (n, d = 0) => (n > 0 ? '+' : n < 0 ? '−' : '') + fa(Math.abs(n), d);

  const ICONS = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    pick: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
    calc: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
    cmp: '<path d="M3 5h18M3 12h18M3 19h18M9 3v18"/>',
    steps: '<path d="M4 6h4v4H4zM10 14h4v4h-4zM16 6h4v4h-4zM8 8h8M12 10v4"/>',
    book: '<path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 20a4 4 0 0 1 0-8h10"/>',
    src: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4M10 12h6M10 16h6"/>',
    xl: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 12l6 6M15 12l-6 6"/>',
    fx: '<path d="M3 20h18"/><path d="M6 16l4-5 4 3 5-7"/><path d="M15 7h4v4"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    arrow: '<path d="M15 6l-6 6 6 6"/>'
  };
  const ico = (k, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICONS[k] || ''}</svg>`;

  const PAGES = [
    { h: 'home', n: 'خلاصه', i: 'home', tab: 1 },
    { h: 'routes', n: 'همهٔ روش‌ها', tn: 'روش‌ها', i: 'list', tab: 1 },
    { h: 'pick', n: 'کدام روش برای من؟', tn: 'انتخاب', i: 'pick', tab: 1 },
    { h: 'calc', n: 'ماشین‌حساب قیمت', tn: 'محاسبه', i: 'calc', tab: 1 },
    { h: 'effects', n: 'اثر بر WACC و سهامدار', i: 'fx' },
    { h: 'compare', n: 'مقایسهٔ روش‌ها', i: 'cmp' },
    { h: 'steps', n: 'گام‌به‌گام و مهلت‌ها', i: 'steps' },
    { h: 'gloss', n: 'واژه‌نامه', i: 'book' },
    { h: 'src', n: 'منابع و موارد تأییدنشده', i: 'src' }
  ];

  /* ---------- وضعیت ---------- */
  const DEF = { type: 'listed', ans: {}, c: { N: 100, P: 5000, r: 50, S: 1000, b: 0, n: 1000, M: 10, WS: 4500, avg: 5000, wE: 600, wD: 400, wRe: 40, wRd: 30, wt: 25, wA: 200, wC: 0, wRe2: 40, wRd2: 30 }, cmode: 'rights', bsr: 'cash', sell: true, q: '' };
  let S = JSON.parse(JSON.stringify(DEF));
  const save = () => { try { localStorage.setItem('ci-state', JSON.stringify(S)); } catch (e) { } };
  const load = d => {
    let st = d && Object.keys(d).length ? d : null;
    if (!st) { try { st = JSON.parse(localStorage.getItem('ci-state') || 'null'); } catch (e) { st = null; } }
    if (st) S = Object.assign(JSON.parse(JSON.stringify(DEF)), st, { c: Object.assign({}, DEF.c, st.c || {}) });
    if (!C.TYPES.some(t => t.id === S.type)) S.type = 'listed';
  };

  /* ---------- قاب ---------- */
  function frame(h) {
    const cur = h.startsWith('r-') ? 'routes' : (h === 'more' ? 'more' : h);
    $('#side').innerHTML = PAGES.map(p => `<a href="#${p.h}" ${cur === p.h ? 'aria-current="page"' : ''}>${ico(p.i)}<span>${p.n}</span></a>`).join('') +
      `<div class="sep"></div><small>به‌روزشده تا ${C.updated}. این راهنما آموزشی است و جای مشاورهٔ حقوقی و متن رسمی مقررات را نمی‌گیرد.</small>`;
    const tabs = PAGES.filter(p => p.tab);
    const moreOn = !tabs.some(p => p.h === cur);
    $('#tabs').innerHTML = tabs.map(p => `<a href="#${p.h}" ${cur === p.h ? 'aria-current="page"' : ''}>${ico(p.i)}<span>${p.tn || p.n}</span></a>`).join('') +
      `<a href="#more" ${moreOn ? 'aria-current="page"' : ''}>${ico('more')}<span>بیشتر</span></a>`;
    $('#types').innerHTML = C.TYPES.map(t => `<button type="button" data-type="${t.id}" aria-pressed="${S.type === t.id}" title="${esc(t.name + '؛ ' + t.hint)}">${esc(t.short)}</button>`).join('');
    $('#foot').innerHTML = `اختصارها: ${C.ABBR.map(a => `<b>${a[0]}</b> ${esc(a[1])}`).join(' · ')}`;
  }

  /* ---------- دادهٔ روز ---------- */
  const LIVE = { busy: false, res: null, q: '', tried: false, names: [] };
  const old = '<span class="unv">قدیمی</span>';
  function liveOut() {
    const r = LIVE.res;
    if (LIVE.busy) return '<p class="mut" style="margin:8px 0 0">در حال خواندن…</p>';
    if (!r) return '';
    if (r.error && !r.saved) return `<p style="margin:8px 0 0;color:var(--neg)">${esc(r.error)}</p>` + diagBox(r);
    const kv = (n, x, fmt) => x ? `<div class="kv"><span>${n}${x.old ? old : ''}</span><b>${fmt(x.v)}</b></div><p class="src" style="margin:0 0 6px">${esc(x.src)}</p>` : '';
    let h = '';
    if (r.price) {
      h += `<p style="margin:10px 0 4px"><b>${esc(r.sym)}</b> <span class="mut small">${esc(r.name || '')}</span></p>`;
      h += kv('قیمت پایانی', r.price, v => rial(v));
      h += kv('تعداد سهام', r.shares, v => fa(v) + ' سهم') ;
      h += r.avg ? kv('میانگین قیمت سه‌ماهه', r.avg, v => rial(Math.round(v))) : '<p class="src" style="margin:0 0 6px">میانگین سه‌ماهه فقط وقتی TSETMC مستقیم جواب بدهد خوانده می‌شود.</p>';
      if (r.price.old) h += '<p class="small" style="margin:4px 0">TSETMC مستقیم جواب نداد؛ این عددها از آخرین فایل منتشرشده است و ممکن است قیمت امروز نباشد.</p>';
      h += `<div class="chips" style="margin-top:8px"><button type="button" class="btn pri" data-live="use">استفاده در ماشین‌حساب</button></div>`;
      h += riskBox(r.risk, false);
    } else if (r.saved) {
      const v = r.saved;
      h += `<p class="small" style="margin:10px 0 4px">هیچ منبعی جواب نداد. آخرین دادهٔ ذخیره‌شده روی این دستگاه، خوانده‌شده در ${esc(v.at)}:</p>`;
      h += kv('قیمت پایانی', Object.assign({}, v.price, { old: true }), x => rial(x));
      h += kv('تعداد سهام', v.shares && Object.assign({}, v.shares, { old: true }), x => fa(x) + ' سهم');
      h += riskBox(v.risk, true);
    }
    const L = r.letters || (r.saved && r.saved.letters) || [];
    h += `<h4 style="margin:12px 0 4px">اطلاعیه‌های افزایش سرمایه در کدال</h4>` + (L.length
      ? `<ul class="letters">${L.map(x => `<li><span class="src">${esc(x.t)}</span> ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)} <span class="src">(${esc(x.src || '')})</span></li>`).join('')}</ul>`
      : '<p class="src" style="margin:0">در اطلاعیه‌هایی که خوانده شد، اطلاعیهٔ افزایش سرمایه‌ای نبود.</p>');
    return h + diagBox(r);
  }
  /* ریسک سهم در مهلت حق تقدم: فقط از فایل‌های منتشرشدهٔ آلتیس؛ هر عدد با تاریخ خودش. نبودن داده «صفر» نیست. */
  const ST_FA = { approved: 'تأییدشده در آزمون روبه‌جلوی آلتیس', trial: 'در حال آزمون', rejected: 'ردشده', none: 'بدون مدل' };
  function riskLev() {
    const c = S.c; if (!(c.r > 0)) return null;
    const o = K.rights({ N: c.N, P: c.P, r: c.r / 100, S: c.S, b: c.b / 100, n: c.n });
    const L = K.rightsLev(o.adj, c.S); return L ? { L, adj: o.adj, S: c.S } : null;
  }
  function riskBox(k, saved) {
    if (!k) return '';
    const o = x => (saved || (x && x.old)) ? old : '';
    const row = (n, x, v, src) => `<div class="kv"><span>${n}${o(x)}</span><b>${v}</b></div><p class="src" style="margin:0 0 6px">${src}</p>`;
    let h = `<h4 style="margin:12px 0 4px">ریسک سهم در مهلت حق تقدم</h4>
      <p class="small" style="margin:0 0 6px">مهلت استفاده از حق تقدم در شرکت‌های ثبت‌شده نزد سازمان ۳۰ روز است و فقط یک‌بار تا ۱۵ روز تمدید می‌شود (ق.ت.م. م۱۸)؛ یعنی حدود چهار هفتهٔ کاری، و با تمدید بیشتر. عددهای زیر هر کدام بازهٔ خودشان را دارند و پیش‌بینی قطعی یا توصیهٔ خرید و فروش نیستند.</p>`;
    if (k.atr) {
      const lv = riskLev();
      h += row('نوسان روزانهٔ معمول سهم', k.atr, pct(k.atr.v, 1),
        `میانگین دامنهٔ حرکت ۱۴ جلسهٔ اخیر به درصد قیمت پایانی، از فایل تحلیل آلتیس (دادهٔ TSETMC)، جلسهٔ ${esc(k.atr.jd)}. این عدد یک روز را نشان می‌دهد، نه کل مهلت.`);
      if (lv) h += row('نوسان روزانهٔ معمول حق تقدم، تقریبی', null, pct(k.atr.v * lv.L, 1),
        `نوسان سهم × اهرم حق تقدم (${fa(lv.L, 2)}). اهرم از قیمت تئوریک ${rial(Math.round(lv.adj))} و قیمت پذیره‌نویسی ${rial(lv.S)} همین ماشین‌حساب حساب شده؛ اگر آن عددها مال این نماد نیست، اول «استفاده در ماشین‌حساب» را بزنید و درصد افزایش و قیمت پذیره‌نویسی را وارد کنید.`);
    } else if (k.atrMiss) h += `<p class="src" style="margin:0 0 6px">نوسان روزانهٔ این نماد در فایل تحلیل آلتیس نیست.</p>`;
    if (k.dd) {
      h += row(`احتمال افت دست‌کم ${pct(k.dd.thr, 0)} در ۲۰ جلسهٔ آینده`, k.dd, pct(k.dd.p, 0),
        `یعنی قیمت در این ۲۰ جلسه، حتی برای مدتی کوتاه در طول یک جلسه، دست‌کم این‌قدر از قیمت پایانی ${esc(k.dd.jd)} پایین‌تر برود. ${k.dd.base != null ? 'نرخ پایه از سابقه: ' + pct(k.dd.base, 0) + '؛ اگر عدد بالا کمتر از نرخ پایه باشد، مدل ریسک افت این سهم را کمتر از معمول دیده است و اگر بیشتر باشد، بیشتر. ' : ''}۲۰ جلسه حدود چهار هفتهٔ کاری است و به مهلت ۳۰ روزه نزدیک است، ولی تمدید ۱۵ روزه را پوشش نمی‌دهد. مدل پیش‌بینی آلتیس؛ وضعیت این مدل: ${esc(ST_FA[k.dd.st] || k.dd.st || 'نامعلوم')}.`);
    } else if (k.ddMiss) h += `<p class="src" style="margin:0 0 6px">برای این نماد پیش‌بینی ۲۰ جلسه‌ای افت شدید در فایل آلتیس نیست.</p>`;
    if (k.sq) h += k.sq.in
      ? row(`احتمال صف فروش در ${fa(k.sq.h)} جلسهٔ آینده`, k.sq, pct(k.sq.prob, 0),
        `${k.sq.prob1 != null ? 'در جلسهٔ بعد: ' + pct(k.sq.prob1, 0) + '. ' : ''}فقط ${fa(k.sq.h)} جلسه را می‌سنجد، نه کل مهلت. در صف فروش ممکن است چند جلسه نتوانید سهم یا حق تقدم را بفروشید. فهرست هشدار آلتیس، دادهٔ تا ${esc(k.sq.jd)}.`)
      : `<p class="src" style="margin:0 0 6px">این نماد در فهرست هشدار صف فروش ${fa(k.sq.h)} جلسهٔ آیندهٔ آلتیس (دادهٔ تا ${esc(k.sq.jd)}) نیست${o(k.sq) ? ' ' + o(k.sq) : ''}. نبودن در فهرست به معنی احتمال صفر نیست و فقط ${fa(k.sq.h)} جلسه را می‌سنجد.</p>`;
    if (k.liq) h += row('میانگین ارزش معاملات روزانه، ۲۰ جلسه', k.liq, fa(k.liq.v / 1e9, 0) + ' میلیارد ریال',
      `از فایل قیمت آلتیس، جلسهٔ ${esc(k.liq.jd)}. هرچه کمتر باشد، فروش سهم در روز دلخواه سخت‌تر است.`);
    const bad = k.diag && [k.diag.fc, k.diag.ta].filter(x => /^ناموفق/.test(x || ''));
    if (bad && bad.length) h += `<p class="src" style="margin:0">${bad.length === 2 ? 'فایل‌های پیش‌بینی و نوسان' : /^ناموفق/.test(k.diag.fc || '') ? 'فایل پیش‌بینی' : 'فایل نوسان'} آلتیس خوانده نشد؛ عددهای آن اینجا نیامده است، نه اینکه صفر باشد.</p>`;
    return h;
  }
  const diagBox = r => `<div class="diag"><p class="src" style="margin:0">اگر داده نیامد، این خط را کپی کنید و بفرستید:</p><code id="ldiag">${esc(r.diagLine || '')}</code><button type="button" class="btn" data-live="copy">کپی نتیجهٔ آزمون</button></div>`;
  function liveCard() {
    const q = LIVE.q || (LV && LV.store.get().sym) || '';
    return `<div class="card live" id="live"><h3>دادهٔ روز یک نماد</h3>
      <p class="small mut" style="margin:0 0 8px">قیمت، تعداد سهام، میانگین سه‌ماهه و اطلاعیه‌های افزایش سرمایه را می‌خواند. اول از TSETMC مستقیم، که معمولاً فقط از اینترنت داخل ایران باز است؛ اگر نشد، از فایلی که آلتیس روی همین سایت منتشر می‌کند، با تاریخ همان فایل.</p>
      <div class="lrow"><input id="lsym" list="lsyms" type="search" placeholder="نماد، مثلاً فولاد" autocomplete="off" value="${esc(q)}" aria-label="نماد"><button type="button" class="btn" data-live="go">خواندن</button></div>
      <datalist id="lsyms">${LIVE.names.map(n => `<option value="${esc(n.s)}">${esc(n.n || '')}</option>`).join('')}</datalist>
      <div id="lout">${liveOut()}</div></div>`;
  }
  function liveDraw() { const o = $('#lout'); if (o) o.innerHTML = liveOut(); }
  function liveGo(sym) {
    if (!LV || !sym || LIVE.busy) return;
    LIVE.q = sym; LIVE.busy = true; LIVE.tried = true; liveDraw();
    LV.symbol(sym).then(r => { LIVE.res = r; }, () => { LIVE.res = { sym, error: 'خواندن داده ممکن نشد.', diag: {}, diagLine: '' }; })
      .finally(() => { LIVE.busy = false; liveDraw(); });
  }
  function liveNames() {
    if (!LV) return;
    LV.index().then(i => i.rows, () => LV.savedNames()).then(rows => {
      LIVE.names = rows; const d = $('#lsyms'); if (d) d.innerHTML = rows.map(n => `<option value="${esc(n.s)}">${esc(n.n || '')}</option>`).join('');
    });
  }
  function liveUse() {
    const r = LIVE.res; if (!r || !r.price) return;
    const c = S.c; c.P = r.price.v;
    if (r.shares) { c.N = Math.round(r.shares.v / 1e4) / 100; c.wE = Math.round(r.shares.v * r.price.v / 1e9); }
    if (r.avg) c.avg = Math.round(r.avg.v);
    commit(true);
  }

  /* ---------- خروجی اکسل ---------- */
  const xlBtn = (extra = '') => `<button type="button" class="btn xlb" data-xl="1" ${extra}>${ico('xl')}<span>خروجی اکسل</span></button>`;
  const xlNote = '<p class="src" style="margin:6px 0 0">فایل اکسل شامل مقایسهٔ روش‌ها، اثرها، جزئیات هر روش، مراحل نوع شرکت انتخاب‌شده، ماشین‌حساب با فرمول زنده و منابع است. روی آیفون، برگهٔ اشتراک‌گذاری باز می‌شود تا فایل را در Files ذخیره کنید یا بفرستید.</p>';

  /* ---------- اثرها ---------- */
  const dirTag = d => `<span class="dir d-${d}" title="${F.DIR[d].n}"><i aria-hidden="true">${F.DIR[d].s}</i>${F.DIR[d].n}</span>`;
  function fxCard(r) {
    const e = F.BY[r.id]; if (!e) return '';
    return `<div class="card fx"><h3>اثر بر WACC، سود هر سهم و مالکیت</h3>
      <dl class="fxl">${F.DIMS.map(m => `<div><dt>${m.n}${dirTag(e[m.k].d)}</dt><dd>${esc(e[m.k].t)}</dd></div>`).join('')}</dl>
      ${e.more.length ? `<h4>اثرهای دیگر</h4><ul>${e.more.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <p class="src" style="margin:6px 0 0">WACC چیست؟ <a href="#effects">توضیح ساده با مثال</a>. این اثرها استدلال مالی است و برای هر شرکت باید با اعداد خودش سنجیده شود.</p></div>`;
  }

  /* ---------- اجزای مشترک ---------- */
  const typeName = () => C.TYPES.find(t => t.id === S.type).name;
  const avail = r => r.types.includes(S.type);

  function bsWidget(rid, compact) {
    const r = RBY[rid];
    const base = C.BS.base, after = K.bs(base, r.bs || {});
    const max = Math.max(...C.BS.rows.map(x => Math.max(base[x.k], after[x.k]))) || 1;
    const sh0 = base.cap, sh1 = rid === 'par' ? base.cap : after.cap; // میلیون سهم (هر میلیارد ریال = یک میلیون سهم اسمی)
    const cashIn = after.cash - base.cash;
    const eq0 = ['cap', 'legal', 'res', 'prem', 'rev', 're'].reduce((s, k) => s + base[k], 0);
    const eq1 = ['cap', 'legal', 'res', 'prem', 'rev', 're'].reduce((s, k) => s + after[k], 0);
    let grp = '';
    const rows = C.BS.rows.map(x => {
      const g = x.side === 'a' ? 'دارایی‌ها' : x.side === 'l' ? 'بدهی‌ها' : 'حقوق مالکانه';
      const head = g !== grp ? `<div class="bsgrp">${g}</div>` : ''; grp = g;
      const dv = after[x.k] - base[x.k];
      return head + `<div class="bsr ${x.side}"><span>${x.n}</span><div class="bar"><i class="b0" style="width:${base[x.k] / max * 100}%"></i><i class="b1" style="width:${after[x.k] / max * 100}%"></i></div><span class="v num">${bn(after[x.k])}${dv ? `<span class="d ${dv > 0 ? 'up' : 'dn'}">${signed(dv)}</span>` : ''}</span></div>`;
    }).join('');
    return `<div class="bsw" id="bsw">
      <div class="head"><h3>ترازنامهٔ نمونه، قبل و بعد</h3><span class="small mut">ارقام به میلیارد ریال</span></div>
      ${compact ? '' : `<div class="chips" role="group" aria-label="انتخاب روش">${C.R.filter(x => x.bs).map(x => `<button type="button" class="chip" data-bs="${x.id}" aria-pressed="${x.id === rid}">${esc(x.name)}</button>`).join('')}</div>`}
      <div class="kpis">
        <div class="kpi"><span>تعداد سهام (میلیون)</span><b>${fa(sh0)} ← ${fa(sh1)}</b></div>
        <div class="kpi"><span>پول نقد تازه</span><b>${cashIn ? signed(cashIn) : '۰'}</b></div>
        <div class="kpi"><span>حقوق مالکانه</span><b>${fa(eq0)} ← ${fa(eq1)}</b></div>
      </div>
      <div class="bsrows">${rows}</div>
      <p class="small mut" style="margin:0">نوار کم‌رنگ: پیش از افزایش سرمایه. نوار پررنگ و عدد: پس از آن. شرکت نمونه ۱۰۰ میلیون سهم ۱٬۰۰۰ ریالی دارد.${compact ? '' : ` <a href="#r-${rid}">جزئیات ${esc(r.name)}</a>`}</p>
    </div>`;
  }

  function routeCard(r) {
    const off = !avail(r);
    return `<a class="card rc f-${r.fam} ${off ? 'off' : ''}" href="#r-${r.id}">
      <div class="row"><h3 style="margin:0">${esc(r.name)}</h3><span class="tag f-${r.fam}">${C.FAM[r.fam].s}</span></div>
      <p>${esc(r.one)}</p>
      <div class="meta"><span>پول تازه: ${esc(r.newCash.split('؛')[0])}</span><span>حق تقدم: ${esc(r.rights.split('؛')[0])}</span>${off ? '<span>برای این نوع شرکت نیست</span>' : ''}</div>
    </a>`;
  }

  /* ---------- صفحه‌ها ---------- */
  function home() {
    const fams = ['new', 'conv', 'int'].map(f => `<div class="fam f-${f}"><div><b>${C.FAM[f].n}</b><span class="small mut">${C.FAM[f].d} ${C.R.filter(r => r.fam === f).map(r => esc(r.name)).join('، ')}.</span></div></div>`).join('');
    return `<section class="hero">
      <div class="intro">
        <h1>افزایش سرمایه یعنی بزرگ کردن سرمایهٔ ثبت‌شدهٔ شرکت</h1>
        <p class="lead">سرمایهٔ جدید از سه جا می‌آید. همهٔ روش‌های قانونی در یکی از این سه دسته جا می‌گیرند؛ با انتخاب هر روش، اثرش را روی ترازنامه ببینید.</p>
        <div class="fams">${fams}</div>
        <div class="chips" style="margin-top:6px"><a class="btn pri" href="#pick">${ico('pick')} کدام روش برای شرکت من؟</a><a class="btn" href="#calc">${ico('calc')} اثر بر قیمت سهم</a><a class="btn" href="#effects">${ico('fx')} اثر بر WACC</a></div>
      </div>
      ${bsWidget(S.bsr)}
    </section>
    <section class="sec"><h2>چهار قاعده که در همهٔ روش‌ها برقرار است</h2>
      <div class="grid g4">${C.RULES.map(x => `<div class="card rule"><h3>${esc(x.t)}</h3><p>${esc(x.d)}</p><div class="src" style="margin-top:6px">${esc(x.s)}</div></div>`).join('')}</div>
    </section>
    <section class="sec"><h2>همهٔ روش‌ها برای «${esc(typeName())}»</h2>
      <p class="mut">نوع شرکت را از بالای صفحه عوض کنید؛ روش‌ها، مهلت‌ها و مراحل بر همان اساس نشان داده می‌شود.</p>
      <div class="grid g3">${C.R.map(routeCard).join('')}</div>
    </section>`;
  }

  function routes() {
    return `<h1>همهٔ روش‌های افزایش سرمایه</h1>
      <p class="lead">${fa(C.R.length)} روش و سازوکار، در چهار دسته. روش‌هایی که برای «${esc(typeName())}» قابل استفاده نیست، کم‌رنگ است.</p>
      ${['new', 'conv', 'int', 'mech'].map(f => `<section class="sec"><h2><span class="tag f-${f}">${C.FAM[f].n}</span></h2><p class="mut">${C.FAM[f].d}</p>
      <div class="grid g3">${C.R.filter(r => r.fam === f).map(routeCard).join('')}</div></section>`).join('')}`;
  }

  function exampleHTML(r) {
    const e = r.ex; if (!e) return '';
    const c = { N: 100, P: 5000, n: 1000 };
    let rows = '';
    if (e.kind === 'rights') {
      const o = K.rights(Object.assign({}, c, e));
      rows += `<tr><td>قیمت هر سهم پیش از افزایش</td><td>${rial(c.P)}</td></tr>
        <tr><td>قیمت تئوریک پس از افزایش</td><td>${rial(o.adj)}</td></tr>`;
      if (e.r > 0) rows += `<tr><td>ارزش نظری هر حق تقدم</td><td>${rial(o.rv)}</td></tr>
        <tr class="h"><td colspan="2">اگر حق تقدم را استفاده کنید</td></tr>
        <tr><td>سهام شما پس از افزایش</td><td>${fa(o.inShares)} سهم</td></tr>
        <tr><td>پولی که می‌پردازید</td><td>${rial(o.pay)}</td></tr>
        <tr><td>ارزش کل سهام شما</td><td>${rial(o.inValue)}</td></tr>
        <tr><td>درصد مالکیت شما</td><td>بدون تغییر</td></tr>
        <tr class="h"><td colspan="2">اگر حق تقدم را بفروشید</td></tr>
        <tr><td>سهام شما</td><td>${fa(o.outShares)} سهم</td></tr>
        <tr><td>پول فروش حق تقدم</td><td>${rial(o.sold)}</td></tr>
        <tr><td>ارزش سهام به‌علاوهٔ پول فروش</td><td>${rial(o.outValue)}</td></tr>
        <tr><td>تغییر درصد مالکیت</td><td>${signed((o.ownOut / o.own0 - 1) * 100, 1)}٪</td></tr>`;
      else rows += `<tr><td>سهام شما پس از افزایش</td><td>${fa(o.inShares)} سهم</td></tr>
        <tr><td>ارزش سهام شما قبل و بعد</td><td>${rial(o.before)} ← ${rial(o.inValue)}</td></tr>
        <tr><td>درصد مالکیت شما</td><td>بدون تغییر</td></tr>`;
      if (e.cap) rows += `<tr class="h"><td colspan="2">سقف شرکت‌های ثبت‌شده (د.ت.ا.)</td></tr>
        <tr><td>با میانگین قیمت سه‌ماههٔ ${rial(c.P)}، افزایش از این محل باید کمتر از</td><td>${pct(K.revalCap(c.P), 0)}</td></tr>`;
    } else if (e.kind === 'waiver') {
      const o = K.waiver(Object.assign({}, c, e));
      rows += `<tr><td>قیمت هر سهم پیش از افزایش</td><td>${rial(c.P)}</td></tr>
        <tr><td>قیمت تئوریک پس از افزایش</td><td>${rial(o.adj)}</td></tr>
        <tr><td>پول جذب‌شده</td><td>${fa(o.raise / 1e9)} میلیارد ریال</td></tr>
        <tr><td>ارزش سهام شما قبل و بعد</td><td>${rial(o.before)} ← ${rial(o.after)}</td></tr>
        <tr><td>تغییر درصد مالکیت شما</td><td>${signed(-o.ownDrop * 100, 1)}٪</td></tr>`;
    } else if (e.kind === 'conv') {
      const o = K.conv(Object.assign({}, c, e));
      rows += `<tr><td>تعداد کل سهام</td><td>${fa(c.N)} ← ${fa(c.N + e.M)} میلیون</td></tr>
        <tr><td>سهام شما</td><td>${fa(c.n)} سهم (بدون تغییر)</td></tr>
        <tr><td>تغییر درصد مالکیت شما</td><td>${signed(-o.ownDrop * 100, 1)}٪</td></tr>`;
    } else if (e.kind === 'par') {
      const o = K.par(Object.assign({}, c, e));
      rows += `<tr><td>ارزش اسمی هر سهم</td><td>${rial(K.NOM)} ← ${rial(o.nom)}</td></tr>
        <tr><td>پرداخت شما</td><td>${rial(o.pay)}</td></tr>
        <tr><td>پول جذب‌شده</td><td>${fa(o.raise / 1e9)} میلیارد ریال</td></tr>
        <tr><td>درصد مالکیت</td><td>بدون تغییر</td></tr>`;
    }
    return `<div class="card ex"><h3>مثال عددی</h3><p class="small mut">${esc(e.text)}</p><table>${rows}</table>
      <p class="src" style="margin-top:8px">محاسبهٔ ریاضی ساده با فرض اینکه ارزش شرکت فقط به اندازهٔ پول وارده تغییر کند؛ قیمت واقعی در بازار تعیین می‌شود.</p></div>`;
  }

  function routeStepsHTML(r) {
    const all = C.STEPS[S.type];
    const sell = !!SELL[r.id];
    const list = all.filter(s => sell || !s.sell);
    let note = sell ? 'همهٔ گام‌ها، از جمله حق تقدم و پذیره‌نویسی.' : 'گام‌های حق تقدم و پذیره‌نویسی حذف می‌شود؛ سهام جدید مستقیماً به سهامداران تعلق می‌گیرد.';
    if (r.id === 'bond') note = 'افزایش سرمایه در پایان مهلت تبدیل، توسط هیئت‌مدیره و بر پایهٔ مصوبهٔ قبلی مجمع انجام می‌شود (ق.ت. م۷۰). گام‌های عمومی زیر برای مصوبهٔ اولیه است.';
    if (r.id === 'deleg') note = 'پس از تصویب مجمع، هیئت‌مدیره در هر نوبت گام‌های محل انتخاب‌شده را اجرا می‌کند.';
    return `<div class="card"><h3>مراحل برای «${esc(typeName())}»</h3><p class="small mut">${note}</p>
      <ol class="steps">${list.map(s => `<li><b>${esc(s.t)}</b>${s.unv ? '<span class="unv">تأییدنشده</span>' : ''}<div class="w">${esc(s.when)}</div><div class="small mut">${esc(s.d)}</div><div class="src">${esc(s.src)}</div></li>`).join('')}</ol>
      <a class="btn" href="#steps" style="margin-top:10px">${ico('steps')} گام‌شمار کامل</a></div>`;
  }

  function routePage(id) {
    const r = RBY[id]; if (!r) return notFound();
    const i = C.R.indexOf(r), prev = C.R[i - 1], next = C.R[i + 1];
    const tag = t => t.replace(/\(([^)]*(?:ق\.ت|ق\.ح|آ\.ت|د\.ت|د\.م)[^)]*)\)/g, '<span class="src">($1)</span>');
    const li = a => a.map(x => `<li>${tag(esc(x))}</li>`).join('');
    return `<article class="f-${r.fam}">
      <a href="#routes" class="small" style="text-decoration:none">${ico('arrow', 'style="width:16px;height:16px;vertical-align:-3px;transform:scaleX(-1)"')} همهٔ روش‌ها</a>
      <header class="rhead" style="margin-top:8px">
        <div><span class="tag f-${r.fam}">${C.FAM[r.fam].n}</span>${avail(r) ? '' : ' <span class="unv">برای «' + esc(typeName()) + '» قابل استفاده نیست</span>'}</div>
        <h1>${esc(r.name)}</h1>
        <div class="mut">${esc(r.alt)}</div>
        <p class="one" style="margin:0">${esc(r.one)}</p>
        <div class="facts">
          <div class="fact"><span>پول نقد تازه</span><b>${esc(r.newCash)}</b></div>
          <div class="fact"><span>حق تقدم</span><b>${esc(r.rights)}</b></div>
          <div class="fact"><span>اثر بر درصد مالکیت</span><b>${esc(r.dil)}</b></div>
          <div class="fact"><span>کاربرد اصلی</span><b>${esc(r.goal)}</b></div>
        </div>
      </header>
      <div class="cols">
        <div>
          <div class="card"><h3>چه وقت استفاده می‌شود؟</h3><ul>${li(r.when)}</ul></div>
          <div class="card"><h3>چه کسی تصمیم می‌گیرد؟</h3><p style="margin:0">${tag(esc(r.who))}</p></div>
          <div class="card"><h3>شرایط و محدودیت‌ها</h3><ul>${li(r.cond)}</ul></div>
          ${routeStepsHTML(r)}
          <div class="card"><h3>مدارک اصلی</h3><ul>${li(r.docs)}</ul></div>
        </div>
        <div>
          <div class="card"><h3>اثر بر سهامدار و قیمت سهم</h3><p style="margin:0">${esc(r.eff)}</p></div>
          ${fxCard(r)}
          ${exampleHTML(r)}
          ${r.bs ? bsWidget(r.id, true) : ''}
          ${r.tax.length ? `<div class="card"><h3>نکات مالیاتی</h3><ul>${li(r.tax)}</ul></div>` : ''}
          <div class="card"><h3>اشتباهات رایج</h3><ul>${li(r.mist)}</ul></div>
          <div class="card"><h3>مستند قانونی</h3><ul class="src">${r.src.map(s => `<li>${esc(s)}</li>`).join('')}</ul><p class="src" style="margin:6px 0 0">معنی اختصارها در <a href="#src">منابع</a>.</p></div>
        </div>
      </div>
      <nav class="pn">${prev ? `<a class="btn" href="#r-${prev.id}">→ ${esc(prev.name)}</a>` : '<span></span>'}${next ? `<a class="btn" href="#r-${next.id}">${esc(next.name)} ←</a>` : ''}</nav>
    </article>`;
  }

  function effects() {
    const x = F.EX, b = K.wacc(x.E, x.D, x.Re, x.Rd, x.t), a1 = K.wacc(x.E + x.add, x.D, x.Re, x.Rd, x.t), a2 = K.wacc(x.E + x.add, x.D, x.Re2, x.Rd, x.t);
    const p1 = v => pct(v, 1), st = F.STUDY;
    return `<h1>اثر افزایش سرمایه بر WACC و سهامدار</h1>
      <p class="lead">هر روش افزایش سرمایه روی پول شرکت، ریسک، هزینهٔ سرمایه، سود هر سهم و مالکیت شما اثر متفاوتی دارد. اول WACC را ساده توضیح می‌دهیم، بعد اثر هر روش را کنار هم می‌گذاریم.</p>
      <div class="chips">${xlBtn()}</div>

      <section class="sec"><h2>WACC به زبان خیلی ساده</h2>
      <div class="grid g2">
        <div class="card"><h3>شرکت با دو نوع پول کار می‌کند</h3><ul>
          <li><b>پول سهامداران</b> (حقوق مالکانه): سهامدار انتظار بازده دارد. چون ریسکش بیشتر است، معمولاً بازده بیشتری از بانک می‌خواهد. این بازدهِ مورد انتظار، «هزینهٔ حقوق مالکانه» است.</li>
          <li><b>پول قرض</b> (بدهی): سود و کارمزدی که به بانک یا طلبکار داده می‌شود، «هزینهٔ بدهی» است.</li>
          <li><b>صرفهٔ مالیاتی:</b> سود و کارمزد تسهیلات بانکی جزو هزینه‌های قابل قبول مالیاتی است <span class="src">(ق.م.م. م۱۴۸ بند ۱۸)</span>؛ پس مالیات کمتری پرداخت می‌شود و هزینهٔ واقعی وام از نرخ آن کمتر است.</li>
        </ul></div>
        <div class="card"><h3>WACC یعنی میانگین هزینهٔ این دو پول</h3>
          <p>هر هزینه به اندازهٔ سهمش در کل پول شرکت وزن می‌گیرد. به همین دلیل اسمش «میانگین موزون هزینهٔ سرمایه» است.</p>
          <p class="formula">WACC = (سهم پول سهامداران × هزینهٔ آن) + (سهم بدهی × هزینهٔ بدهی × (۱ − نرخ مالیات))</p>
          <p style="margin:0"><b>چرا مهم است؟</b> WACC کمترین بازدهی است که هر طرح شرکت باید بدهد تا ارزش بسازد. طرحی که کمتر از WACC بازده بدهد، ارزش سهامداران را کم می‌کند.</p></div>
      </div>
      <div class="card"><h3>یک مثال ساده</h3>
        <p class="small mut">همهٔ عددها فرض است. نرخ مالیات هر شرکت را از قانون و وضعیت همان شرکت بگیرید. سهم‌ها باید با ارزش بازار حساب شوند، نه ارقام دفتری.</p>
        <div class="kvs">
          <div class="kv"><span>ارزش بازار سهام</span><b>${fa(x.E)} میلیارد ریال</b></div>
          <div class="kv"><span>بدهی بهره‌دار</span><b>${fa(x.D)} میلیارد ریال</b></div>
          <div class="kv"><span>هزینهٔ حقوق مالکانه / هزینهٔ بدهی / نرخ مالیات</span><b>${p1(x.Re)} / ${p1(x.Rd)} / ${p1(x.t)}</b></div>
          <div class="kv"><span>WACC فعلی</span><b>${fa(b.we, 1)} × ${p1(x.Re)} + ${fa(b.wd, 1)} × ${p1(x.Rd)} × ${fa(1 - x.t, 2)} = ${p1(b.w)}</b></div>
        </div>
        <p style="margin:12px 0 6px">حالا شرکت ${fa(x.add)} میلیارد ریال پول تازه از سهامداران می‌گیرد:</p>
        <ul>
          <li>اگر سهامداران همان ${p1(x.Re)} بازده بخواهند، WACC به <b>${p1(a1.w)}</b> می‌رسد؛ یعنی <b>بیشتر</b> می‌شود، چون سهم پولِ گران‌تر بیشتر شده است.</li>
          <li>اگر چون ریسک کمتر شده، به ${p1(x.Re2)} راضی شوند، WACC به <b>${p1(a2.w)}</b> می‌رسد؛ یعنی <b>کمتر</b> می‌شود.</li>
        </ul>
        <p style="margin:0"><b>نتیجه:</b> افزایش سرمایه به‌خودی‌خود WACC را پایین نمی‌آورد. اثرش بستگی دارد به اینکه ریسک چقدر کم شود. با <a href="#calc" data-go-cmode="wacc">ماشین‌حساب WACC</a> عددهای شرکت خودتان را امتحان کنید.</p>
      </div>
      <div class="card"><h3>قاعدهٔ اصلی</h3><ul>
        <li><b>جابه‌جایی دفتری ارزش نمی‌سازد.</b> سهام جایزه از سود انباشته، اندوخته‌ها، اندوختهٔ صرف سهام و تجدید ارزیابی فقط برچسب حساب‌ها را عوض می‌کند؛ WACC و ارزش شرکت همان است.</li>
        <li><b>پول تازه وقتی ارزش می‌سازد که درست خرج شود.</b> اگر بازده طرح از WACC بیشتر باشد، ارزش ساخته می‌شود؛ اگر کمتر باشد، از بین می‌رود.</li>
        <li><b>تبدیل بدهی پول نمی‌آورد، ولی ریسک را کم می‌کند.</b> فشار بازپرداخت برداشته می‌شود و سهم بدهی کم می‌شود.</li>
      </ul></div></section>

      <section class="sec"><h2>اثر روش‌ها کنار هم</h2>
      <p class="mut">رنگ‌ها خوب یا بد بودن را نشان نمی‌دهند؛ فقط جهت تغییر را نشان می‌دهند. مثلاً کمتر شدن ریسک خوب است، ولی کمتر شدن سود هر سهم در سهام جایزه به ضرر شما نیست. برای توضیح هر خانه، روی نام روش بزنید.</p>
      <div class="scroll"><table class="cmp stack fxt"><thead><tr><th>روش</th>${F.DIMS.map(m => `<th>${m.n}</th>`).join('')}</tr></thead><tbody>
      ${C.R.map(r => `<tr><td><a href="#r-${r.id}">${esc(r.name)}</a></td>${F.DIMS.map(m => `<td>${dirTag(F.BY[r.id][m.k].d)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></section>

      <section class="sec"><h2>واکنش بازار، رقیق شدن مالکیت و پیام به بازار</h2>
      <div class="grid g2">
        <div class="card"><h3>واکنش بازار در گذشته</h3>
          <p><b>بازده غیرعادی</b> یعنی بخشی از بازده سهم که با حرکت کل بازار توضیح داده نمی‌شود؛ معیاری برای اینکه سرمایه‌گذاران به یک خبر چطور واکنش نشان داده‌اند.</p>
          <p>یک پژوهش در ${esc(st.j)} روی ${esc(st.sample)}، بازده را در بازهٔ ${esc(st.window)} سنجیده است. نتیجه: ${esc(st.find)}</p>
          <p class="small mut">این نتیجهٔ گذشته است و پیش‌بینی آینده نیست. ${esc(st.gap)}</p>
          <p class="src" style="margin:0"><a href="${esc(st.u)}" target="_blank" rel="noopener">${esc(st.t)}</a></p></div>
        <div class="card"><h3>چرا تجدید ارزیابی ممکن است به چشم بازار خوب بیاید؟</h3>
          <p>پولی وارد شرکت نمی‌شود. پس واکنش مثبت از اطلاعات و انتظارات می‌آید: تجدید ارزیابی ارزش روز دارایی‌ها را نشان می‌دهد و نویسندگان همان پژوهش آن را نشانه‌ای از بهتر شدن وضع مالی شرکت از نگاه سرمایه‌گذاران دانسته‌اند.</p>
          <p style="margin:0">ارزش واقعی شرکت با این کار عوض نمی‌شود و قیمت هر سهم هم پس از مجمع به نسبت سهام جایزه تعدیل می‌شود.</p></div>
        <div class="card"><h3>اگر پول خرید حق تقدم را نداشته باشید</h3>
          <p>در آورده نقدی و مطالبات، می‌توانید حق تقدم را بفروشید. پول فروش، ارزش ریالی حق تقدم را جبران می‌کند، ولی <b>درصد مالکیت</b> شما کم می‌شود.</p>
          <p style="margin:0">مثال: با ۵۰٪ افزایش سرمایه، تعداد کل سهام ۱٫۵ برابر می‌شود. اگر حق تقدم را بفروشید، تعداد سهام شما ثابت می‌ماند و درصد مالکیت شما یک‌سوم کم می‌شود. در تبدیل مطالبات، اگر طلبکار سهامدار بزرگ باشد و بقیه نتوانند حق تقدمشان را بخرند، سهم طلبکار بزرگ‌تر می‌شود.</p></div>
        <div class="card"><h3>افزایش سرمایهٔ نقدی چه پیامی می‌دهد؟</h3>
          <p>در نظریهٔ مالی، انتشار سهام جدید برای جذب پول ممکن است این‌طور خوانده شود که مدیران قیمت سهم را بالا می‌دانند یا شرکت راه ارزان‌تری برای تأمین پول نداشته است <span class="src">(Myers & Majluf, 1984)</span>.</p>
          <p style="margin:0">این فقط یک برداشت ممکن است، نه قطعی. اگر پول برای طرحی با بازده بالاتر از WACC باشد، خبر خوبی است. برای قضاوت، گزارش توجیهی هیئت‌مدیره و محل مصرف پول را بخوانید.</p></div>
      </div></section>
      <p class="src sec">این صفحه استدلال مالی ساده است و جای تحلیل اعداد واقعی هر شرکت را نمی‌گیرد. منابع در <a href="#src">صفحهٔ منابع</a>.</p>`;
  }

  function compare() {
    return `<h1>مقایسهٔ روش‌ها</h1>
      <p class="lead">پول تازه فقط از روش‌های دستهٔ «پول یا دارایی تازه» وارد می‌شود. روش‌های داخلی فقط سهام جایزه می‌دهند و ارزش دارایی سهامدار را تغییر نمی‌دهند.</p>
      <div class="chips">${xlBtn()}</div>
      <div class="scroll"><table class="cmp stack"><thead><tr><th>روش</th><th>پول نقد تازه</th><th>حق تقدم</th><th>اثر بر درصد مالکیت</th><th>نوع شرکت</th><th>مستند اصلی</th></tr></thead><tbody>
      ${C.R.map(r => `<tr><td><a href="#r-${r.id}">${esc(r.name)}</a><div><span class="tag f-${r.fam}" style="margin-top:4px">${C.FAM[r.fam].n}</span></div></td><td>${esc(r.newCash)}</td><td>${esc(r.rights)}</td><td>${esc(r.dil)}</td><td>${r.types.length === 3 ? 'همه' : 'فقط سهامی خاص'}</td><td class="src">${esc(r.src[0])}</td></tr>`).join('')}
      </tbody></table></div>`;
  }

  function pick() {
    const qs = L.Q;
    const res = L.pick(S.ans, S.type);
    const lvN = { good: 'مناسب', maybe: 'با شرط', no: 'مناسب نیست' };
    const answered = Object.keys(S.ans).length;
    let out;
    if (res.blocked) out = `<div class="alert">تا سرمایهٔ قبلی کامل پرداخت نشده، هیچ افزایش سرمایه‌ای مجاز نیست (ق.ت. م۱۶۵). اول باقیماندهٔ سرمایهٔ تعهدشده باید پرداخت شود.</div>`;
    else if (!res.items.length) out = `<p class="mut">${answered ? 'با پاسخ‌های فعلی روش مشخصی پیشنهاد نمی‌شود. به پرسش‌های بیشتری پاسخ دهید.' : 'به پرسش‌ها پاسخ دهید؛ نتیجه همین‌جا به‌روز می‌شود.'}</p>`;
    else out = `<div class="res">${res.items.map(x => `<a class="ri" href="#r-${x.id}"><span class="lv ${x.level}">${lvN[x.level]}</span><span><b>${esc(RBY[x.id].name)}</b><p>${esc(x.why)}</p></span></a>`).join('')}</div>`;
    return `<h1>کدام روش برای شرکت من؟</h1>
      <p class="lead">به پرسش‌ها «بله»، «خیر» یا «نمی‌دانم» بدهید. نوع شرکت: «${esc(typeName())}».</p>
      <div class="pick">
        <div class="card">${qs.map(q => `<div class="q"><div><p>${esc(q.t)}</p><small>${esc(q.h)}</small></div>
          <div class="yn" role="group" aria-label="${esc(q.t)}">${[['y', 'بله'], ['n', 'خیر'], ['u', 'نمی‌دانم']].map(([v, n]) => `<button type="button" data-q="${q.id}" data-v="${v}" aria-pressed="${(S.ans[q.id] || 'u') === v}">${n}</button>`).join('')}</div></div>`).join('')}
          <div style="margin-top:12px"><button type="button" class="btn" data-reset="1">پاک کردن پاسخ‌ها</button></div>
        </div>
        <div class="stick"><div class="card"><h2>نتیجه</h2>${out}
          <p class="src" style="margin-top:10px">این نتیجه فقط نقطهٔ شروع است. تصمیم نهایی به وضعیت مالی شرکت، نظر بازرس و مجوزهای لازم بستگی دارد.</p></div></div>
      </div>`;
  }

  function steps() {
    const st = C.STEPS[S.type];
    const max = Math.max(...st.map(s => s.days || 0)) || 1;
    return `<h1>گام‌به‌گام و مهلت‌ها</h1>
      <p class="lead">مسیر کامل افزایش سرمایه برای «${esc(typeName())}». گام‌های آبی فقط در روش‌هایی است که سهام جدید فروخته می‌شود.</p>
      <div class="chips" role="group" aria-label="نوع روش" style="margin-bottom:14px">
        <button type="button" class="chip" data-sell="1" aria-pressed="${S.sell}">آورده نقدی، مطالبات، صرف سهام</button>
        <button type="button" class="chip" data-sell="0" aria-pressed="${!S.sell}">سود انباشته، اندوخته، تجدید ارزیابی</button>
      </div>
      <div class="tl">${st.map((s, i) => `<div class="tli ${s.sell ? 'sell' : ''} ${s.sell && !S.sell ? 'off' : ''}">
        <span class="n">${fa(i + 1)}</span>
        <div><b>${esc(s.t)}</b>${s.unv ? '<span class="unv">تأییدنشده</span>' : ''}<div class="small mut">${esc(s.d)}</div></div>
        <div class="rt"><div class="when">${esc(s.when)}</div>${s.days ? `<div class="tb" title="${fa(s.days)} روز"><i style="width:${s.days / max * 100}%"></i></div>` : ''}<div class="src">${esc(s.src)}</div></div>
      </div>`).join('')}</div>
      ${S.type === 'listed' ? `<div class="card sec"><h3>کل فرایند در شرکت‌های ثبت‌شده</h3><p style="margin:0">بر پایهٔ گزارش وزارت امور اقتصادی و دارایی (شهریور ۱۴۰۴)، کل فرایند از ۱۹۰ روز به‌علاوهٔ ۴۵ روز تمدید، به ۸۰ روز با امکان ۲۲ روز تمدید کاهش یافته است.</p></div>` : ''}
      <div class="card sec"><h3>دو قاعده در همهٔ گام‌ها</h3><ul><li>تا سرمایهٔ قبلی تماماً پرداخت نشده، افزایش سرمایه مجاز نیست <span class="src">(ق.ت. م۱۶۵)</span>.</li>${S.type === 'listed' ? '<li>هر تغییر در برنامه، شامل محل، مبلغ، زمان یا انصراف، باید با دلایل آن در کدال افشا شود <span class="src">(د.م.ز.)</span>.</li>' : '<li>پول واریزی تا ثبت افزایش سرمایه در حساب سپردهٔ مخصوص می‌ماند <span class="src">(ق.ت. م۱۸۴)</span>.</li>'}</ul></div>
      <p class="src">طول نوارها حداکثر یا حداقل مهلت قانونی هر گام است و جمع آن‌ها مدت واقعی فرایند نیست.</p>`;
  }

  const FIELDS = {
    rights: [['N', 'تعداد کل سهام فعلی (میلیون سهم)', ''], ['P', 'قیمت هر سهم پیش از افزایش (ریال)', ''], ['r', 'درصد افزایش از آورده نقدی یا مطالبات', 'سهامی که با حق تقدم خریده می‌شود'], ['S', 'قیمت پذیره‌نویسی هر سهم جدید (ریال)', '۱٬۰۰۰ یعنی به ارزش اسمی؛ بیشتر از آن یعنی با صرف'], ['b', 'درصد افزایش از سود انباشته، اندوخته یا تجدید ارزیابی', 'سهام جایزه'], ['n', 'تعداد سهام شما', '']],
    waiver: [['N', 'تعداد کل سهام فعلی (میلیون سهم)', ''], ['P', 'قیمت هر سهم پیش از عرضه (ریال)', ''], ['M', 'تعداد سهام جدید برای عرضه (میلیون سهم)', ''], ['WS', 'قیمت فروش هر سهم جدید (ریال)', 'ارزش اسمی به‌علاوهٔ صرف'], ['n', 'تعداد سهام شما', '']],
    wacc: [['wE', 'ارزش بازار سهام (میلیارد ریال)', 'قیمت سهم × تعداد سهام'], ['wD', 'بدهی بهره‌دار (میلیارد ریال)', 'وام‌ها و اوراقی که سود یا کارمزد دارند'], ['wRe', 'هزینهٔ حقوق مالکانه، فعلی (٪)', 'بازدهی که سهامداران انتظار دارند'], ['wRd', 'هزینهٔ بدهی، فعلی (٪)', 'نرخ سود و کارمزد وام'], ['wt', 'نرخ مالیات (٪)', 'فرض؛ نرخ شرکت خودتان را بگذارید'], ['wA', 'پول یا دارایی تازه از افزایش سرمایه (میلیارد ریال)', 'آورده نقدی، صرف سهام، سلب حق تقدم یا آورده غیرنقد'], ['wC', 'بدهی‌ای که به سهم تبدیل می‌شود (میلیارد ریال)', 'مطالبات حال‌شده یا اوراق قابل تبدیل'], ['wRe2', 'هزینهٔ حقوق مالکانه، پس از افزایش (٪)', 'اگر ریسک کمتر شده، کمتر بگذارید'], ['wRd2', 'هزینهٔ بدهی، پس از افزایش (٪)', '']],
    reval: [['avg', 'میانگین قیمت سه‌ماههٔ سهم (ریال)', 'دست‌کم ۶۰ روز کاری منتهی به تصمیم سازمان'], ['N', 'تعداد کل سهام فعلی (میلیون سهم)', '']]
  };

  function calcOut() {
    const c = S.c;
    if (S.cmode === 'rights') {
      const o = K.rights({ N: c.N, P: c.P, r: c.r / 100, S: c.S, b: c.b / 100, n: c.n });
      const has = c.r > 0, lev = has ? K.rightsLev(o.adj, c.S) : null;
      const mx = Math.max(o.before, o.inValue, o.outValue, 1);
      return `<div class="card"><span class="mut">قیمت تئوریک پس از افزایش سرمایه</span><div class="big">${rial(o.adj)}</div>
        <p class="small mut" style="margin:4px 0 0">${pct(c.r / 100, 1)} نقدی و ${pct(c.b / 100, 1)} جایزه؛ تعداد کل سهام ${fa(c.N)} ← ${fa(c.N * o.k, 1)} میلیون</p></div>
        <div class="card out">
          ${has ? `<div class="kv"><span>ارزش نظری هر حق تقدم</span><b>${rial(o.rv)}</b></div>${lev ? `<div class="kv"><span>اهرم حق تقدم</span><b>${fa(lev, 2)} برابر</b></div><p class="src" style="margin:0 0 6px">هر ۱٪ تغییر قیمت سهم در مهلت حق تقدم، ارزش نظری حق تقدم را حدود ${fa(lev, 1)}٪ تغییر می‌دهد، در هر دو جهت.</p>` : ''}<div class="kv"><span>پولی که شرکت جذب می‌کند</span><b>${fa(o.raise / 1e9, 1)} میلیارد ریال</b></div>` : ''}
          <div class="kv"><span>ارزش سهام شما پیش از افزایش</span><b>${rial(o.before)}</b></div>
          <div class="kv"><span>${has ? 'اگر حق تقدم را استفاده کنید: سهام' : 'سهام شما پس از افزایش'}</span><b>${fa(o.inShares)} سهم</b></div>
          ${has ? `<div class="kv"><span>پولی که می‌پردازید</span><b>${rial(o.pay)}</b></div>` : ''}
          <div class="kv"><span>${has ? 'ارزش سهام شما پس از استفاده' : 'ارزش سهام شما پس از افزایش'}</span><b>${rial(o.inValue)}</b></div>
          ${has ? `<div class="kv"><span>اگر حق تقدم را بفروشید: سهام + پول فروش</span><b><span class="nw">${fa(o.outShares)} سهم</span> + <span class="nw">${rial(o.sold)}</span></b></div>
          <div class="kv"><span>تغییر درصد مالکیت در صورت فروش حق تقدم</span><b>${signed((o.ownOut / o.own0 - 1) * 100, 1)}٪</b></div>` : ''}
          <div class="cmpbars">
            <div class="cb"><span>پیش از افزایش</span><div class="bar"><i style="width:${o.before / mx * 100}%"></i></div><span class="num">${fa(o.before / 1e6, 2)} م.ر</span></div>
            <div class="cb"><span>${has ? 'با استفاده از حق تقدم' : 'پس از افزایش'}</span><div class="bar"><i class="alt" style="width:${o.inValue / mx * 100}%"></i></div><span class="num">${fa(o.inValue / 1e6, 2)} م.ر</span></div>
            ${has ? `<div class="cb"><span>با فروش حق تقدم</span><div class="bar"><i class="alt" style="width:${o.outValue / mx * 100}%"></i></div><span class="num">${fa(o.outValue / 1e6, 2)} م.ر</span></div>` : ''}
          </div>
          <p class="src" style="margin:0">م.ر = میلیون ریال. ارزش با استفاده از حق تقدم شامل پولی است که پرداخت کرده‌اید. ${o.adj < K.NOM ? '<b style="color:var(--neg)">قیمت تئوریک کمتر از ارزش اسمی شده است.</b>' : ''}</p>
        </div>`;
    }
    if (S.cmode === 'waiver') {
      const o = K.waiver({ N: c.N, P: c.P, M: c.M, S: c.WS, n: c.n });
      return `<div class="card"><span class="mut">قیمت تئوریک پس از عرضه</span><div class="big">${rial(o.adj)}</div>
        <p class="small mut" style="margin:4px 0 0">پول جذب‌شده: ${fa(o.raise / 1e9, 1)} میلیارد ریال</p></div>
        <div class="card out">
          <div class="kv"><span>ارزش سهام شما پیش از عرضه</span><b>${rial(o.before)}</b></div>
          <div class="kv"><span>ارزش سهام شما پس از عرضه</span><b>${rial(o.after)}</b></div>
          <div class="kv"><span>تغییر ارزش دارایی شما</span><b style="color:${o.change < 0 ? 'var(--neg)' : 'var(--pos)'}">${signed(o.change)} ریال</b></div>
          <div class="kv"><span>تغییر درصد مالکیت شما</span><b>${signed(-o.ownDrop * 100, 1)}٪</b></div>
          <p class="src" style="margin:0">اگر قیمت فروش کمتر از قیمت بازار باشد، بخشی از ارزش سهامداران فعلی به خریداران جدید منتقل می‌شود.</p>
        </div>`;
    }
    if (S.cmode === 'wacc') {
      const o = K.waccChange({ E: c.wE, D: c.wD, Re: c.wRe / 100, Rd: c.wRd / 100, t: c.wt / 100, add: c.wA, conv: c.wC, Re2: c.wRe2 / 100, Rd2: c.wRd2 / 100 });
      const d = o.after.w - o.before.w, eps = 5e-5;
      const word = d > eps ? 'بیشتر' : d < -eps ? 'کمتر' : 'بدون تغییر';
      return `<div class="card"><span class="mut">WACC پس از افزایش سرمایه</span><div class="big">${pct(o.after.w, 2)}</div>
        <p class="small mut" style="margin:4px 0 0">پیش از افزایش ${pct(o.before.w, 2)}؛ ${word}${Math.abs(d) > eps ? ` به اندازهٔ ${fa(Math.abs(d) * 100, 2)} واحد درصد` : ''}</p></div>
        <div class="card out">
          <div class="kv"><span>سهم بدهی از کل پول شرکت</span><b>${pct(o.before.wd, 1)} ← ${pct(o.after.wd, 1)}</b></div>
          <div class="kv"><span>ارزش بازار سهام</span><b>${fa(c.wE)} ← ${fa(o.E1)} میلیارد ریال</b></div>
          <div class="kv"><span>بدهی بهره‌دار</span><b>${fa(c.wD)} ← ${fa(o.D1)} میلیارد ریال</b></div>
          ${Number.isFinite(o.breakEven) ? `<div class="kv"><span>هزینهٔ حقوق مالکانه‌ای که WACC را ثابت نگه می‌دارد</span><b>${pct(o.breakEven, 2)}</b></div>` : ''}
          <p class="src" style="margin:0">اگر پس از افزایش، سهامداران بازدهی کمتر از عدد بالا بخواهند، WACC کم می‌شود؛ اگر بیشتر بخواهند، زیاد می‌شود. سهام جایزه (سود انباشته، اندوخته‌ها، اندوختهٔ صرف سهام، تجدید ارزیابی) هیچ‌کدام از این اعداد را تغییر نمی‌دهد. <a href="#effects">توضیح ساده</a></p>
        </div>`;
    }
    const cap = K.revalCap(c.avg);
    return `<div class="card"><span class="mut">بیشترین افزایش از محل تجدید ارزیابی</span><div class="big">کمتر از ${pct(cap, 0)}</div>
      <p class="small mut" style="margin:4px 0 0">یعنی کمتر از ${fa(c.N * cap, 1)} میلیون سهم جایزه روی ${fa(c.N)} میلیون سهم فعلی</p></div>
      <div class="card out">
        <div class="kv"><span>قاعده</span><b>قیمت تعدیل‌شده بیشتر از ۱٬۰۰۰ ریال</b></div>
        <div class="kv"><span>محاسبه</span><b>${fa(c.avg)} ÷ (۱ + نسبت افزایش) > ۱٬۰۰۰</b></div>
        <p class="src" style="margin:0">طبق د.ت.ا. برای شرکت‌های ثبت‌شده. شرکت‌های بازار توافقی فرابورس، مشمولان مادهٔ ۱۴۱ و شرکت‌هایی که باید حداقل سرمایهٔ معین داشته باشند مستثنا هستند. اگر افزایش هم‌زمان از محل‌های دیگر هم باشد، باید اثر آن‌ها هم حساب شود؛ این محاسبه فقط سهام جایزه را می‌بیند.</p>
      </div>`;
  }

  function calc() {
    const modes = [['rights', 'حق تقدم و سهام جایزه'], ['waiver', 'سلب حق تقدم'], ['reval', 'سقف تجدید ارزیابی'], ['wacc', 'اثر بر WACC']];
    const formula = S.cmode === 'wacc'
      ? 'فرمول: WACC = (سهم سهام × هزینهٔ حقوق مالکانه) + (سهم بدهی × هزینهٔ بدهی × (۱ − نرخ مالیات)). سهم‌ها با ارزش بازار حساب می‌شود. همهٔ عددهای پیش‌فرض فرض است.'
      : 'فرمول: قیمت تئوریک = (قیمت پیش از افزایش + نسبت نقدی × قیمت پذیره‌نویسی) ÷ (۱ + نسبت نقدی + نسبت جایزه). این محاسبهٔ ریاضی است و جایگزین قاعدهٔ رسمی تعدیل قیمت در بورس نیست.';
    return `<h1>ماشین‌حساب اثر افزایش سرمایه</h1>
      <p class="lead">ببینید قیمت سهم پس از افزایش سرمایه به کجا می‌رسد، ارزش دارایی و درصد مالکیت شما چه می‌شود و WACC شرکت چه تغییری می‌کند.</p>
      ${liveCard()}
      <div class="chips" role="group" aria-label="نوع محاسبه" style="margin-bottom:14px">${modes.map(([k, n]) => `<button type="button" class="chip" data-cmode="${k}" aria-pressed="${S.cmode === k}">${n}</button>`).join('')}</div>
      <div class="calc">
        <form class="card" id="cform" novalidate>${FIELDS[S.cmode].map(([k, n, h]) => `<div class="fld"><label for="c_${k}">${n}</label><input id="c_${k}" name="${k}" inputmode="decimal" value="${esc(S.c[k])}">${h ? `<small>${h}</small>` : ''}</div>`).join('')}
          <div class="chips"><button type="button" class="btn" data-creset="1">بازگشت به مثال</button>${xlBtn()}</div>${xlNote}</form>
        <div class="out" id="cout">${calcOut()}</div>
      </div>
      <p class="src sec">${formula}</p>`;
  }

  function gloss() {
    const q = (S.q || '').trim();
    const items = C.GLOSS.filter(g => !q || g[0].includes(q) || g[1].includes(q));
    return `<h1>واژه‌نامه</h1><p class="lead">${fa(C.GLOSS.length)} اصطلاح به زبان ساده.</p>
      <input class="srch" id="gq" type="search" placeholder="جست‌وجوی اصطلاح…" value="${esc(q)}" aria-label="جست‌وجو در واژه‌نامه">
      <dl class="gl" id="gl">${items.map(g => `<div><dt>${esc(g[0])}</dt><dd>${esc(g[1])}</dd></div>`).join('') || '<p class="mut">چیزی پیدا نشد.</p>'}</dl>`;
  }

  function src() {
    return `<h1>منابع و موارد تأییدنشده</h1>
      <p class="lead">همهٔ قواعد این اپ از متن قانون و مقررات رسمی گرفته شده است. هر جا متن رسمی دیده نشد، در فهرست «موارد تأییدنشده» آمده است.</p>
      ${regNote()}
      <section class="sec"><h2>اختصارها</h2><div class="card"><ul>${C.ABBR.map(a => `<li><b>${a[0]}</b> ${esc(a[1])}</li>`).join('')}</ul></div></section>
      <section class="sec"><h2>صفحه‌هایی که خوانده شد</h2><div class="grid g2">${C.SOURCES.map(s => `<div class="card"><a href="${esc(s.u)}" target="_blank" rel="noopener"><b>${esc(s.n)}</b></a><p class="small mut" style="margin:4px 0 0">${esc(s.s)}</p></div>`).join('')}</div></section>
      <section class="sec"><h2>موارد تأییدنشده</h2><p class="mut">پیش از استفاده در پرونده، این موارد را با متن رسمی در پایگاه قوانین و مقررات سازمان بورس تطبیق دهید.</p>
      <div class="grid g2">${C.UNV.map(u => `<div class="card"><h3>${esc(u[0])}</h3><p class="small mut" style="margin:0">${esc(u[1])}</p></div>`).join('')}</div></section>
      <p class="src sec">این راهنما آموزشی است و جای مشاورهٔ حقوقی، نظر بازرس و متن رسمی مقررات را نمی‌گیرد. به‌روزشده تا ${C.updated}.</p>`;
  }

  /* متن مقررات خودکار عوض نمی‌شود؛ فقط اگر از آخرین بررسی زمان زیادی گذشته باشد، هشدار می‌دهد */
  function regNote() {
    const days = C.updatedG ? Math.floor((Date.now() - new Date(C.updatedG + 'T00:00:00Z').getTime()) / 864e5) : 0;
    return `<div class="card"><p style="margin:0">قوانین و مقررات این اپ تا ${C.updated} بررسی شده است و متن آن‌ها خودکار عوض نمی‌شود.${days > 90 ? ` <b>از آن تاریخ ${fa(days)} روز گذشته و ممکن است مقرراتی تغییر کرده باشد؛ پیش از تصمیم، متن رسمی را ببینید.</b>` : ''}</p></div>`;
  }

  function more() {
    return `<h1>بیشتر</h1><div class="card" style="margin-bottom:12px"><h3>خروجی اکسل</h3>${xlNote}<div class="chips" style="margin-top:10px">${xlBtn()}</div></div><div class="card more" style="padding:0">${PAGES.filter(p => !p.tab).map(p => `<a href="#${p.h}"><span style="display:flex;gap:10px;align-items:center">${ico(p.i, 'style="width:22px;height:22px"')}${p.n}</span>${ico('arrow', 'style="width:18px;height:18px"')}</a>`).join('<div style="height:1px;background:var(--line)"></div>')}</div>`;
  }

  function notFound() { return `<h1>صفحه پیدا نشد</h1><p><a href="#home">بازگشت به خلاصه</a></p>`; }

  /* ---------- مسیریابی ---------- */
  function render(keepScroll) {
    const h = (location.hash || '#home').slice(1) || 'home';
    frame(h);
    const V = { home, routes, effects, compare, pick, steps, calc, gloss, src, more };
    app.innerHTML = h.startsWith('r-') ? routePage(h.slice(2)) : (V[h] ? V[h]() : notFound());
    const p = PAGES.find(x => x.h === h); const r = h.startsWith('r-') && RBY[h.slice(2)];
    document.title = (r ? r.name : p ? p.n : 'خلاصه') + ' · نقشهٔ افزایش سرمایه';
    if (!keepScroll) window.scrollTo(0, 0);
    if (h === 'calc' && LV) { liveNames(); const q = LIVE.q || LV.store.get().sym; if (q && !LIVE.tried) liveGo(q); }
    if (app.querySelector('[data-xl]') && window.CIXL) { const go = () => window.CIXL.lib().catch(() => { }); window.requestIdleCallback ? requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 800); }
  }

  /* ---------- رویدادها ---------- */
  document.addEventListener('click', e => {
    const g = e.target.closest('a[data-go-cmode]'); if (g) { S.cmode = g.dataset.goCmode; save(); snap(); if (location.hash === '#calc') render(false); return; }
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (d.xl) { if (!t.disabled && window.CIXL) window.CIXL.run(t, { C, F, K, S, live: LIVE.res }); return; }
    if (d.live) {
      if (d.live === 'go') liveGo(($('#lsym') || {}).value || '');
      else if (d.live === 'use') liveUse();
      else if (d.live === 'copy') { const x = ($('#ldiag') || {}).textContent || ''; (navigator.clipboard ? navigator.clipboard.writeText(x) : Promise.reject()).then(() => { t.textContent = 'کپی شد'; }, () => { t.textContent = 'کپی نشد؛ خط را با دست انتخاب کنید'; }); }
      return;
    }
    if (d.type) { S.type = d.type; if (S.type !== 'private') delete S.ans.noncash; commit(true); }
    else if (d.bs) { S.bsr = d.bs; save(); snap(); $('#bsw').outerHTML = bsWidget(S.bsr); }
    else if (d.q) { if (d.v === 'u') delete S.ans[d.q]; else S.ans[d.q] = d.v; commit(true); }
    else if (d.reset) { S.ans = {}; commit(true); }
    else if (d.sell) { S.sell = d.sell === '1'; commit(true); }
    else if (d.cmode) { S.cmode = d.cmode; commit(true); }
    else if (d.creset) { S.c = Object.assign({}, DEF.c); commit(true); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'lsym') { LIVE.q = t.value; return; }
    if (t.id === 'gq') { S.q = t.value; save(); snap(); const q = t.value.trim(); $('#gl').innerHTML = C.GLOSS.filter(g => !q || g[0].includes(q) || g[1].includes(q)).map(g => `<div><dt>${esc(g[0])}</dt><dd>${esc(g[1])}</dd></div>`).join('') || '<p class="mut">چیزی پیدا نشد.</p>'; }
    else if (t.closest('#cform')) {
      const raw = t.value.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,\s]/g, '').replace('٫', '.');
      const v = parseFloat(raw);
      if (Number.isFinite(v) && v >= 0) { S.c[t.name] = v; save(); snap(); $('#cout').innerHTML = calcOut(); if (LIVE.res && /^(P|r|S|b)$/.test(t.name)) liveDraw(); }
    }
  });
  document.addEventListener('submit', e => e.preventDefault());
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'lsym') { e.preventDefault(); liveGo(e.target.value); } });
  window.addEventListener('hashchange', () => render(false));

  function commit(keep) { save(); snap(); render(keep); }
  function snap() { try { window.claude?.hot?.snapshot?.(() => S); } catch (e) { } }

  function start(d) { load(d); render(true); snap(); }
  try { window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {}); } catch (e) { start({}); }

  /* نسخهٔ نصبی: فقط بیرون از قاب claude.ai فعال می‌شود */
  if ('serviceWorker' in navigator && window.top === window && !/claude\.ai$|claudeusercontent/.test(location.hostname)) {
    try { navigator.serviceWorker.register('sw.js').catch(() => { }); } catch (e) { }
  }
}
