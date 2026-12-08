/* =====================================================================
 * MARKET INTELLIGENCE — directive 39.  Four tools over ONE layer (Hub.unified):
 *   market-dash    «داشبورد هوش بازار و فرصت‌های معاملاتی»: the first page — market overview, valid opportunities, forecasts, assets near an
 *                  opportunity, model status, alerts. Result first, then reason, then technical detail.
 *   opportunities  «فرصت‌های معاملاتی یکپارچه»: every opportunity of every market in one standard row, with filters.
 *   asset          «تحلیل دارایی»: one page per asset — status, forecast, opportunity, reason, model validity, chart, history.
 *   model-center   «مرکز مدل‌ها»: level 1 final result, level 2 comparison, level 3 specialist lab (links to the lab tools).
 * Nothing here computes a signal or a forecast: it reads Hub.unified, which reads the central record and the frozen forecasts.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub; if (!root.document || !Hub || !Hub.toolkit || !Hub.unified) return;
  var U = Hub.util, h = U.h, UN = Hub.unified, C = Hub.central, TE = Hub.tradeEngine;
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var fa = TE && TE.fa ? TE.fa : function (x, d) { return isF(x) ? (+x).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 2 : d }) : '—'; };
  function px(x) { return isF(x) ? fa(x, x >= 1000 ? 0 : x >= 10 ? 2 : 4) : '—'; }
  function pc(x, d) { return isF(x) ? fa(x * 100, d == null ? 0 : d) + '٪' : '—'; }
  function sh(d) { if (!d) return '—'; if (TE && TE.shamsi) try { return TE.shamsi(d); } catch (e) { /* fall through */ } var s = String(d); return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8); }
  function when(at) { return at ? new Date(at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }) : '—'; }
  function chip(t, c) { return h('span', { class: 'sev ' + (c || 'sev-info'), 'data-notr': '1', text: t }); }
  function P(t, c) { return h('p', { class: c || 'small', 'data-notr': '1', text: t }); }
  // trust states: colour never implies a direction — green = validated, amber = not proven / not current, grey = nothing valid
  var TRUST = { approved: ['تأییدشده', 'sev-good'], trial: ['آزمایشی', 'sev-warn'], none: ['مدل معتبر ندارد', 'sev-info'], stale: ['منقضی', 'sev-warn'], nodata: ['داده ناکافی', 'sev-info'] };
  function trust(m, v) { if (m && m.tier) { var T4 = { 1: 'sev-good', 2: 'sev-warn', 3: 'sev-warn', 4: 'sev-info' }, lab = UN.TIERSH[m.tier]; if (m.tier === 4 && v && v.cov && m.state === 'nodata') lab = COVSH[v.cov.code] || lab; var c = chip(lab, T4[m.tier]); if (m.why) c.title = m.tier === 4 && v && v.cov && m.state === 'nodata' ? v.cov.fa : m.why; return c; } var s = TRUST[m && m.state] || TRUST.none; return chip(s[0], s[1]); }
  var COVSH = { short: 'تاریخچه کوتاه', pending: 'در انتظار انتشار مدل', notmodelled: 'بدون مدل', ref: 'مرجع تحلیلی', unknown: 'بدون سابقه' };
  var OPPC = { confirmed: 'sev-good', progress: 'sev-good', pre: 'sev-warn', watch: 'sev-info', ended: 'sev-info', none: 'sev-info' };
  var DIRFA = { up: 'صعودی', down: 'نزولی', flat: 'خنثی' };
  function dirTxt(f) { return !f || !f.dir ? '—' : DIRFA[f.dir] + (f.st === 'approved' ? '' : ' (آزمایشی)') + (f.state !== 'current' ? ' — ' + (f.state === 'expired' ? 'منقضی' : 'قدیمی') : ''); }
  function table(head, rows, onRow) { return h('div', { class: 'grid-wrap' }, [h('table', { class: 'grid aud se' }, [h('thead', null, [h('tr', null, head.map(function (t) { return h('th', { class: 'lbl', text: t }); }))]),
    h('tbody', null, rows.map(function (r, i) { return h('tr', onRow ? { style: 'cursor:pointer', onclick: function () { onRow(i); } } : null, r.map(function (c) { return h('td', { 'data-notr': '1' }, [c instanceof Node ? c : document.createTextNode(c == null ? '—' : String(c))]); })); }))])]); }
  function sel(S, k, lab, opts, ctx) { var s = h('select', { class: 'f-sel', 'aria-label': lab }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); s.value = S[k] != null && opts.some(function (o) { return o[0] === String(S[k]); }) ? String(S[k]) : opts[0][0];
    s.addEventListener('change', function () { S[k] = s.value; ctx.rerender(); }); return h('label', { class: 'small', 'data-notr': '1' }, [document.createTextNode(lab + ' '), s]); }

  /* ---------- navigation to one asset (the asset page keeps its pick in its own store) ---------- */
  var AKEY = 'hub.assetUI.v1';
  function openAsset(key) {
    try { var S = U.store.get(AKEY, null) || { version: 1, tool: 'asset' }; S.pick = key; U.store.set(AKEY, S); } catch (e) { /* ignore */ }
    var go = function () { var base = root.HUB_APP || (root.HUB_MODULE === 'desk') ? '' : 'desk.html'; location.href = base + '#asset'; if (!base) try { root.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { /* ignore */ } };
    var p = U.store && U.store.flush ? U.store.flush() : null; if (p && p.then) p.then(go, go); else go();
  }
  function aLink(v, ctx) { return h('a', { href: '#asset', 'data-notr': '1', text: v.sym, onclick: function (e) { e.preventDefault(); openAsset(v.key); } }); }
  function search(ctx) {
    var list = h('datalist', { id: 'mk-assets' }, UN.all().filter(function (v) { return v.sym; }).slice(0, 2500).map(function (v) { return h('option', { value: v.sym + ' · ' + (UN.MKFA[v.market] || '') }); }));
    var inp = h('input', { class: 'f-text', type: 'search', list: 'mk-assets', placeholder: 'جست‌وجوی نماد یا دارایی…', 'aria-label': 'جست‌وجوی دارایی' });
    inp.addEventListener('change', function () { var t = inp.value.split(' · ')[0].trim(), v = UN.all().filter(function (x) { return x.sym === t; })[0]; if (v) openAsset(v.key); });
    return h('div', { class: 'row-ctl', style: 'gap:.5rem' }, [inp, list]);
  }

  /* ---------- global data-state line: honest, plain, with the cause and the action ---------- */
  var LIVEFA = { Live: 'زنده', Delayed: 'تأخیردار', Stale: 'کهنه', Offline: 'قطع', Closed: 'بازار بسته (آخرین معامله)', Estimated: 'تخمینی' }, BASISFA = { last: 'آخرین معامله', mid: 'میانگین بهترین خرید و فروش', close: 'قیمت پایانی' };
  function liveRows(v) {
    var L = v.live, S = Hub.live && Hub.live.status ? Hub.live.status() : null;
    if (!L) return [['قیمت زنده', S && S.connected ? 'برای این دارایی منبع زنده ندارد (فقط آخرین انتشار)' : 'جمع‌آوری‌کنندهٔ داده زنده وصل نیست؛ قیمت بالا از آخرین انتشار است']];
    return [['قیمت زنده', px(L.px) + ' · ' + (BASISFA[L.basis] || L.basis || '')], ['وضعیت داده', (LIVEFA[L.status] || L.status) + ' · منبع ' + L.source + (L.conflict ? ' · ⚠ اختلاف با ' + L.conflict.source : '')],
      ['زمان آخرین معامله', when(L.ts) + (L.tsApprox ? ' (زمان دریافت؛ منبع زمان معامله نمی‌دهد)' : '')], ['زمان دریافت', when(L.recv)], ['تأخیر', L.delay == null ? 'نامشخص' : fa(Math.round(L.delay / 1000), 0) + ' ثانیه'], ['کیفیت داده', fa(Math.round((L.quality || 0) * 100), 0) + '٪']].concat(L.block ? [['⛔ توقف سیگنال', L.block + ' — فرصت جدید از این دارایی صادر نمی‌شود']] : []);
  }
  function liveLine() { var S = Hub.live && Hub.live.status ? Hub.live.status() : null; if (!S) return ''; if (!S.connected) return ' · داده زنده: وصل نیست'; var m = Hub.live.summary(), b = m.by; return ' · داده زنده: ' + fa(b.Live || 0, 0) + ' زنده، ' + fa(b.Delayed || 0, 0) + ' تأخیردار، ' + fa(b.Closed || 0, 0) + ' بازار بسته، ' + fa((b.Stale || 0) + (b.Offline || 0), 0) + ' کهنه/قطع'; }
  function freshness() {
    var Cc = C.get(), all = UN.all(), n = all.length, st = {}; all.forEach(function (v) { st[v.status.code] = (st[v.status.code] || 0) + 1; });
    var stale = st.stale || 0, tr = all.filter(function (v) { return v.tradable; }).length, at = Cc && Cc.at;
    if (!Cc) return { tone: 'sev-warn', fa: 'هنوز تحلیلی روی این دستگاه نیست', cause: 'موتور تصمیم مرکزی هنوز اجرا نشده یا داده‌ها همگام نشده‌اند.', action: 'در «مدیریت داده» یک بار «به‌روزرسانی همه» را بزنید.', at: null };
    if (stale > tr * 0.3) return { tone: 'sev-warn', fa: 'اطلاعات بازار به‌روز نیست', cause: 'برای ' + fa(stale, 0) + ' دارایی از ' + fa(tr, 0) + ' دارایی، آخرین داده کهنه است؛ با داده کهنه فرصت معاملاتی صادر نمی‌شود.', action: 'به‌روزرسانی داده در «مدیریت داده».', at: at };
    return { tone: 'sev-good', fa: 'اطلاعات به‌روز است', cause: fa(tr, 0) + ' دارایی تحلیل‌پذیر در آخرین اجرا بررسی شد.' + liveLine(), action: '', at: at };
  }
  function fresh(ctx) { var f = freshness(); return h('div', { class: 'panel', style: 'display:flex;gap:.6rem;align-items:center;flex-wrap:wrap' }, [chip(f.fa, f.tone), P(f.cause + (f.action ? ' اقدام: ' + f.action : ''), 'small'), P('آخرین پردازش: ' + when(f.at), 'small muted')]); }

  /* ---------- the standard opportunity row ---------- */
  var OPHEAD = ['دارایی', 'قیمت', 'اقدام', 'محدودهٔ ورود', 'حد ضرر', 'هدف اول', 'اهداف بعدی', 'سود به ریسک', 'افق', 'اطمینان', 'وضعیت', 'دلیل اصلی', 'ابطال'];
  function oppRow(v, ctx) { var o = v.opp, z = o.buy;
    return [aLink(v, ctx), px(o.px), o.a9Fa + (o.side === 'sell' ? ' (خروج)' : ''), z ? px(z[0]) + ' – ' + px(z[1]) : '—', px(o.stop), px(o.tp[0]), o.tp.length > 1 ? o.tp.slice(1).map(px).join(' · ') : '—', isF(o.rr) ? fa(o.rr, 1) : '—',
      o.hzc === 'S' ? 'کوتاه‌مدت' : o.hzc === 'L' ? 'بلندمدت' : 'میان‌مدت', o.conf != null ? (isF(o.conf) && o.conf <= 1 ? pc(o.conf) : fa(o.conf, 0)) : '—', chip(o.statusFa, OPPC[o.stage]), String(o.why || '').slice(0, 140), isF(o.inv) ? 'زیر/بالای ' + px(o.inv) : '—']; }


  /* ================= D44 · visual components (read-only views of the same records) ================= */
  var RM = false; try { RM = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function sv(tag, at, kids) { var e = document.createElementNS(SVGNS, tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); (kids || []).forEach(function (c) { if (c) e.appendChild(c); }); return e; }
  function countUp(el, to, d) { if (RM || !isF(to) || to === 0) { el.textContent = fa(to, d || 0); return; } var t0 = null, dur = 650; function step(t) { if (t0 == null) t0 = t; var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fa(to * e, d || 0); if (k < 1) requestAnimationFrame(step); else el.textContent = fa(to, d || 0); } requestAnimationFrame(step); }
  function ringEl(p, color, text) { var r = h('div', { class: 'ringv', 'data-t': text == null ? fa(Math.round(p), 0) + '٪' : text, role: 'img', 'aria-label': (text || '') + '' }); r.style.setProperty('--p', Math.max(0, Math.min(100, p || 0))); if (color) r.style.setProperty('--rc', color); return r; }
  function kcard(i, label, val, sub, tone, gauge) { var kv = h('div', { class: 'kv', 'data-notr': '1' }); if (typeof val === 'number') countUp(kv, val, 0); else kv.textContent = val;
    var c = h('div', { class: 'kcard ' + (tone || ''), style: '--i:' + i }, [h('div', { class: 'kl', text: label }), kv, gauge ? h('div', { class: 'kg' }, [gauge]) : null, h('div', { class: 'ks', text: sub || '' })]); return c; }
  var LIVEFA2 = { Live: ['زنده', 'live'], Delayed: ['تأخیردار', 'delayed'], Closed: ['بازار بسته', 'closed'], Stale: ['کهنه', 'stale'], Offline: ['قطع', 'offline'], Estimated: ['تخمینی', 'est'] };
  function livePill(v) { var L = v && v.live; if (!L) return h('span', { class: 'pill est', title: 'قیمت زنده‌ای برای این دارایی نیست؛ آخرین انتشار نمایش داده می‌شود' }, [h('i', { class: 'dot' }), document.createTextNode('آخرین انتشار')]);
    var m = LIVEFA2[L.status] || [L.status, 'est']; return h('span', { class: 'pill ' + m[1], title: 'منبع: ' + L.source + (L.delay != null ? ' · تأخیر ' + Math.round(L.delay / 1000) + ' ثانیه' : '') }, [h('i', { class: 'dot' }), document.createTextNode(m[0])]); }
  /* price ladder: stop · entry zone · now · targets on one price axis (left = low). Values are the record's own numbers. */
  function ladder(v) { var o = v.opp, now = isF(o.px) ? o.px : v.px, pts = [], zone = o.buy, tps = (o.tp || []).filter(isF);
    [o.stop, now].concat(zone || [], tps).forEach(function (x) { if (isF(x)) pts.push(x); }); if (pts.length < 2) return null;
    var lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), W = 300, pad = 14, span = (hi - lo) || 1, X = function (x) { return pad + (x - lo) / span * (W - 2 * pad); }, y = 34;
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' 74', class: 'ladder', role: 'img', 'aria-label': 'نردبان قیمت: حد ضرر، محدودهٔ ورود، قیمت فعلی و اهداف' }), mid = zone ? (zone[0] + zone[1]) / 2 : now;
    if (isF(o.stop)) svg.appendChild(sv('rect', { x: Math.min(X(o.stop), X(mid)), y: y - 9, width: Math.abs(X(mid) - X(o.stop)), height: 18, class: 'risk', rx: 3 }));
    if (tps.length) svg.appendChild(sv('rect', { x: Math.min(X(mid), X(tps[tps.length - 1])), y: y - 9, width: Math.abs(X(tps[tps.length - 1]) - X(mid)), height: 18, class: 'rew', rx: 3 }));
    svg.appendChild(sv('line', { x1: pad, x2: W - pad, y1: y, y2: y, class: 'rail' }));
    if (zone) svg.appendChild(sv('rect', { x: X(Math.min(zone[0], zone[1])), y: y - 12, width: Math.max(3, Math.abs(X(zone[1]) - X(zone[0]))), height: 24, class: 'zone', rx: 4 }));
    var lab = function (x, txt, cls, row) { svg.appendChild(sv('line', { x1: X(x), x2: X(x), y1: y - 14, y2: y + 14, class: cls, 'stroke-width': 2, 'stroke-linecap': 'round' })); var t = sv('text', { x: X(x), y: row ? y + 28 : y - 19, 'text-anchor': 'middle' }); t.textContent = txt; svg.appendChild(t); };
    if (isF(o.stop)) lab(o.stop, 'SL ' + px(o.stop), 'stop', true); tps.slice(0, 3).forEach(function (t, i) { lab(t, 'T' + (i + 1) + (i === 0 || i === tps.length - 1 || i === 2 ? ' ' + px(t) : ''), 'tp', i % 2 === 0 ? false : true); });
    if (isF(now)) { svg.appendChild(sv('path', { d: 'M' + (X(now) - 6) + ',' + (y - 24) + 'L' + (X(now) + 6) + ',' + (y - 24) + 'L' + X(now) + ',' + (y - 13) + 'Z', class: 'px' })); }
    return svg; }
  function oppCard(v, ctx, i) { var o = v.opp, sell = o.side === 'sell', wait = !o.active, cls = 'ocard' + (sell ? ' sell' : wait ? ' wait' : ''), lad = ladder(v);
    var card = h('div', { class: cls, style: '--i:' + Math.min(i, 12), role: 'link', tabindex: '0', 'aria-label': 'تحلیل ' + v.sym }, [
      h('div', { class: 'oc-h' }, [h('div', null, [h('div', { class: 'oc-sym', 'data-notr': '1', text: v.sym }), h('div', { class: 'oc-nm', text: (v.name && v.name !== v.sym ? v.name + ' · ' : '') + (UN.MKFA[v.market] || '') })]), h('div', { class: 'oc-px', 'data-notr': '1' }, [document.createTextNode(px(o.px)), h('small', { text: 'قیمت' })])]),
      h('div', { class: 'oc-badges' }, [h('span', { class: 'tag act' }, [document.createTextNode((sell ? '▼ ' : '▲ ') + o.a9Fa + (sell ? ' (خروج)' : ''))]), livePill(v), h('span', { class: 'tag', text: o.hzc === 'S' ? 'کوتاه‌مدت' : o.hzc === 'L' ? 'بلندمدت' : 'میان‌مدت' }), chip(o.statusFa, OPPC[o.stage])]),
      lad, h('div', { class: 'oc-m' }, [h('div', null, [h('small', { text: 'سود به ریسک' }), h('b', { 'data-notr': '1', text: isF(o.rr) ? fa(o.rr, 1) : '—' })]), h('div', null, [h('small', { text: 'اطمینان مدل' }), h('b', { 'data-notr': '1', text: o.conf != null ? (isF(o.conf) && o.conf <= 1 ? pc(o.conf) : fa(o.conf, 0)) : '—' })]), h('div', null, [h('small', { text: 'ابطال' }), h('b', { 'data-notr': '1', text: isF(o.inv) ? px(o.inv) : '—' })])]),
      o.av ? h('div', { class: 'oc-why', 'data-notr': '1', text: 'برون‌نمونهٔ خود دارایی: ' + fa(o.av.on, 0) + ' معامله · برد ' + pc(o.av.hit, 0) + (o.av.ci ? ' (بازهٔ ۹۵٪: ' + pc(o.av.ci[0], 0) + '–' + pc(o.av.ci[1], 0) + ')' : '') + ' · بازده خالص ' + fa(o.av.oR, 2) + 'R (پس از هزینه؛ با هزینهٔ دوبرابر هم مثبت)' }) : null,
      h('div', { class: 'oc-why', text: String(o.why || '') }),
      !sell && o.active ? h('button', { class: 'btn ghost', type: 'button', text: '＋ افزودن به سرمایه‌گذاری‌های من', onclick: function (e) { e.stopPropagation(); try { Hub.myinvest.addFromOpp(v); e.target.textContent = '✓ اضافه شد'; e.target.disabled = true; } catch (x) { e.target.textContent = 'خطا در ثبت'; } } }) : null]);
    var go = function () { openAsset(v.key); }; card.addEventListener('click', go); card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); return card; }
  function heatTile(g, i) { var tot = g.up + g.down + g.flat, pu = tot ? g.up / tot * 100 : 0, pd = tot ? g.down / tot * 100 : 0, pf = tot ? 100 - pu - pd : 100;
    var bar = h('div', { class: 'dirbar', title: g.up + ' صعودی · ' + g.flat + ' خنثی · ' + g.down + ' نزولی' }, [h('i', { class: 'u', style: 'width:' + pu + '%' }), h('i', { class: 'f', style: 'width:' + pf + '%' }), h('i', { class: 'd', style: 'width:' + pd + '%' })]);
    return h('div', { class: 'htile', style: '--i:' + i }, [h('div', { class: 't' }, [h('b', { text: g.fa }), h('span', { text: fa(g.n, 0) + ' دارایی' })]), bar,
      h('div', { class: 'm' }, [h('span', null, [document.createTextNode('▲ '), h('b', { text: fa(g.up, 0) })]), h('span', null, [document.createTextNode('● '), h('b', { text: fa(g.flat, 0) })]), h('span', null, [document.createTextNode('▼ '), h('b', { text: fa(g.down, 0) })]), h('span', null, [document.createTextNode('فرصت '), h('b', { text: fa(g.nOpp, 0) })])]),
      h('div', { class: 'm' }, [h('span', { text: g.dom ? 'غالب: ' + DIRFA[g.dom] : 'پیش‌بینی جاری ندارد' }), g.nofc ? h('span', { text: fa(g.nofc, 0) + ' بدون پیش‌بینی جاری' }) : null])]); }

  /* what «زنده / تأخیردار / کهنه-قطع» count: assets that have a live quote source in the collector, by asset class, with the reason per asset */
  function liveBreakdown() {
    var A = Hub.live && Hub.live.all ? Hub.live.all() : {}, G = {}, order = ['Live', 'Delayed', 'Stale', 'Offline'];
    Object.keys(A).forEach(function (k) { var q = A[k], v = UN.view ? UN.view(k) : null, mk = (v && UN.MKFA && UN.MKFA[v.market]) || 'سایر', st = q.status === 'Offline' ? 'Offline' : q.status; if (order.indexOf(st) < 0) return;
      var g = G[st] = G[st] || {}; (g[mk] = g[mk] || []).push({ sym: (v && v.sym) || k, why: q.block || (st === 'Delayed' ? 'تأخیر ' + fa(Math.round((q.delay || 0) / 1000), 0) + ' ثانیه' : ''), src: q.source || '', age: q.ageSec }); });
    return { G: G, order: order };
  }
  function liveWhy(st) { return { Live: 'قیمت چند ثانیه پیش از منبع رسیده است.', Delayed: 'قیمت رسیده ولی با تأخیر بیش از حد زنده (معمولاً منبع کند است).', Stale: 'آخرین قیمت از منبع زنده قدیمی است (بازار بسته یا منبع بی‌پاسخ)؛ برای این دارایی سیگنال جدید صادر نمی‌شود.', Offline: 'منبع زنده این دارایی در دسترس نیست؛ برای آن سیگنال جدید صادر نمی‌شود.' }[st]; }
  function livePanel() {
    var B = liveBreakdown(), box = h('details', { class: 'panel', style: 'margin-top:.6rem' }), any = false;
    box.appendChild(h('summary', { text: 'جزئیات وضعیت داده زنده: کدام داراییِ هر کلاس و چرا' }));
    B.order.forEach(function (st) { var g = B.G[st]; if (!g) return; any = true; var n = 0; Object.keys(g).forEach(function (m) { n += g[m].length; });
      box.appendChild(h('h4', { text: (LIVEFA[st] || st) + ' — ' + fa(n, 0) + ' دارایی' })); box.appendChild(P(liveWhy(st), 'small muted'));
      Object.keys(g).forEach(function (m) { box.appendChild(P(m + ' (' + fa(g[m].length, 0) + '): ' + g[m].slice(0, 25).map(function (x) { return x.sym + (st === 'Stale' || st === 'Offline' ? (x.src ? ' [' + x.src + ']' : '') + (x.age ? ' ' + fa(Math.round(x.age / 60), 0) + ' دقیقه' : '') : ''); }).join('، ') + (g[m].length > 25 ? ' …' : ''), 'small')); }); });
    if (!any) box.appendChild(P('در حال حاضر چیزی از جمع‌کنندهٔ زنده نرسیده است.', 'small muted'));
    box.appendChild(P('این شمارش فقط دارایی‌هایی است که برای قیمت لحظه‌ای منبع زنده دارند، نه همهٔ دارایی‌ها. «کهنه/قطع» یعنی آن منبع زنده جواب نمی‌دهد؛ تحلیل بر پایهٔ آخرین قیمت منتشرشده ادامه دارد ولی سیگنال جدید از آن دارایی صادر نمی‌شود.', 'small muted'));
    return box;
  }
  function heroEl(title, sub, f) { var S = Hub.live && Hub.live.status ? Hub.live.status() : null, sm = Hub.live && Hub.live.summary ? Hub.live.summary() : null, pills = [];
    pills.push(h('span', { class: 'pill ' + (f.tone === 'sev-good' ? 'ok' : f.tone === 'sev-warn' ? 'near' : 'est') }, [h('i', { class: 'dot' }), document.createTextNode(f.fa)]));
    if (S && S.connected && sm) { var b = sm.by || {}; pills.push(h('span', { class: 'pill live', title: 'جمع‌آوری‌کنندهٔ داده زنده وصل است' }, [h('i', { class: 'dot' }), document.createTextNode(fa(b.Live || 0, 0) + ' زنده')])); if (b.Delayed) pills.push(h('span', { class: 'pill delayed' }, [h('i', { class: 'dot' }), document.createTextNode(fa(b.Delayed, 0) + ' تأخیردار')])); if ((b.Stale || 0) + (b.Offline || 0)) pills.push(h('span', { class: 'pill stale' }, [h('i', { class: 'dot' }), document.createTextNode(fa((b.Stale || 0) + (b.Offline || 0), 0) + ' کهنه/قطع')])); }
    else pills.push(h('span', { class: 'pill est', title: 'برای قیمت زنده، hub-live را اجرا کنید' }, [h('i', { class: 'dot' }), document.createTextNode('داده زنده: وصل نیست')]));
    return h('section', { class: 'hero' }, [h('div', { class: 'hero-top' }, [h('div', null, [h('h1', { text: title }), h('div', { class: 'hero-sub', 'data-notr': '1', text: sub + ' · آخرین پردازش ' + when(f.at) })]), h('div', { class: 'oc-badges' }, pills)]), f.tone !== 'sev-good' ? h('p', { class: 'small', style: 'margin:10px 0 0', text: f.cause + (f.action ? ' · اقدام: ' + f.action : '') }) : null, (S && S.connected && sm) ? livePanel() : null]); }
  function segCtl(S, key, opts, ctx) { return h('div', { class: 'seg', role: 'tablist' }, opts.map(function (o) { return h('button', { type: 'button', class: (S[key] || opts[0][0]) === o[0] ? 'on' : '', text: o[1], onclick: function () { S[key] = o[0]; ctx.rerender(); } }); })); }
  function emptyState(title, why) { return h('div', { class: 'empty' }, [h('b', { text: title }), h('span', { text: why })]); }

  /* ================= 1 · the dashboard ================= */
  function dash(ctx) {
    
    var ov = UN.overview(), opps = UN.opps(), near = UN.near(), ms = UN.modelSummary(), al = UN.alerts(), all = UN.all();
    var secs = [], f0 = freshness(), lv = Hub.live && Hub.live.summary ? Hub.live.summary() : null, curF = all.filter(function (v) { return v.fc.M && v.fc.M.state === 'current'; }).length, trk = all.filter(function (v) { return v.tradable; }).length;
    var ok = lv && lv.connected ? ((lv.by.Live || 0) + (lv.by.Delayed || 0) + (lv.by.Closed || 0)) : 0, okp = lv && lv.n ? ok / lv.n * 100 : 0;
    var vis = [heroEl('داشبورد هوش بازار', fa(all.length, 0) + ' دارایی در ' + fa(ov.length, 0) + ' بازار', f0), search(ctx),
      h('div', { class: 'kcards' }, [kcard(0, 'فرصت معتبر', opps.length, near.length ? fa(near.length, 0) + ' دارایی نزدیک به فرصت' : 'فقط تأییدشده و فعال', opps.length ? 'good' : ''),
        kcard(1, 'پیش‌بینی جاری', curF, 'از ' + fa(trk, 0) + ' دارایی قابل‌معامله', '', ringEl(trk ? curF / trk * 100 : 0, 'var(--accent-2)')),
        kcard(2, 'سلامت داده زنده', lv && lv.connected ? fa(Math.round(okp), 0) + '٪' : '—', lv && lv.connected ? fa(ok, 0) + ' از ' + fa(lv.n, 0) + ' قیمت قابل‌استفاده' : 'جمع‌آوری‌کنندهٔ زنده وصل نیست', lv && lv.connected ? (okp >= 80 ? 'good' : okp >= 50 ? 'warn' : 'crit') : '', lv && lv.connected ? ringEl(okp, okp >= 80 ? 'var(--good)' : okp >= 50 ? 'var(--warn)' : 'var(--crit)') : null),
        kcard(3, 'مدل تأییدشده', ms.n.approved, 'آزمایشی: ' + fa(ms.n.trial, 0)), kcard(4, 'هشدار', al.length, al.length ? 'در جدول هشدارها' : 'هشداری نیست', al.length ? 'warn' : '')]),
      h('div', { class: 'sec-h' }, [h('h3', { text: 'بازارها' }), h('small', { text: 'جهت پیش‌بینی ۲۰ جلسه‌ای · رنگ به معنی خوب/بد نیست' })]), h('div', { class: 'heat' }, ov.map(heatTile)),
      h('div', { class: 'sec-h' }, [h('h3', { text: 'برترین فرصت‌ها' }), h('small', { text: opps.length ? 'روی کارت بزنید تا تحلیل کامل باز شود' : '' })]),
      opps.length ? h('div', { class: 'ocards' }, opps.slice(0, 6).map(function (v, i) { return oppCard(v, ctx, i); })) : emptyState('NO ACTION — اکنون فرصت معتبری نیست', f0.tone === 'sev-warn' ? f0.cause : 'هیچ دارایی همزمان این‌ها را ندارد: آزمون مستقل خودِ دارایی (Walk-Forward، برون‌نمونه، هزینهٔ دوبرابر)، شرط ورود، حد ضرر و داده‌ٔ تازه. تصمیم نهایی: عدم اقدام.')];
    if (near.length) { vis.push(h('div', { class: 'sec-h' }, [h('h3', { text: 'نزدیک به فرصت' }), h('small', { text: 'هنوز معتبر نیستند' })]), h('div', { class: 'ocards' }, near.slice(0, 4).map(function (x, i) { var v = x.v; return v.opp && ladder(v) ? oppCard(v, ctx, i) : null; }).filter(Boolean))); }
    // 1 market overview
    secs.push(ctx.panel('۱ · نمای کلی بازارها', [table(['بازار', 'دارایی', 'پیش‌بینی غالب (۲۰ جلسه)', 'فرصت معتبر', 'بدون پیش‌بینی جاری', 'آخرین داده'],
      ov.map(function (g) { return [g.fa, fa(g.n, 0), g.dom ? DIRFA[g.dom] + ' (' + fa(g.up, 0) + ' صعودی · ' + fa(g.down, 0) + ' نزولی · ' + fa(g.flat, 0) + ' خنثی)' : 'پیش‌بینی جاری ندارد', fa(g.nOpp, 0), fa(g.nofc, 0), g.last ? sh(g.last) : '—']; })),
      P('«پیش‌بینی غالب» جهت بیشتر دارایی‌های آن بازار است و دستور معامله نیست. پیش‌بینی منقضی‌شده جاری حساب نمی‌شود.', 'small muted')]));
    // 2 valid opportunities
    var top = opps.slice(0, 10), none;
    if (!top.length) { var f = freshness(); none = [P('در حال حاضر فرصت معاملاتی معتبری وجود ندارد.', 'h5'), P('علت: ' + (f.tone === 'sev-warn' ? f.cause : 'هیچ دارایی همزمان شرایط ورود، حد ضرر و نسبت سود به ریسک را ندارد؛ سیگنال ساختگی تولید نمی‌شود.') + (f.action ? ' اقدام: ' + f.action : ''))]; }
    secs.push(ctx.panel('۲ · برترین فرصت‌های معاملاتی (فقط معتبرها)', top.length ? [table(OPHEAD, top.map(function (v) { return oppRow(v, ctx); })), P('نمایش ' + fa(top.length, 0) + ' از ' + fa(opps.length, 0) + ' · همهٔ فیلترها در «فرصت‌های معاملاتی».', 'small muted')] : none));
    // 3 important forecasts (current, approved model, strongest edge) — with horizon and uncertainty
    var fcs = []; all.forEach(function (v) { if (v.model.M.state === 'approved' && v.fc.M && v.fc.M.state === 'current' && v.fc.M.dir && v.fc.M.dir !== 'flat') fcs.push(v); });
    fcs.sort(function (a, b) { return Math.abs(b.fc.M.pu - b.fc.M.pd) - Math.abs(a.fc.M.pu - a.fc.M.pd); });
    secs.push(ctx.panel('۳ · پیش‌بینی‌های مهم', fcs.length ? [table(['دارایی', 'بازار', 'جهت', 'افق', 'احتمال رشد / افت', 'محدودهٔ محتمل قیمت (۱۰٪–۹۰٪)', 'مدل', 'فرصت معاملاتی؟'],
      fcs.slice(0, 10).map(function (v) { var f = v.fc.M; return [aLink(v, ctx), UN.MKFA[v.market], dirTxt(f), '۲۰ جلسه', pc(f.pu) + ' / ' + pc(f.pd), f.band ? px(f.band[0]) + ' – ' + px(f.band[2]) : '—', trust(v.model.M, v), v.opp && v.opp.active ? 'بله — ' + v.opp.statusFa : 'خیر']; }))] :
      [P('پیش‌بینی جاری با مدل تأییدشده وجود ندارد (پیش‌بینی‌ها منقضی شده‌اند یا مدل تأییدشده‌ای برای آن‌ها نیست).')]));
    // 4 near an opportunity
    secs.push(ctx.panel('۴ · دارایی‌های نزدیک به فرصت', near.length ? [table(['دارایی', 'قیمت', 'وضعیت', 'محدودهٔ ورود', 'دلیل'], near.slice(0, 12).map(function (x) { var v = x.v, o = v.opp; return [aLink(v, ctx), px(o.px), chip(o.statusFa, OPPC[o.stage]), o.buy ? px(o.buy[0]) + ' – ' + px(o.buy[1]) : '—', x.why]; })),
      near.length > 12 ? P('نمایش ۱۲ از ' + fa(near.length, 0) + ' · فهرست کامل در «فرصت‌های معاملاتی» با فیلتر «در انتظار».', 'small muted') : null] : [P('دارایی نزدیک به فرصت وجود ندارد.')]));
    // 5 model status
    secs.push(ctx.panel('۵ · وضعیت مدل‌ها', [table(['شاخص', 'مقدار'], [['دارایی با مدل تأییدشده (۲۰ جلسه)', fa(ms.n.approved, 0)], ['دارایی با مدل آزمایشی', fa(ms.n.trial, 0)], ['دارایی بدون مدل معتبر', fa((ms.n.none || 0) + (ms.n.nodata || 0), 0)], ['پیش‌بینی منقضی‌شده', fa(ms.n.stale || 0, 0)],
      ['بازارهای دارای مدل تأییدشده', ms.with.join('، ') || '—'], ['بازارهای بدون مدل تأییدشده', ms.without.join('، ') || '—'], ['آخرین ارزیابی', ms.lastEval ? when(ms.lastEval) + (ms.lastNote ? ' — ' + ms.lastNote : '') : '—']]),
      P('«تأییدشده» یعنی مدل در آزمون پیش‌ثبت‌شده از نرخ پایه بهتر بود؛ تضمین عملکرد آینده نیست و با احتمال موفقیت یک معامله یکی نیست.', 'small muted')]));
    // 6 alerts
    secs.push(ctx.panel('۶ · هشدارها', al.length ? [table(['نوع', 'دارایی', 'شرح'], al.slice(0, 15).map(function (a) { return [({ new: 'فرصت جدید', near: 'نزدیک ورود', ended: 'خاتمه', model: 'تغییر مدل' })[a.t] || a.t, a.v ? aLink(a.v, ctx) : '—', a.t === 'new' ? 'فرصت معتبر تازه ثبت شد' : a.fa]; }))] : [P('هشدار تازه‌ای نیست.')]));
    var det = h('details', { class: 'details' }, [h('summary', { text: 'جزئیات جدولی (بازارها، فرصت‌ها، پیش‌بینی‌ها، مدل‌ها، هشدارها)' })].concat(secs));
    return ctx.group(vis.concat([det]));
  }

  /* ================= 2 · unified opportunities ================= */
  function oppsTab(ctx) {
    var S = ctx.S, all = UN.all().filter(function (v) { return v.tradable && v.opp; });
    var q = (S.q || '').trim(), mk = S.mk || 'all', act = S.act || 'all', dir = S.dir || 'all', hz = S.hz || 'all', st = S.st || 'valid', minRR = +S.minRR || 0, minC = +S.minC || 0, nr = S.nr || 'all';
    var rows = all.filter(function (v) { var o = v.opp;
      if (st === 'valid' ? !o.active : st === 'wait' ? !(o.stage === 'pre' || o.stage === 'watch') : st !== 'all' && o.stage !== st) return false;
      if (mk !== 'all' && v.market !== mk) return false; if (act !== 'all' && o.a9 !== act) return false; if (dir !== 'all' && (dir === 'up' ? o.side === 'sell' : o.side !== 'sell')) return false;
      if (hz !== 'all' && o.hzc !== hz) return false; if (minRR && !(o.rr >= minRR)) return false; if (minC && !(isF(o.conf) && (o.conf <= 1 ? o.conf * 100 : o.conf) >= minC)) return false;
      if (nr !== 'all' && o.near !== nr) return false; if (q && String(v.sym).indexOf(q) < 0) return false; return true; }).sort(function (a, b) { return C.cmp(a.opp.p, b.opp.p); });
    var inp = h('input', { class: 'f-text', type: 'search', placeholder: 'نماد…', value: S.q || '', 'aria-label': 'جست‌وجوی نماد' }); inp.addEventListener('change', function () { S.q = inp.value; ctx.rerender(); });
    var num = function (k, lab) { var i = h('input', { class: 'f-text', type: 'number', style: 'width:5.5rem', value: S[k] || '', 'aria-label': lab }); i.addEventListener('change', function () { S[k] = i.value; ctx.rerender(); }); return h('label', { class: 'small' }, [document.createTextNode(lab + ' '), i]); };
    var bar = h('div', { class: 'row-ctl', style: 'flex-wrap:wrap;gap:.5rem;align-items:center' }, [inp,
      sel(S, 'st', 'وضعیت', [['valid', 'معتبر (تأییدشده و فعال)'], ['wait', 'در انتظار'], ['ended', 'منقضی'], ['all', 'همه']], ctx), sel(S, 'mk', 'بازار', [['all', 'همه']].concat(UN.MKT), ctx),
      sel(S, 'act', 'اقدام', [['all', 'همه'], ['buy', 'خرید'], ['scale', 'خرید پله‌ای'], ['hold', 'نگهداری'], ['wait', 'انتظار'], ['reduce', 'کاهش'], ['tp', 'ذخیرهٔ سود'], ['sell', 'فروش'], ['close', 'بستن']], ctx),
      sel(S, 'dir', 'جهت', [['all', 'همه'], ['up', 'صعودی (خرید)'], ['down', 'نزولی (خروج)']], ctx), sel(S, 'hz', 'افق', [['all', 'همه'], ['S', 'کوتاه‌مدت'], ['M', 'میان‌مدت'], ['L', 'بلندمدت']], ctx),
      sel(S, 'nr', 'نزدیکی', [['all', 'همه'], ['floor', 'نزدیک کف احتمالی'], ['ceil', 'نزدیک سقف احتمالی']], ctx), num('minRR', 'حداقل سود به ریسک'), num('minC', 'حداقل اطمینان')]);
    var lim = 150;
    var view = S.view || 'cards', cap = 60, body;
    if (!rows.length) body = emptyState(st === 'valid' ? 'با این فیلترها فرصت معتبری نیست' : 'موردی با این فیلترها نیست', st === 'valid' ? 'وضعیت «در انتظار» را ببینید. ' + freshness().cause : 'فیلترها را باز کنید.');
    else if (view === 'cards') body = h('div', { class: 'ocards' }, rows.slice(0, cap).map(function (v, i) { return v.opp.buy || v.opp.stop ? oppCard(v, ctx, i) : null; }).filter(Boolean));
    if (view === 'cards' && rows.length > cap) body = h('div', null, [body, P('نمایش ' + fa(cap, 0) + ' کارت از ' + fa(rows.length, 0) + '؛ برای دیدن همه به نمای جدول بروید.', 'small muted')]);
    var viewBar = h('div', { class: 'sec-h', style: 'margin-top:4px' }, [h('h3', { text: fa(rows.length, 0) + ' فرصت' }), segCtl(S, 'view', [['cards', 'کارت'], ['table', 'جدول']], ctx)]);
    if (view === 'cards') return ctx.group([heroEl('فرصت‌های معاملاتی', 'همهٔ بازارها در یک قالب استاندارد', freshness()), ctx.panel('فیلترها', [bar]), viewBar, body, P('اطمینان مدل با احتمال موفقیت معامله یکی نیست. هر کارت از همان حکم مرکزی دارایی می‌آید.', 'small muted')]);
    return ctx.group([heroEl('فرصت‌های معاملاتی', 'همهٔ بازارها در یک قالب استاندارد', freshness()), viewBar, ctx.panel('فرصت‌های معاملاتی یکپارچه', [bar, rows.length ? table(OPHEAD, rows.slice(0, lim).map(function (v) { return oppRow(v, ctx); }), function (i) { openAsset(rows[i].key); }) :
      P(st === 'valid' ? 'با این فیلترها فرصت معتبری وجود ندارد. وضعیت «در انتظار» را ببینید یا ' + freshness().cause : 'موردی با این فیلترها نیست.'),
      rows.length > lim ? P('نمایش ' + fa(lim, 0) + ' از ' + fa(rows.length, 0) + '؛ با فیلتر محدود کنید.', 'small muted') : P(fa(rows.length, 0) + ' مورد · فیلترها فقط نمایش را محدود می‌کنند و در این دستگاه ذخیره می‌شوند.', 'small muted'),
      P('اطمینان مدل با احتمال موفقیت معامله یکی نیست. هر ردیف از همان حکم مرکزی دارایی می‌آید؛ برای جزئیات روی ردیف بزنید.', 'small muted')])]);
  }

  /* ================= 3 · one asset page ================= */
  function chartOf(v) {
    var f = v.fc.M || v.fc.S || v.fc.L, N = Hub.ammimlive.nowRO(), o = N && N.by[v.key], F = o && Hub.ammimlive.family(o.fam), a = F && F.A.filter(function (x) { return x.key === v.key; })[0];
    if (!a || !a.c || !a.c.length) return P('نمودار: تاریخچهٔ قیمت این دارایی روی این دستگاه نیست.', 'small muted');
    var n = Math.min(160, a.c.length), hc = a.c.slice(-n), W = 720, Hh = 220, pad = 8, lo = Math.min.apply(null, hc), hi = Math.max.apply(null, hc);
    (f ? [f.band, f.range] : []).forEach(function (r) { (r || []).forEach(function (x) { if (isF(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }); }); var ext = 40, tot = n + ext;
    var X = function (i) { return pad + (W - 2 * pad) * i / (tot - 1); }, Y = function (x) { return pad + (Hh - 2 * pad) * (1 - (x - lo) / (hi - lo || 1)); };
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh); svg.setAttribute('class', 'fc-chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'تاریخچهٔ قیمت و محدودهٔ پیش‌بینی');
    var el = function (t, at) { var e = document.createElementNS(NS, t); Object.keys(at).forEach(function (k) { e.setAttribute(k, at[k]); }); svg.appendChild(e); return e; };
    if (f && f.band && f.state === 'current') el('polygon', { points: [X(n - 1) + ',' + Y(hc[n - 1]), X(n - 1 + Math.min(ext, f.h)) + ',' + Y(f.band[2]), X(n - 1 + Math.min(ext, f.h)) + ',' + Y(f.band[0])].join(' '), class: 'fc-band' });
    var d = 'M'; hc.forEach(function (x, i) { d += (i ? 'L' : '') + X(i).toFixed(1) + ',' + Y(x).toFixed(1); }); el('path', { d: d + 'L' + X(n - 1).toFixed(1) + ',' + (Hh - pad) + 'L' + X(0).toFixed(1) + ',' + (Hh - pad) + 'Z', class: 'fc-area' }); el('path', { d: d, class: 'fc-hist' });
    [[hi, pad + 9], [lo, Hh - pad - 3]].forEach(function (q) { var t = el('text', { x: W - pad - 2, y: q[1], class: 'fc-ax', 'text-anchor': 'end' }); t.textContent = px(q[0]); });
    var lx = X(n - 1), ly = Y(hc[n - 1]); el('circle', { cx: lx, cy: ly, r: 4, class: 'fc-dot' });
    var cross = el('line', { x1: 0, x2: 0, y1: pad, y2: Hh - pad, class: 'fc-cross', style: 'display:none' }), tip = el('text', { x: pad + 2, y: pad + 9, class: 'fc-ax', style: 'display:none' });
    svg.addEventListener('mousemove', function (e) { var r = svg.getBoundingClientRect(), i = Math.round((e.clientX - r.left) / r.width * (W) - pad) / (W - 2 * pad) * (tot - 1); i = Math.max(0, Math.min(n - 1, Math.round(i))); cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.style.display = ''; tip.style.display = ''; tip.textContent = px(hc[i]) + ' · ' + fa(n - 1 - i, 0) + ' جلسه قبل'; });
    svg.addEventListener('mouseleave', function () { cross.style.display = 'none'; tip.style.display = 'none'; });
    var o2 = v.opp; if (o2 && o2.buy) { el('line', { x1: pad, x2: W - pad, y1: Y(o2.buy[0]), y2: Y(o2.buy[0]), class: 'fc-mid' }); el('line', { x1: pad, x2: W - pad, y1: Y(o2.buy[1]), y2: Y(o2.buy[1]), class: 'fc-mid' }); }
    return h('div', { class: 'fc-wrap' }, [svg, P('خط پررنگ: قیمت تاریخی' + (f && f.band && f.state === 'current' ? ' · سایه: محدودهٔ ۱۰٪ تا ۹۰٪ پیش‌بینی' : '') + (o2 && o2.buy ? ' · خط‌های افقی: محدودهٔ ورود' : '') + '.', 'small muted')]);
  }
  function assetTab(ctx) {
    var S = ctx.S, all = UN.all().filter(function (v) { return v.sym; }); if (!all.length) return ctx.panel('تحلیل دارایی', [P('هنوز دارایی‌ای روی این دستگاه نیست؛ در «مدیریت داده» یک بار «به‌روزرسانی همه» را بزنید.')]);
    var v = all.filter(function (x) { return x.key === S.pick; })[0] || all.filter(function (x) { return x.opp && x.opp.active; })[0] || all[0]; S.pick = v.key;
    var pick = sel(S, 'pick', 'دارایی', all.slice().sort(function (a, b) { return String(a.sym).localeCompare(String(b.sym), 'fa'); }).slice(0, 3000).map(function (x) { return [x.key, x.sym + ' · ' + (UN.MKFA[x.market] || '')]; }), ctx);
    var st = v.status, o = v.opp, ev = []; var f = v.fc.M || v.fc.S || v.fc.L;
    var cur = h('div', { class: 'panel' }, [h('h4', { text: '۱ · وضعیت فعلی' }), table(['مورد', 'مقدار'], [['دارایی', v.sym + ' · ' + (UN.MKFA[v.market] || '') + ' · ' + v.aid], ['آخرین قیمت', px(v.px != null ? v.px : f && f.px)]].concat(liveRows(v), [['وضعیت', st.fa], ['علت', st.cause], ['اقدام لازم', st.action || '—'], ['آخرین پردازش', when(st.at)]]))]);
    var Dt = UN.datesInfo(), cv = v.cov, fcNone = !v.fc.S && !v.fc.M && !v.fc.L;
    var cov = h('div', { class: 'panel' }, [h('h4', { text: 'پوشش داده و تاریخ‌ها' }), table(['مورد', 'مقدار'], [['تعداد جلسات معاملاتی', cv.n != null ? fa(cv.n, 0) : '—'], ['از تاریخ تا تاریخ', cv.first ? sh(cv.first) + ' تا ' + sh(cv.last) : (cv.last ? 'تا ' + sh(cv.last) : '—')], ['شکاف‌های بیش از ۱۰ روز', cv.gaps != null ? fa(cv.gaps, 0) : '—'], ['حداقل لازم', fa(UN.NEED.feat, 0) + ' جلسه برای ویژگی‌ها · ' + fa(UN.NEED.ext, 0) + ' برای پیش‌بینی با مدل گروه · ' + fa(UN.NEED.panel, 0) + ' برای عضویت در پنل اعتبارسنجی'], ['وضعیت پوشش', cv.fa || '—'], ['اقدام', cv.action || '—']]),
      Dt ? table(['تاریخ', 'مقدار'], [['آخرین جلسهٔ داده (پیش‌بینی‌ها)', sh(Dt.lastData)], ['پایان دورهٔ آزمون مدل', sh(Dt.testTo)], ['زمان برازش/انتشار مدل', Dt.fitAt ? new Date(Dt.fitAt).toLocaleDateString('fa-IR') : '—'], ['زمان محاسبهٔ پیش‌بینی', Dt.forecastAt ? new Date(Dt.forecastAt).toLocaleString('fa-IR') : '—']]) : null, Dt && Dt.warn ? P(Dt.warn, 'small') : null]);
    var fcp = h('div', { class: 'panel' }, [h('h4', { text: '۲ · پیش‌بینی (جهت و محدودهٔ محتمل — نه دستور معامله)' }), table(['افق', 'جهت', 'رشد / افت', 'نزولی ۱۰٪ · پایه · صعودی ۹۰٪', 'کف – سقف محتمل', 'تا تاریخ', 'مدل'],
      UN.HZ.map(function (z) { var x = v.fc[z[0]]; return x ? [z[2] + ' (' + fa(x.h, 0) + ' جلسه)', dirTxt(x), pc(x.pu) + ' / ' + pc(x.pd), x.band ? px(x.band[0]) + ' · ' + px(x.band[1]) + ' · ' + px(x.band[2]) : '—', x.range ? px(x.range[0]) + ' / ' + px(x.range[1]) : '—', x.end ? sh(x.end) : '—', trust(v.model[z[0]], v)] : [z[2], COVSH[v.cov.code] || 'پیش‌بینی ندارد', '—', '—', '—', '—', trust(v.model[z[0]], v)]; }))]);
    var opp = h('div', { class: 'panel' }, [h('h4', { text: '۳ · فرصت معاملاتی' }), o && o.active ? table(OPHEAD, [oppRow(v, ctx)]) : P(o ? 'فرصت فعالی نیست (وضعیت: ' + o.statusFa + '). ' + (o.why || '') : 'فرصت معاملاتی وجود ندارد — ' + st.cause), P(v.verdict.fa, 'small'), v.src ? P('منبع فرصت: ' + v.src.engine + ' — ' + v.src.backing + '. این فرصت از موتور ساختار قیمت می‌آید و به پیش‌بینی افق‌ها وابسته نیست' + (fcNone ? '؛ پیش‌بینی افق‌ها برای این دارایی ندارد: ' + cv.fa : '') + '.', 'small muted') : null]);
    var why = h('div', { class: 'panel' }, [h('h4', { text: '۴ · دلیل و تحلیل' }), P(o && o.why ? o.why : st.cause), C.trendFa ? P(C.trendFa(C.trend(v.key)) , 'small muted') : null]);
    var m = v.model.M, mv = h('div', { class: 'panel' }, [h('h4', { text: '۵ · اعتبار مدل' }), table(['مورد', 'مقدار'], [['وضعیت مدل (۲۰ جلسه)', TRUST[m.state] ? TRUST[m.state][0] : '—'], ['مدل منتخب', m.sel || (m.state === 'none' ? 'هیچ مدلی از نرخ پایه بهتر نبود' : '—')], ['خطای تاریخی (مهارت نسبت به نرخ پایه)', isF(m.skill) ? pc(m.skill, 1) : '—'], ['دورهٔ آزمون دست‌نخورده', m.oos ? sh(m.oos.from) + ' تا ' + sh(m.oos.to) : '—'], ['مدل جایگزین', m.alt ? m.alt.fa + ' (' + m.alt.st + ')' : '—']]),
      P('عملکرد خوب در گذشته تضمین آینده نیست؛ اطمینان مدل برابر احتمال موفقیت معامله نیست.', 'small muted')]);
    var ch = h('div', { class: 'panel' }, [h('h4', { text: '۶ · نمودار' }), chartOf(v)]);
    var led = C.ledger(v.aid), hist = h('div', { class: 'panel' }, [h('h4', { text: '۷ · تاریخچهٔ تصمیم' }), led && led.length ? table(['نسخه', 'زمان', 'قیمت', 'تغییر'], led.slice(-8).reverse().map(function (x) { return [fa(x.v, 0), when(x.at), px(x.px), x.c && x.c.act || '—']; })) : P('تغییری ثبت نشده است.')]);
    var tech = h('details', { class: 'panel' }, [h('summary', { text: 'جزئیات فنی' }), P('کلید: ' + v.key + ' · شناسه: ' + v.aid + ' · نسخهٔ حکم: ' + (o && o.p && o.p.ver || '—') + ' · نسخهٔ مدل: ' + (f && f.ver || '—') + ' · کلاس: ' + (v.cls || '—'), 'small muted')]);
    var L0 = v.live, fx = v.fc.M || v.fc.S || v.fc.L, shown = L0 ? L0.px : (v.px != null ? v.px : fx && fx.px), facts = [['منبع قیمت', L0 ? L0.source + ' · ' + ((BASISFA[L0.basis]) || L0.basis || '') : 'آخرین انتشار Hub'], ['زمان آخرین معامله', L0 ? when(L0.ts) + (L0.tsApprox ? ' (تقریبی)' : '') : '—'], ['تأخیر', L0 && L0.delay != null ? fa(Math.round(L0.delay / 1000), 0) + ' ثانیه' : '—'], ['کیفیت داده', L0 ? fa(Math.round((L0.quality || 0) * 100), 0) + '٪' : '—'], ['وضعیت تصمیم', st.fa]];
    var ahero = h('section', { class: 'hero' }, [h('div', { class: 'ahero' }, [h('div', null, [h('h1', { 'data-notr': '1', text: v.sym }), h('div', { class: 'hero-sub', text: (v.name && v.name !== v.sym ? v.name + ' · ' : '') + (UN.MKFA[v.market] || '') }), h('div', { class: 'oc-badges', style: 'margin-top:10px' }, [livePill(v), o && o.active ? h('span', { class: 'tag act' }, [document.createTextNode((o.side === 'sell' ? '▼ ' : '▲ ') + o.a9Fa)]) : h('span', { class: 'tag', text: 'بدون فرصت فعال' }), trust(v.model.M, v)])]), h('div', { class: 'big', 'data-notr': '1', text: px(shown) })]),
      h('div', { class: 'facts', style: 'margin-top:14px' }, facts.map(function (x, i) { return h('div', { class: 'fact' + (L0 && L0.block && i === 0 ? ' bad' : '') }, [h('small', { text: x[0] }), h('b', { 'data-notr': '1', text: x[1] })]); })),
      L0 && L0.block ? h('p', { class: 'small', style: 'margin:10px 0 0;color:var(--crit)', text: '⛔ ' + L0.block + ' — فرصت جدید از این دارایی صادر نمی‌شود.' }) : null, o && (o.buy || o.stop) && ladder(v) ? h('div', { style: 'margin-top:14px;max-width:760px' }, [ladder(v)]) : null]);
    return ctx.group([ahero, h('div', { class: 'row-ctl', style: 'gap:.5rem;flex-wrap:wrap' }, [pick, search(ctx)]), cur, fcp, cov, opp, why, mv, ch, hist, tech]);
  }

  /* ================= 4 · model center ================= */
  function modelTab1(ctx) {
    var ms = UN.modelSummary(), rows = [];
    UN.MKT.forEach(function (m) { UN.HZ.forEach(function (z) { var vs = UN.all().filter(function (v) { return v.market === m[0] && v.fc[z[0]]; }); if (!vs.length) return; var c = { approved: 0, trial: 0, none: 0, stale: 0 }; vs.forEach(function (v) { c[v.model[z[0]].state] = (c[v.model[z[0]].state] || 0) + 1; });
      var sels = {}; vs.forEach(function (v) { var s = v.model[z[0]].sel; if (s && v.model[z[0]].state === 'approved') sels[s] = (sels[s] || 0) + 1; }); var top = Object.keys(sels).sort(function (a, b) { return sels[b] - sels[a]; })[0];
      var sk = vs.map(function (v) { return v.model[z[0]].skill; }).filter(isF).sort(function (a, b) { return a - b; });
      rows.push([m[1], z[2], c.approved ? chip('مدل تأییدشده', 'sev-good') : c.trial ? chip('فقط آزمایشی', 'sev-warn') : chip('مدل معتبر ندارد', 'sev-info'), top || '—', fa(c.approved, 0) + ' / ' + fa(c.trial, 0) + ' / ' + fa(c.none + (c.stale || 0), 0), sk.length ? pc(sk[Math.floor(sk.length / 2)], 1) : '—']); }); });
    return ctx.group([ctx.panel('سطح ۱ · نتیجهٔ نهایی: کدام مدل برای کدام بازار و افق', [table(['بازار', 'افق', 'وضعیت', 'مدل غالب', 'تأییدشده / آزمایشی / بدون مدل', 'میانهٔ خطای تاریخی (مهارت)'], rows),
      P('قاعده: مدل ساده‌تر و پایدارتر ترجیح دارد؛ هیچ مدلی به‌زور بر نرخ پایه ترجیح داده نمی‌شود. «مدل معتبر ندارد» پاسخ مجاز است. آخرین ارزیابی: ' + (ms.lastEval ? when(ms.lastEval) : '—') + '.', 'small muted')])]);
  }
  function modelTab2(ctx) {
    var S = ctx.S, all = UN.all().filter(function (v) { return v.fc.M || v.fc.S || v.fc.L; }); var q = (S.mq || '').trim();
    var inp = h('input', { class: 'f-text', type: 'search', placeholder: 'نماد…', value: S.mq || '' }); inp.addEventListener('change', function () { S.mq = inp.value; ctx.rerender(); });
    var rows = all.filter(function (v) { return !q || String(v.sym).indexOf(q) >= 0; }).slice(0, 120).map(function (v) { var m = v.model; return [aLink(v, ctx), UN.MKFA[v.market], trust(m.S, v), trust(m.M, v), trust(m.L, v), m.M.sel || '—', m.M.ml && m.M.ml.fa ? m.M.ml.fa + ' (' + m.M.ml.st + ')' : '—']; });
    return ctx.panel('سطح ۲ · مقایسهٔ مدل‌ها برای هر دارایی', [inp, table(['دارایی', 'بازار', 'کوتاه‌مدت', 'میان‌مدت', 'بلندمدت', 'مدل منتخب (۲۰ جلسه)', 'آزمایشگاه مدل‌ها'], rows)]);
  }
  function modelTab3(ctx) {
    var lk = function (id, t, d) { var u = (root.HUB_APP ? '' : 'desk.html') + '#' + id; return h('div', { class: 'panel' }, [h('h4', { text: t }), P(d), h('a', { class: 'btn', href: u, text: 'باز کردن' })]); };
    return ctx.group([lk('model-lab', 'آزمایشگاه مدل‌ها', 'مقایسهٔ walk-forward مدل‌های آماری، قاعده‌ای، یادگیری ماشین و ترکیبی برای هر دارایی و افق.'), lk('ammim', 'AMMIM — مدل اختصاصی هوشمند بازار', 'خانواده‌ها، لایه‌های ویژگی، شش هدف پیش‌بینی، پارامترها و تحلیل خطا.'),
      lk('research', 'موتور تحقیق و انتخاب مدل', 'آزمون‌های H1–H10، درجهٔ شواهد، دفتر پیش‌بینی‌ها، بایاس بازماندگی و اعتبارسنجی آماری.')]);
  }

  /* the pages follow the data: when a snapshot arrives (sync, update, refresh) the visible page re-renders once, debounced */
  var LAST = null, RT = null, LSIG = null;
  /* background redraws (live tick, new central decision, a store write from another page) go through U.whenIdle: they never replace the page
     while the person is typing (2026-12-08 — the cause of the «entry resets before I finish» bug), and never redraw a tool that is closed */
  function bgRedraw() { var c = LAST; if (!c || c.mounted === false) return; U.whenIdle('market', function () { if (LAST === c && c.mounted !== false) c.rerender(); }); }
  try { setInterval(function () { try { if (LAST && LAST.mounted !== false && !document.hidden) { var g = UN.sig(); if (LSIG !== null && g !== LSIG) { LSIG = g; bgRedraw(); } } } catch (e) { /* ignore */ } }, 2500); } catch (e) { /* ignore */ }
  try { document.addEventListener('hub:store', function (ev) { var k = ev && ev.detail && ev.detail.k; if (!LAST || !k || !/^hub\.(central|ammimnow|ammim|modellab|research|livepx)\./.test(k)) return;
    clearTimeout(RT); RT = setTimeout(function () { try { bgRedraw(); } catch (e) { /* ignore */ } }, 1500); }); } catch (e) { /* ignore */ }

  /* ================= 5 · live data monitor (D43) ================= */
  var MON = { d: null, at: 0, err: null, busy: false };
  function liveTab(ctx) {
    var S = Hub.live && Hub.live.status ? Hub.live.status() : { connected: false }, box = h('div', null, []);
    function draw() {
      var m = MON.d, secs = [];
      if (!S.connected || !m) {
        box.replaceChildren(ctx.panel('وضعیت اتصال', [h('p', { class: 'note' }, [S.connected ? 'در حال دریافت وضعیت از جمع‌آوری‌کننده…' : 'جمع‌آوری‌کنندهٔ داده زنده (hub-live) وصل نیست. برنامه مانند قبل با آخرین انتشار کار می‌کند و هیچ قیمتی «زنده» نمایش داده نمی‌شود. برای اجرا: پوشهٔ hub-live → node main.js (راهنما در README). آدرس فعلی: ' + (S.base || '—') + (S.error ? ' · خطا: ' + S.error : '')])])); return;
      }
      var B = m.assets.byStatus || {};
      secs.push(h('div', { class: 'kcards' }, [kcard(0, 'دارایی ردیابی‌شده', m.assets.tracked || 0, 'کل', ''), kcard(1, 'زنده', B.Live || 0, 'قیمت تازه', 'good'), kcard(2, 'تأخیردار', B.Delayed || 0, 'با تأخیر مجاز', (B.Delayed || 0) ? 'warn' : ''), kcard(3, 'کهنه / قطع', (B.Stale || 0) + (B.Offline || 0), 'مسدودکنندهٔ فرصت', ((B.Stale || 0) + (B.Offline || 0)) ? 'bad' : '')]));
      secs.push(ctx.panel('خلاصهٔ پوشش', [table(['شاخص', 'مقدار'], [['بازار بسته (آخرین معامله)', fa(B.Closed || 0, 0)], ['کهنه', fa(B.Stale || 0, 0)], ['قطع', fa(B.Offline || 0, 0)], ['بدون داده زنده', fa(m.assets.withoutLive, 0)], ['روی منبع جایگزین', fa((m.assets.onBackup || []).length, 0)], ['اختلاف بین منابع', fa((m.assets.conflicts || []).length, 0)], ['وضعیت بازار ایران', m.market && m.market.state ? String(m.market.state) : 'نامشخص']])]));
      if (m.alerts && m.alerts.length) secs.push(ctx.panel('هشدارهای داده', [table(['نوع', 'شرح'], m.alerts.map(function (a) { return [a.t, a.text]; }))]));
      secs.push(ctx.panel('منابع', [table(['منبع', 'وضعیت', 'آخرین دریافت موفق', 'تأخیر پاسخ', 'خطای پیاپی', 'امتیاز کیفیت', 'رکورد', 'ردشده', 'نوع/تأخیر اسمی'], (m.sources || []).map(function (x) { return [x.name, ({ up: 'فعال', down: 'قطع', unknown: 'نامشخص', degraded: 'ناپایدار' })[x.state] || x.state, x.ageSec == null ? '—' : fa(x.ageSec, 0) + ' ثانیه پیش', x.latencyMs == null ? '—' : fa(x.latencyMs, 0) + ' میلی‌ثانیه', fa(x.fails, 0) + (x.lastErr ? ' · ' + x.lastErr : ''), x.score, fa(x.records, 0), fa(x.rejected, 0), ({ live: 'زنده', delayed: 'با تأخیر' })[x.nominal] || x.nominal]; }))]));
      secs.push(h('details', { class: 'panel' }, [h('summary', { text: 'راستی‌آزمایی و مجوز هر منبع' }), table(['منبع', 'راستی‌آزمایی', 'مجوز'], (m.sources || []).map(function (x) { return [x.name, h('span', { 'data-notr': '1', text: x.verified || '—' }), h('span', { 'data-notr': '1', text: x.license || '—' })]; }))]));
      if ((m.assets.withoutLiveList || []).length) secs.push(ctx.panel('دارایی‌های بدون داده زنده (نمونه)', [h('p', { class: 'note' }, [m.assets.withoutLiveList.join('، ')])]));
      if ((m.assets.conflicts || []).length) secs.push(ctx.panel('اختلاف قیمت بین منابع', [table(['دارایی', 'اختلاف', 'منبع مقابل'], m.assets.conflicts.map(function (c) { return [c.asset, fa((c.diff || 0) * 100, 2) + '٪', c.source]; }))]));
      box.replaceChildren.apply(box, secs.map(function (x) { return x; }));
    }
    function pull() { if (MON.busy || !(Hub.live && Hub.live.monitor)) return; MON.busy = true; Hub.live.monitor().then(function (j) { MON.d = j; MON.at = Date.now(); MON.err = null; }).catch(function (e) { MON.err = String(e && e.message || e); MON.d = null; }).then(function () { MON.busy = false; try { if (document.body.contains(box)) draw(); } catch (e) { /* ignore */ } }); }
    draw(); pull();
    var iv = setInterval(function () { if (!document.body.contains(box)) { clearInterval(iv); return; } S = Hub.live.status(); pull(); }, 5000);
    return box;
  }
  /* ---------- directive 46: «سرمایه‌گذاری‌های من» — one list of positions (the trading engine's E.positions), judged by the SAME central decision ---------- */
  var MYK = 'hub.myinvest.v1', ESK = 'hub.tradingEngine.v1'; var MIDRAFT = {};   /* the entry form's typed, not yet saved values */
  function esGet() { var S = U.store.get(ESK, null) || {}; S.e = S.e || {}; if (!Array.isArray(S.e.positions)) S.e.positions = []; return S; }
  function esSave(S) { try { return U.store.set(ESK, S) !== false; } catch (e) { console.error(e); return false; } }
  function myGet() { var m = U.store.get(MYK, null) || {}; m.log = m.log || []; m.last = m.last || {}; return m; }
  function jnow() { var J = Hub.jalali; try { return J && J.jstr ? J.jstr(Math.floor(Date.now() / 864e5) + 2440588) : ''; } catch (e) { return ''; } }
  var REC = { HOLD: 'نگهداری (HOLD)', SELL: 'فروش (SELL)', REDUCE: 'کاهش (REDUCE)', ADD: 'افزودن (ADD)', NA: 'عدم اقدام (NO ACTION)' };
  var RECC = { HOLD: 'sev-info', SELL: 'sev-crit', REDUCE: 'sev-warn', ADD: 'sev-good', NA: 'sev-info' };
  function posRows() { var S = esGet(); return S.e.positions.filter(function (p) { return p.asset; }).map(UN.position); }
  /* every change of recommendation is written once to a permanent log (for later comparison with outcomes) */
  function logChanges(rows) { var M = myGet(), ch = false; rows.forEach(function (o) { if (!o.key) return; var id = o.key + '|' + (o.p.date || '') + '|' + (o.p.entry || ''), was = M.last[id]; if (was !== o.rec) { M.log.push({ at: Date.now(), id: id, key: o.key, sym: o.v && o.v.sym, from: was || null, to: o.rec, why: String(o.why || '').slice(0, 240), px: o.px }); M.last[id] = o.rec; ch = true; } }); if (ch) { M.log = M.log.slice(-1000); try { U.store.set(MYK, M); } catch (e) { /* full */ } } return M; }
  function addPos(v, price, qty, fees, date, stop, tp1) { var S = esGet(), r = C.get() && C.get().by ? C.get().by[v.key] : null, L = r && r.lv || {};
    S.e.positions.push({ asset: v.sym, key: v.key, date: date || jnow(), entry: price, qty: qty || null, fees: fees || 0, stop: isF(stop) ? stop : (isF(L.stop) ? Math.round(L.stop) : null), tp1: isF(tp1) ? tp1 : (L.tp && isF(L.tp[0]) ? Math.round(L.tp[0]) : null), partial: false }); return esSave(S); }
  Hub.myinvest = { addFromOpp: function (v) { var o = v.opp, b = o && o.buy ? (o.buy[0] + o.buy[1]) / 2 : (o && o.px); addPos(v, Math.round(b), null, 0, jnow(), o && isF(o.stop) ? Math.round(o.stop) : null, o && o.tp && isF(o.tp[0]) ? Math.round(o.tp[0]) : null); }, rows: posRows, REC: REC };
  function myInvestTab(ctx) {
    var box = h('div', { class: 'stack' });
    /* the typed values live in MIDRAFT (module memory), not only in the DOM: any redraw of this page — the person's own (after a delete) or a
       background one — gives them back, and only a successful «ثبت موقعیت» clears them (2026-12-08). Persian/Arabic digits and separators via U.parseNum. */
    function num(id) { var v = U.parseNum(MIDRAFT[id] != null ? MIDRAFT[id] : (document.getElementById(id) || {}).value); return isFinite(v) ? v : NaN; }
    function form() { var all = UN.all().filter(function (x) { return x.tradable; }), dl = h('datalist', { id: 'mi-dl' }, all.slice(0, 3000).map(function (x) { return h('option', { value: x.sym, label: x.name }); }));
      var keep = function (el) { el.value = MIDRAFT[el.id] || ''; el.addEventListener('input', function () { MIDRAFT[el.id] = el.value; }); return el; };
      var f = function (id, ph, w) { return keep(h('input', { id: id, class: 'fld', placeholder: ph, style: 'width:' + (w || 130) + 'px', autocomplete: 'off', inputmode: id === 'mi-d' ? 'text' : 'decimal' })); };
      var msg = h('span', { class: 'small', role: 'status', 'aria-live': 'polite' });
      var say = function (t, bad) { msg.textContent = t; msg.className = 'small ' + (bad ? 'crit-t' : 'good-t'); };
      return h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, [dl, keep(h('input', { id: 'mi-s', class: 'fld', list: 'mi-dl', placeholder: 'نماد', style: 'width:140px', autocomplete: 'off' })), f('mi-d', 'تاریخ خرید ' + jnow()), f('mi-p', 'قیمت خرید'), f('mi-q', 'تعداد'), f('mi-f', 'هزینه‌ها (ریال)'),
        h('button', { class: 'btn', type: 'button', text: 'ثبت موقعیت', onclick: function () { var s = String(MIDRAFT['mi-s'] || '').trim(), v = UN.all().filter(function (x) { return x.sym === s || x.name === s; })[0], pr = num('mi-p'), q = num('mi-q'), fe = num('mi-f');
          if (!s) { say('نماد را وارد کنید.', 1); return; } if (!v) { say('نماد «' + s + '» در سامانه پیدا نشد؛ مقادیر واردشده حفظ شد.', 1); return; } if (!(pr > 0)) { say('قیمت خرید باید عددی بزرگ‌تر از صفر باشد.', 1); return; }
          if (MIDRAFT['mi-q'] && !(q > 0)) { say('تعداد معتبر نیست.', 1); return; } if (MIDRAFT['mi-f'] && !(fe >= 0)) { say('هزینه‌ها معتبر نیست.', 1); return; }
          var ok = addPos(v, pr, q > 0 ? q : null, fe > 0 ? fe : 0, String(MIDRAFT['mi-d'] || '').trim() || jnow());
          if (!ok) { say('ذخیره نشد (فضای ذخیره‌سازی مرورگر پر یا در دسترس نیست). مقادیر حفظ شد؛ از پشتیبان‌گیری استفاده کنید.', 1); return; }
          MIDRAFT = {}; draw(); U.toast('موقعیت ' + v.sym + ' ثبت شد.', 'good'); } }), msg]); }
    function draw() { var rows = posRows(), M = logChanges(rows), S = esGet();
      var tr = rows.map(function (o, i) { var p = o.p, en = +p.entry, q = +p.qty || 0, fees = +p.fees || 0, pl = isF(o.px) && en > 0 ? o.px / en - 1 : NaN, plA = q && isF(o.px) ? q * (o.px - en) - fees : NaN, warn = [];
        if (isF(o.px) && isF(o.stop) && o.px > 0 && (o.px - o.stop) / o.px < 0.03) warn.push('نزدیک حد ضرر'); if (isF(o.px) && o.tp && isF(o.tp[0]) && (o.tp[0] - o.px) / o.px < 0.03 && o.tp[0] >= o.px) warn.push('نزدیک هدف ۱');
        return [h('b', { 'data-notr': '1', text: p.asset }), px(en), px(o.px), q ? fa(q, 0) : '—', isF(plA) ? fa(plA, 0) : '—', pc(pl, 1), isF(o.stop) ? px(o.stop) : '—', (o.tp || []).map(function (x) { return px(x); }).join(' / ') || '—', chip(REC[o.rec], RECC[o.rec]), h('span', { class: 'small', text: String(o.why || '').slice(0, 160) + (warn.length ? ' ⚠ ' + warn.join('، ') : '') }),
          h('button', { class: 'btn ghost', type: 'button', text: 'حذف', onclick: function () { var s2 = esGet(), k = s2.e.positions.indexOf(p); var kk = s2.e.positions.findIndex(function (z) { return z.asset === p.asset && z.date === p.date && z.entry === p.entry; }); if (kk >= 0) { s2.e.positions.splice(kk, 1); esSave(s2); draw(); } } })]; });
      var lg = M.log.slice(-40).reverse().map(function (l) { return [when(l.at), l.sym || l.key, l.from ? REC[l.from] : 'ثبت اولیه', REC[l.to], px(l.px), String(l.why || '').slice(0, 120)]; });
      box.replaceChildren(ctx.panel('ثبت موقعیت جدید', [P('از صفحهٔ «فرصت‌های معاملاتی» هم می‌توانید یک فرصت را با یک کلیک اضافه کنید. حد ضرر و هدف اولیه از تصمیم مرکزی گرفته می‌شود. هزینه‌ها شامل کارمزد/مالیات خرید است.'), form()]),
        ctx.panel('موقعیت‌های من', [tr.length ? table(['نماد', 'قیمت خرید', 'قیمت فعلی', 'تعداد', 'سود/زیان خالص (ریال)', 'بازده', 'حد ضرر فعلی', 'اهداف', 'توصیهٔ سامانه', 'دلیل اصلی / هشدار', ''], tr) : emptyState('موقعیتی ثبت نشده', 'نماد، تاریخ، قیمت، تعداد و هزینه را وارد کنید تا سامانه به‌طور مداوم HOLD / SELL / REDUCE / ADD را با حد ضرر و هدف به‌روز نشان دهد.')]),
        ctx.panel('سابقهٔ تغییر توصیه‌ها (برای سنجش بعدی با نتیجهٔ واقعی)', [lg.length ? table(['زمان', 'نماد', 'از', 'به', 'قیمت', 'دلیل'], lg) : P('هنوز تغییری ثبت نشده است.')])); }
    draw(); return box; }
  /* directive 46 · 4: past decisions against the real outcome (Hub.scorecard) */
  function scoreTab(ctx) {
    var SC = Hub.scorecard, box = h('div', { class: 'stack' });
    if (!SC) return ctx.panel('کارنامه', [emptyState('ماژول کارنامه بارگذاری نشده است.')]);
    var S = SC.summary(), cell = function (g) { return g.n ? [g.name, fa(g.n, 0), pc(g.hitNet, 1), g.ciNet ? pc(g.ciNet[0], 0) + ' تا ' + pc(g.ciNet[1], 0) : '—', pc(g.avgGross, 2), pc(g.avgNet, 2), pc(g.avg2, 2), g.n < 30 ? 'نمونهٔ کم — نتیجه‌گیری نکنید' : ''] : [g.name, '۰', '—', '—', '—', '—', '—', 'هنوز نتیجه‌ای نرسیده']; };
    var span = S.span ? 'بازهٔ نتایج: ' + S.span[0] + ' تا ' + S.span[1] + ' (میلادی)' : '';
    box.replaceChildren(
      ctx.panel('روش', [P('در هر ساخت تصمیم مرکزی، «دید» موتور (صعودی/نزولی) هر دارایی در هر افق ثبت می‌شود؛ ردیف‌های یک دارایی و افق روی هم نمی‌افتند. پس از گذشت افق (' + ['s', 'm', 'l'].map(function (k) { return SC.HFA[k] + ' ' + fa(SC.HD[k], 0) + ' جلسه'; }).join('، ') + ') با قیمت تعدیل‌شدهٔ واقعی سنجیده می‌شود. نرخ برد پس از هزینهٔ رفت‌وبرگشت ' + pc(SC.COST, 1) + ' و بازده با هزینهٔ دوبرابر گزارش می‌شود؛ بازهٔ اطمینان ویلسون ۹۵٪ همراه با تعداد. این صفحه تصمیمی را تغییر نمی‌دهد و فقط می‌سنجد.'),
        P('ثبت‌شده: ' + fa(S.rows, 0) + ' · نتیجه‌دار: ' + fa(S.scored, 0) + ' · در انتظار پایان افق: ' + fa(S.pending, 0) + (span ? ' · ' + span : ''))]),
      ctx.panel('خط پایه: خرید بی‌قاعدهٔ همهٔ دارایی‌ها در همان افق (پس از هزینه)', [table(['افق', 'تعداد', 'نرخ برد', 'بازده خالص میانگین'], ['s', 'm', 'l'].map(function (k) { var b = S.base[k]; return [SC.HFA[k], fa(b.n, 0), b.n ? pc(b.hit, 1) : '—', b.n ? pc(b.avgNet, 2) : '—']; })), P('دید «صعودی» فقط وقتی ارزش دارد که از این خط پایه بهتر باشد؛ در بازار صعودی نرخ برد بالا به‌تنهایی دلیل مهارت نیست.')]),
      ctx.panel('نتیجهٔ واقعی تصمیم‌ها', [S.scored ? table(['گروه', 'تعداد', 'نرخ برد پس از هزینه', 'بازهٔ اطمینان ۹۵٪', 'بازده ناخالص میانگین', 'بازده خالص', 'خالص با هزینهٔ دوبرابر', 'هشدار'], S.groups.map(cell)) : emptyState('هنوز هیچ افقی کامل نشده است. اولین نتایج کوتاه‌مدت پس از ' + fa(SC.HD.s, 0) + ' جلسهٔ معاملاتی از اولین ثبت می‌رسد؛ تا آن زمان عددی برای ادعا وجود ندارد.')]));
    return box; }
  function dossierTab(ctx) {
    var D = Hub.dossier, C = Hub.central, box = h('div', { class: 'stack' }); if (!D || !C) return ctx.panel('پروندهٔ سناریو', [emptyState('ماژول بارگذاری نشده است.')]);
    var rows = C.list().filter(function (r) { var x = C.rec(r.key); return x && x.hzv; }).slice(0, 400), sel = document.createElement('select'), out = h('div', { class: 'stack' });
    rows.forEach(function (r) { var o = document.createElement('option'); o.value = r.key; o.textContent = (r.sym || r.key) + ' · ' + (r.stFa || ''); sel.appendChild(o); }); sel.className = 'input';
    var lv = function (a) { return a.levels.length ? a.levels.map(function (v, i) { return fa(v, 0) + (a.movePct[i] != null ? ' (' + pc(a.movePct[i], 0) + ')' : ''); }).join(' ، ') : '—'; };
    function draw() { var r = C.rec(sel.value); if (!r) { out.replaceChildren(emptyState('دارایی انتخاب نشده.')); return; } r = Object.assign({ key: sel.value }, r);
      var d = D.of(r, null), S = d.scen;
      out.replaceChildren(
        ctx.panel('جهت به تفکیک افق', [table(['افق', 'دید', 'قابل اقدام؟', 'وضعیت دروازه'], d.dir.map(function (x) { return [x.hFa, x.viewFa, x.actionable ? 'بله' : 'خیر', x.code || '—']; })), P(d.prob)]),
        ctx.panel('سناریوها (سطوح خود موتور)', [table(['سناریو', 'سطوح (تغییر نسبت به قیمت)', 'توضیح'], [S.base, S.bull, S.bear, S.tail].map(function (a) { return [a.name, lv(a), a.note]; }))]),
        ctx.panel('پنجرهٔ زمانی، تأیید و ابطال', [d.timing ? P('پنجره: ' + d.timing.from + ' تا ' + d.timing.to + ' — ' + d.timing.note) : P('پنجرهٔ زمانی ندارد.'),
          P('تأیید: ' + (d.confirm.join(' ؛ ') || '—')), P('ابطال: ' + (d.invalid.join(' ؛ ') || '—') + (d.invalidBear ? ' ؛ ' + d.invalidBear : ''))]),
        ctx.panel('شواهد و عدم‌قطعیت', [P('وضعیت اعتبار: ' + (d.status || '—') + ' — ' + (d.why || '')), P((d.caveats.concat(d.uncertainty)).join(' ؛ ') || '—')])); }
    sel.addEventListener('change', draw); draw(); box.replaceChildren(ctx.panel('انتخاب دارایی', [sel]), out); return box; }
  function engineTab(ctx) {
    var DC = Hub.decide; if (!DC || !UN) return ctx.panel('موتور تصمیم', [emptyState('ماژول بارگذاری نشده است.')]);
    var cov = DC.coverage(), sp = DC.split(), opps = sp.actionable.map(function (x) { return x.v; }), near = UN.near(), f0 = freshness();
    var head = [ctx.panel('۱ · چه چیزی توجه می‌خواهد؟', opps.length ? [P(fa(opps.length, 0) + ' فرصت قابل اقدام (مدل تأییدشده، سمت خرید، برنامهٔ کامل ورود/هدف/حد ضرر). ترتیب = رتبهٔ کیفیت مرکزی، نه افق یا بازده مورد انتظار.')] : [P('اکنون هیچ فرصتی همهٔ شرایط را ندارد. فهرست «نزدیک» و «آزمایشی» پایین فقط برای پایش است و توصیه نیست.', 'h5'), P(f0.tone === 'sev-warn' ? 'علت اصلی: ' + f0.cause : 'علت: هیچ دارایی همزمان مدل تأییدشدهٔ مستقل، داده تازه و بازده مثبت پس از هزینه ندارد.')])];
    var cards = opps.slice(0, 20).map(function (v, i) { var c = DC.card(v); if (!c) return null; var lv = function (a) { return a && a.length ? a.map(function (x) { return fa(x, 0); }).join(' – ') : '—'; };
      return ctx.panel((i + 1) + ' · ' + c.name + ' (' + c.sym + ')', [table(['فیلد', 'مقدار'], [
        ['قیمت فعلی', fa(c.px.v, 0) + (c.px.kind ? ' · ' + c.px.kind : '') + (c.px.at ? ' · ' + c.px.at : '')], ['محدودهٔ ورود', lv(c.entry)], ['هدف‌ها', lv(c.targets)], ['حد ضرر / ابطال', (c.stop != null ? fa(c.stop, 0) : '—') + ' / ' + (c.invalidation != null ? fa(c.invalidation, 0) : '—')],
        ['افق نگهداری', String(c.hold || '—')], ['سود به ریسک', c.rr != null ? fa(c.rr, 2) : '—'], ['شواهد', (c.evidence.model || '—') + ' — ' + (c.evidence.why || '')], ['شرایط تأیید', (c.confirm || []).join(' ؛ ') || '—'],
        ['اطمینان و اعتبار', (c.conf != null ? fa(c.conf, 0) : '—') + ' · ' + (c.validation.tier || c.validation.state || '—')], ['سناریوهای کلان/بازار', (c.drivers ? 'عوامل پایش: ' + c.drivers + ' — ' : '') + (c.scenarios ? 'پایه ' + (c.scenarios.base.levels.map(function (x) { return fa(x, 0); }).join('–') || '—') + '، صعودی ' + (c.scenarios.bull.levels.map(function (x) { return fa(x, 0); }).join('–') || '—') + '، نزولی ' + (c.scenarios.bear.levels.map(function (x) { return fa(x, 0); }).join('–') || '—') : '')],
        ['تازگی داده و محدودیت‌ها', (c.freshness.cov || c.freshness.state || '—') + ' ؛ ' + (c.limits.join(' ؛ ') || '—')]])]); }).filter(Boolean);
    var covP = ctx.panel('۲ · پوشش دارایی‌ها (صادقانه)', [table(['دسته', 'دارایی در موتور', 'پیش‌بینی جاری', 'مدل تأییدشده', 'فرصت معتبر', 'نزدیک به فرصت', 'شکاف'], cov.map(function (c) { return [c.fa, fa(c.n, 0), fa(c.current, 0), fa(c.approved, 0), fa(c.actionable, 0), fa(c.near, 0), c.gap || '—']; })), P('فرصت معتبر یعنی همهٔ دروازه‌های اعتبار، تازگی داده و بازده پس از هزینه را گذرانده باشد. «آزمایشی» هرگز با آن‌ها یک‌جا رتبه نمی‌گیرد.', 'small muted')]);
    var exr = sp.experimental.map(function (x) { return [aLink(x.v, ctx), UN.MKFA[x.v.market] || x.v.market, 'فعال در موتور مرکزی، ردشده در دروازهٔ سخت', x.why.join(' ؛ ')]; }).concat(near.map(function (x) { return [aLink(x.v, ctx), UN.MKFA[x.v.market] || x.v.market, x.v.opp ? x.v.opp.statusFa : '—', x.why]; }));
    var exp = ctx.panel('۳ · آزمایشی / در انتظار (توصیه نیست)', exr.length ? [table(['دارایی', 'بازار', 'وضعیت', 'دلیل'], exr.slice(0, 25))] : [P('موردی نیست.')]);
    return ctx.group(head.concat(cards, [covP, exp])); }
  /* ---------- registration ---------- */
  function mk(id, title, heading, summary, tabs, kp) {
    Hub.toolkit.define({ id: id, title: title, sections: ['desk'], priority: 0, version: 1, storeKey: 'hub.' + id.replace(/-/g, '') + 'UI.v1', noFile: true, summary: summary,
      sample: function () { return { version: 1, tool: id }; }, blank: function () { return { version: 1, tool: id }; }, run: function () { return { checks: [] }; }, scenarios: false,
      eyebrow: function () { return 'Market intelligence'; }, heading: function () { return heading; }, filename: function () { return id; }, kpis: kp || function () { return []; },
      tabs: [{ group: heading, items: tabs.map(function (t) { return [t[0], t[1], function (ctx) { LAST = ctx; LSIG = UN.sig(); var r = t[2](ctx); return r && r.el && !r.nodeType ? r : ctx.group([r]); }]; }) }] });
  }
  function kp(ctx) { var o = UN.opps(), f = freshness(); return [['Valid opportunities', function () { return fa(o.length, 0); }, function () { return 'فقط معتبرها'; }], ['Data state', function () { return f.fa; }, function () { return 'آخرین پردازش ' + when(f.at); }]]; }
  mk('market-dash', 'Market Intelligence & Trading Dashboard', 'داشبورد هوش بازار و فرصت‌های معاملاتی', 'The first page: market overview, valid trading opportunities, forecasts, assets near an opportunity, model status and alerts — from one decision layer.', [['dash', 'داشبورد', dash]]);
  mk('opportunities', 'Unified Trading Opportunities', 'فرصت‌های معاملاتی یکپارچه', 'Every opportunity of every market in one standard row with filters; click a row for the asset page.', [['opps', 'فرصت‌ها', oppsTab], ['engine', 'موتور تصمیم', engineTab]], kp);
  mk('my-invest', 'My Investments', 'سرمایه‌گذاری‌های من', 'Your positions judged by the same central decision: HOLD / SELL / REDUCE / ADD with stop, targets, reason and a log of every change.', [['mine', 'موقعیت‌ها', myInvestTab], ['score', 'کارنامه: پیش‌بینی در برابر واقعیت', scoreTab], ['dossier', 'پروندهٔ سناریو', dossierTab]]);
  mk('asset', 'Asset analysis', 'تحلیل دارایی', 'One page per asset: current status, forecast, trading opportunity, reason, model validity, chart and decision history.', [['asset', 'دارایی', assetTab]]);
  mk('live-monitor', 'Live Data Monitoring Center', 'مرکز پایش داده زنده', 'Sources, delay, completeness, assets without live data, backup sources, source disagreements and data alerts of the local live-data collector.', [['live', 'پایش داده', liveTab]], kp);
  mk('model-center', 'Model Intelligence Center', 'مرکز مدل‌ها', 'Three levels: the final result, the comparison, and the specialist lab (walk-forward, parameters, new models, validation).', [['l1', 'نتیجهٔ نهایی', modelTab1], ['l2', 'مقایسه', modelTab2], ['l3', 'آزمایشگاه تخصصی', modelTab3]]);

  /* ---- directive 45: Self-Improving Trading System dashboard (reads Hub.labSnap, a generated read-only snapshot of hub-lab/memory) ---- */
  var SI = { cls: 'stock', cat: 'all', open: null };
  var VERD = { accepted: ['پذیرفته', 'ok'], trial: ['آزمایشی', 'near'], rejected: ['ردشده', 'stale'], inconclusive: ['بی‌نتیجه (نمونهٔ ناکافی)', 'est'] };
  var CLSFA = { stock: 'سهام', gold: 'طلا و سکه', fx: 'ارز' }, FAMFA = { donchian: 'شکست کانال', smacross: 'تقاطع میانگین', rsirev: 'RSI بازگشتی', momentum: 'مومنتوم', pullback: 'پولبک' }, FILFA = { trend: '+ فیلتر روند', calmvol: '+ فیلتر نوسان کم' };
  function vpill(v) { var x = VERD[v] || [v, 'est']; return h('span', { class: 'pill ' + x[1] }, [h('i', { class: 'dot' }), document.createTextNode(x[0])]); }
  function snap() { return Hub.labSnap || null; }
  function si1(ctx) {
    var S = snap(); if (!S) return emptyState('حافظهٔ یادگیری در این نسخه نیست', 'فایل خلاصهٔ hub-lab بارگذاری نشده است.');
    var M = S.metrics, rows = S.strategy, acc = rows.filter(function (r) { return r.verdict === 'accepted'; }).length, tr = rows.filter(function (r) { return r.verdict === 'trial'; }).length;
    var wrap = h('div', { class: 'vis' }); wrap.appendChild(heroEl('سیستم خودبهبوددهنده معاملاتی', 'آزمایش ← تحلیل ← درس ← آزمایش بعدی؛ هیچ استراتژی بدون مدرک مستقل جایگزین نمی‌شود و هیچ سفارشی خودکار ارسال نمی‌شود. آخرین به‌روزرسانی: ' + when(S.at), { fa: acc ? 'نامزد Paper Trading دارد' : 'استراتژی قابل‌دفاعی هنوز نیست', tone: acc ? 'sev-good' : 'sev-warn' }));
    var k = h('div', { class: 'kcards' }); [['آزمایش ثبت‌شده', M.registered, 'همه با فرضیه و معیار پذیرش از پیش'], ['استراتژی‌های قاعده‌محور', rows.length, 'پذیرفته ' + fa(acc, 0) + ' · آزمایشی ' + fa(tr, 0)], ['درس‌های استخراج‌شده', M.lessons, 'با درجهٔ شواهد؛ هیچ‌کدام «علت اثبات‌شده» نیست'], ['تصمیم‌های ثبت‌شده', M.decisions, 'چرا پذیرفته/ردشده'], ['نسخه‌های جدید', M.derived, 'بهبود مستقل: ' + fa(M.improved, 0) + ' از ' + fa(M.derived, 0)]].forEach(function (a, i) { k.appendChild(kcard(i, a[0], a[1], a[2], '', null)); }); wrap.appendChild(k);
    wrap.appendChild(h('div', { class: 'ahero', style: 'margin-top:14px' }, [h('b', { text: acc ? 'نامزدهای ورود به Paper Trading' : 'نتیجهٔ صادقانه' }), P(acc ? 'فقط آزمایش‌های پذیرفته می‌توانند به Paper Trading بروند؛ استفادهٔ عملیاتی تصمیم شماست.' : 'هیچ استراتژی قاعده‌محور همهٔ معیارهای از پیش‌ثبت‌شده را پس از هزینه نگذرانده است. در سهام همهٔ پنج خانواده نسبت به معیار هم‌میانگین‌مواجهه ضعیف‌ترند؛ در طلا و ارز برتری مثبت است ولی q پس از کنترل آزمون‌های چندگانه معنادار نیست. یعنی: «برتری قابل‌دفاع ثابت نشده» — نه «ثابت شده که برتری نیست».')]));
    wrap.appendChild(h('h3', { class: 'se', text: 'بهترین نتیجهٔ هر کلاس (بر اساس برتری روزانهٔ خارج از نمونه، پس از هزینه)' })); var best = []; ['stock', 'gold', 'fx'].forEach(function (c) { var r = rows.filter(function (x) { return x.cls === c; }).sort(function (a, b) { return b.excessBpPerDay - a.excessBpPerDay; })[0]; if (r) best.push([CLSFA[c], FAMFA[r.family] + (r.filter ? ' ' + FILFA[r.filter] : ''), vpill(r.verdict), fa(r.excessBpPerDay, 1) + ' bp/روز [' + fa(r.ci95bp[0], 1) + '، ' + fa(r.ci95bp[1], 1) + ']', fa(r.q, 3), fa(r.foldsPos, 0) + ' از ۴', fa(r.trades, 0)]); });
    wrap.appendChild(table(['کلاس', 'استراتژی', 'وضعیت', 'برتری خارج از نمونه (بازهٔ ۹۵٪)', 'q', 'بازه‌های مثبت', 'معاملات'], best));
    wrap.appendChild(h('h3', { class: 'se', text: 'مدل‌های پیش‌بینی (دستور ۳۸) — خلاصهٔ حافظه' })); var d = S.d38, dr = Object.keys(d).map(function (c) { var x = d[c]; return [c, fa(x.n, 0), fa(x.accepted, 0), fa(x.trial, 0), fa(x.rejected, 0), fa(x.inconclusive, 0)]; }); wrap.appendChild(table(['خانواده', 'آزمون', 'پذیرفته', 'آزمایشی', 'ردشده', 'بی‌نتیجه'], dr));
    wrap.appendChild(P('پذیرفتهٔ مدل پیش‌بینی به‌معنی «استراتژی معاملاتی آمادهٔ اجرا» نیست؛ فقط یعنی مدل پیش‌بینی در دادهٔ کنارگذاشته از نرخ پایه بهتر بوده است.', 'small muted')); return wrap; }
  function si2(ctx) {
    var S = snap(); if (!S) return emptyState('حافظهٔ یادگیری در این نسخه نیست', ''); var wrap = h('div', { class: 'vis' }); wrap.appendChild(segCtl(SI, 'cls', [['stock', 'سهام'], ['gold', 'طلا و سکه'], ['fx', 'ارز']], ctx));
    var rows = S.strategy.filter(function (r) { return r.cls === SI.cls; }); if (!rows.length) { wrap.appendChild(emptyState('آزمایشی برای این کلاس نیست', '')); return wrap; }
    rows.forEach(function (r) { var c = h('div', { class: 'ocard' }, [h('div', { class: 'oc-h' }, [h('b', { text: FAMFA[r.family] + (r.filter ? ' ' + FILFA[r.filter] : '') + ' — نسخهٔ ' + (r.filter ? '۲' : '۱') }), vpill(r.verdict)]),
      h('div', { class: 'facts' }, [['برتری روزانه', fa(r.excessBpPerDay, 2) + ' bp'], ['بازهٔ ۹۵٪', '[' + fa(r.ci95bp[0], 1) + '، ' + fa(r.ci95bp[1], 1) + ']'], ['q (پس از BH)', fa(r.q, 3)], ['بازه‌های مثبت', fa(r.foldsPos, 0) + ' از ۴'], ['امید ریاضی خالص/معامله', pc(r.netEv, 2)], ['معاملات / دارایی', fa(r.trades, 0) + ' / ' + fa(r.assets, 0)], ['مواجهه', pc(r.exposure, 0)], ['شارپ OOS', fa(r.sharpe, 2)], ['افت سرمایه', pc(r.maxDD, 1)], ['DSR / PBO', fa(r.dsr, 2) + ' / ' + fa(r.pbo, 2)]].map(function (a) { return h('div', { class: 'fact' }, [h('span', { text: a[0] }), h('b', { 'data-notr': '1', text: a[1] })]); })),
      r.derivedFrom ? P('نسخهٔ مشتق‌شده از درس ' + r.derivedFrom + ' — پیش‌ثبت شده و در همان خانوادهٔ آزمون‌ها شمرده شده است.', 'small muted') : null,
      h('details', { class: 'details' }, [h('summary', { text: 'رژیم‌های بازار (فقط مشاهده‌ای)' }), table(['رژیم', 'روز', 'برتری روزانه (bp)', 'بازده خالص روزانه (bp)'], Object.keys(r.regimes).map(function (k) { var x = r.regimes[k]; return [{ up: 'روند صعودی', down: 'روند نزولی', calm: 'نوسان کم', wild: 'نوسان زیاد' }[k], fa(x.days, 0), x.excess == null ? '—' : fa(x.excess * 1e4, 2), x.net == null ? '—' : fa(x.net * 1e4, 2)]; }))])]); wrap.appendChild(c); });
    wrap.appendChild(P('برتری = بازده خالص استراتژی منهای (میانگین مواجهه × بازده بازار) — یعنی بیش از آنچه فقط با بودن در بازار به همان اندازه به‌دست می‌آمد. bp = صدم درصد. پارامترها فقط روی گذشتهٔ هر بازه انتخاب شده‌اند.', 'small muted')); return wrap; }
  function si3(ctx) {
    var S = snap(); if (!S) return emptyState('حافظهٔ یادگیری در این نسخه نیست', ''); var wrap = h('div', { class: 'vis' });
    wrap.appendChild(h('h3', { class: 'se', text: 'آزمایش‌های پیشنهادی بعدی (به ترتیب ارزش اطلاعاتی)' })); if (!S.next.length) wrap.appendChild(emptyState('پیشنهادی نیست', '')); S.next.forEach(function (n) { wrap.appendChild(h('div', { class: 'ocard' }, [h('b', { text: (CLSFA[n.cls] || n.cls || '') + ' · ' + (FAMFA[n.family] || 'درس عمومی') }), h('div', { class: 'facts' }, [['از تجربهٔ', n.from], ['فرضیه', n.hypothesis], ['تغییر', n.change], ['انتظار رفع', n.fixes], ['معیار ارزیابی', n.evaluate], ['پذیرش', n.accept], ['رد', n.reject]].map(function (a) { return h('div', { class: 'fact' }, [h('span', { text: a[0] }), h('b', { 'data-notr': '1', text: a[1] })]); }))])); });
    wrap.appendChild(h('h3', { class: 'se', text: 'درس‌های آموخته‌شده' })); var cats = ['all'].concat(S.lessons.map(function (l) { return l.cat; }).filter(function (v, i, a) { return a.indexOf(v) === i; })); wrap.appendChild(segCtl(SI, 'cat', cats.map(function (c) { return [c, c === 'all' ? 'همه' : c]; }), ctx));
    var L = S.lessons.filter(function (l) { return SI.cat === 'all' || l.cat === SI.cat; }).slice(0, 40); wrap.appendChild(table(['دسته', 'دامنه', 'درس', 'درجهٔ شواهد'], L.map(function (l) { return [l.cat, [l.scope.assetClass, l.scope.horizon != null ? 'h' + l.scope.horizon : '', l.scope.family || ''].filter(Boolean).join(' · ') || 'عمومی', l.text, l.gradeFa || l.grade]; })));
    wrap.appendChild(h('h3', { class: 'se', text: 'حافظهٔ تصمیم‌گیری: چرا پذیرفته یا رد شد' })); wrap.appendChild(table(['استراتژی', 'نسخه', 'تصمیم', 'دلیل'], S.decisions.slice(-20).reverse().map(function (d) { return [d.strategy, fa(d.version, 0), d.action, d.reason]; })));
    wrap.appendChild(h('h3', { class: 'se', text: 'Paper Trading' })); wrap.appendChild(S.paper.length ? table(['آزمایش', 'استراتژی', 'تاریخ ثبت'], S.paper.map(function (p) { return [p.exp, p.strategy, sh(p.freezeDate)]; })) : emptyState('هیچ استراتژی‌ای در Paper Trading نیست', 'فقط آزمایش «پذیرفته» با تصمیم paper-candidate مجاز به ورود است؛ هیچ سفارش واقعی ارسال نمی‌شود و استفادهٔ عملیاتی تصمیم شماست.'));
    wrap.appendChild(h('h3', { class: 'se', text: 'محدودیت‌های شناخته‌شده' })); S.limits.forEach(function (x) { wrap.appendChild(P('• ' + x, 'small')); }); return wrap; }
  mk('self-improving', 'Self-Improving Trading System', 'سیستم خودبهبوددهندهٔ معاملاتی', 'Persistent research memory: experiments, lessons, decisions, strategy versions and the next-experiment list; acceptance only with independent evidence, paper trading before any use.', [['si1', 'نمای کلی', si1], ['si2', 'استراتژی‌ها', si2], ['si3', 'درس‌ها و آزمایش بعدی', si3]]);
  Hub.market = { openAsset: openAsset, freshness: freshness };
})(window);
