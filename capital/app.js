/* نقشهٔ افزایش سرمایه — رابط کاربری */
{
  const C = window.CI, K = window.CALC, L = window.LOGIC;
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
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    arrow: '<path d="M15 6l-6 6 6 6"/>'
  };
  const ico = (k, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICONS[k] || ''}</svg>`;

  const PAGES = [
    { h: 'home', n: 'خلاصه', i: 'home', tab: 1 },
    { h: 'routes', n: 'همهٔ روش‌ها', tn: 'روش‌ها', i: 'list', tab: 1 },
    { h: 'pick', n: 'کدام روش برای من؟', tn: 'انتخاب', i: 'pick', tab: 1 },
    { h: 'calc', n: 'ماشین‌حساب قیمت', tn: 'محاسبه', i: 'calc', tab: 1 },
    { h: 'compare', n: 'مقایسهٔ روش‌ها', i: 'cmp' },
    { h: 'steps', n: 'گام‌به‌گام و مهلت‌ها', i: 'steps' },
    { h: 'gloss', n: 'واژه‌نامه', i: 'book' },
    { h: 'src', n: 'منابع و موارد تأییدنشده', i: 'src' }
  ];

  /* ---------- وضعیت ---------- */
  const DEF = { type: 'listed', ans: {}, c: { N: 100, P: 5000, r: 50, S: 1000, b: 0, n: 1000, M: 10, WS: 4500, avg: 5000 }, cmode: 'rights', bsr: 'cash', sell: true, q: '' };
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
        <div class="chips" style="margin-top:6px"><a class="btn pri" href="#pick">${ico('pick')} کدام روش برای شرکت من؟</a><a class="btn" href="#calc">${ico('calc')} اثر بر قیمت سهم</a></div>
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

  function compare() {
    return `<h1>مقایسهٔ روش‌ها</h1>
      <p class="lead">پول تازه فقط از روش‌های دستهٔ «پول یا دارایی تازه» وارد می‌شود. روش‌های داخلی فقط سهام جایزه می‌دهند و ارزش دارایی سهامدار را تغییر نمی‌دهند.</p>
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
    reval: [['avg', 'میانگین قیمت سه‌ماههٔ سهم (ریال)', 'دست‌کم ۶۰ روز کاری منتهی به تصمیم سازمان'], ['N', 'تعداد کل سهام فعلی (میلیون سهم)', '']]
  };

  function calcOut() {
    const c = S.c;
    if (S.cmode === 'rights') {
      const o = K.rights({ N: c.N, P: c.P, r: c.r / 100, S: c.S, b: c.b / 100, n: c.n });
      const has = c.r > 0;
      const mx = Math.max(o.before, o.inValue, o.outValue, 1);
      return `<div class="card"><span class="mut">قیمت تئوریک پس از افزایش سرمایه</span><div class="big">${rial(o.adj)}</div>
        <p class="small mut" style="margin:4px 0 0">${pct(c.r / 100, 1)} نقدی و ${pct(c.b / 100, 1)} جایزه؛ تعداد کل سهام ${fa(c.N)} ← ${fa(c.N * o.k, 1)} میلیون</p></div>
        <div class="card out">
          ${has ? `<div class="kv"><span>ارزش نظری هر حق تقدم</span><b>${rial(o.rv)}</b></div><div class="kv"><span>پولی که شرکت جذب می‌کند</span><b>${fa(o.raise / 1e9, 1)} میلیارد ریال</b></div>` : ''}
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
    const modes = [['rights', 'حق تقدم و سهام جایزه'], ['waiver', 'سلب حق تقدم'], ['reval', 'سقف تجدید ارزیابی']];
    return `<h1>ماشین‌حساب اثر افزایش سرمایه</h1>
      <p class="lead">ببینید قیمت سهم پس از افزایش سرمایه به کجا می‌رسد و ارزش دارایی و درصد مالکیت شما چه می‌شود.</p>
      <div class="chips" role="group" aria-label="نوع محاسبه" style="margin-bottom:14px">${modes.map(([k, n]) => `<button type="button" class="chip" data-cmode="${k}" aria-pressed="${S.cmode === k}">${n}</button>`).join('')}</div>
      <div class="calc">
        <form class="card" id="cform" novalidate>${FIELDS[S.cmode].map(([k, n, h]) => `<div class="fld"><label for="c_${k}">${n}</label><input id="c_${k}" name="${k}" inputmode="decimal" value="${esc(S.c[k])}">${h ? `<small>${h}</small>` : ''}</div>`).join('')}
          <button type="button" class="btn" data-creset="1">بازگشت به مثال</button></form>
        <div class="out" id="cout">${calcOut()}</div>
      </div>
      <p class="src sec">فرمول: قیمت تئوریک = (قیمت پیش از افزایش + نسبت نقدی × قیمت پذیره‌نویسی) ÷ (۱ + نسبت نقدی + نسبت جایزه). این محاسبهٔ ریاضی است و جایگزین قاعدهٔ رسمی تعدیل قیمت در بورس نیست.</p>`;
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
      <section class="sec"><h2>اختصارها</h2><div class="card"><ul>${C.ABBR.map(a => `<li><b>${a[0]}</b> ${esc(a[1])}</li>`).join('')}</ul></div></section>
      <section class="sec"><h2>صفحه‌هایی که خوانده شد</h2><div class="grid g2">${C.SOURCES.map(s => `<div class="card"><a href="${esc(s.u)}" target="_blank" rel="noopener"><b>${esc(s.n)}</b></a><p class="small mut" style="margin:4px 0 0">${esc(s.s)}</p></div>`).join('')}</div></section>
      <section class="sec"><h2>موارد تأییدنشده</h2><p class="mut">پیش از استفاده در پرونده، این موارد را با متن رسمی در پایگاه قوانین و مقررات سازمان بورس تطبیق دهید.</p>
      <div class="grid g2">${C.UNV.map(u => `<div class="card"><h3>${esc(u[0])}</h3><p class="small mut" style="margin:0">${esc(u[1])}</p></div>`).join('')}</div></section>
      <p class="src sec">این راهنما آموزشی است و جای مشاورهٔ حقوقی، نظر بازرس و متن رسمی مقررات را نمی‌گیرد. به‌روزشده تا ${C.updated}.</p>`;
  }

  function more() {
    return `<h1>بیشتر</h1><div class="card more" style="padding:0">${PAGES.filter(p => !p.tab).map(p => `<a href="#${p.h}"><span style="display:flex;gap:10px;align-items:center">${ico(p.i, 'style="width:22px;height:22px"')}${p.n}</span>${ico('arrow', 'style="width:18px;height:18px"')}</a>`).join('<div style="height:1px;background:var(--line)"></div>')}</div>`;
  }

  function notFound() { return `<h1>صفحه پیدا نشد</h1><p><a href="#home">بازگشت به خلاصه</a></p>`; }

  /* ---------- مسیریابی ---------- */
  function render(keepScroll) {
    const h = (location.hash || '#home').slice(1) || 'home';
    frame(h);
    const V = { home, routes, compare, pick, steps, calc, gloss, src, more };
    app.innerHTML = h.startsWith('r-') ? routePage(h.slice(2)) : (V[h] ? V[h]() : notFound());
    const p = PAGES.find(x => x.h === h); const r = h.startsWith('r-') && RBY[h.slice(2)];
    document.title = (r ? r.name : p ? p.n : 'خلاصه') + ' · نقشهٔ افزایش سرمایه';
    if (!keepScroll) window.scrollTo(0, 0);
  }

  /* ---------- رویدادها ---------- */
  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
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
    if (t.id === 'gq') { S.q = t.value; save(); snap(); const q = t.value.trim(); $('#gl').innerHTML = C.GLOSS.filter(g => !q || g[0].includes(q) || g[1].includes(q)).map(g => `<div><dt>${esc(g[0])}</dt><dd>${esc(g[1])}</dd></div>`).join('') || '<p class="mut">چیزی پیدا نشد.</p>'; }
    else if (t.closest('#cform')) {
      const raw = t.value.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,\s]/g, '').replace('٫', '.');
      const v = parseFloat(raw);
      if (Number.isFinite(v) && v >= 0) { S.c[t.name] = v; save(); snap(); $('#cout').innerHTML = calcOut(); }
    }
  });
  document.addEventListener('submit', e => e.preventDefault());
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
