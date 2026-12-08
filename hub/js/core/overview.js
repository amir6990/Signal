/* =====================================================================
 * EXECUTIVE OVERVIEW — the first screen. Answers five questions, in this order, from the layers that already exist (nothing is computed here):
 *   1 What is happening?          market-by-market direction + data state            (Hub.unified.overview, Hub.market.freshness)
 *   2 What matters most?          ranked attention list from every area              (Hub.area.attention)
 *   3 Best current opportunities  only valid ones, with the evidence grade            (Hub.unified.opps)
 *   4 What to do with positions   the system's HOLD / ADD / REDUCE / SELL per holding (Hub.myinvest.rows → Hub.unified.position)
 *   5 Risks to watch              data state, contradictions, economy warnings        (Hub.unified.check, Hub.area.attention)
 * Rules: a rejected or waiting opportunity never shows a confidence figure (a number like 85 reads as a recommendation) — the evidence grade is shown instead;
 * nothing stale is shown as current; a section that fails to draw says so and the other sections still draw.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var isF = function (x) { return typeof x === 'number' && isFinite(x); };
  function h(tag, attrs, kids) {
    var el = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) { var v = attrs[k]; if (v == null || v === false) return; if (k === 'text') el.textContent = v; else if (k === 'class') el.className = v; else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); });
    (kids || []).forEach(function (c) { if (c == null) return; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function lang() { return Hub.i18n && Hub.i18n.lang ? Hub.i18n.lang() : 'en'; }
  function num(x, d) { return isF(x) ? x.toLocaleString(lang() === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d == null ? 0 : d }) : '—'; }
  function href(id) { var A = Hub.app; return A && A.toolHref ? A.toolHref(id) : '#' + id; }
  function safe(box, title, fn) {   // one failing block must not blank the screen
    var sec = h('section', { class: 'panel ov-block' }, [h('h2', { text: title })]);
    try { var r = fn(sec); if (r === false) return null; } catch (e) { sec.appendChild(h('p', { class: 'callout warn', text: 'This block failed to draw: ' + (e && e.message || e) })); }
    box.appendChild(sec); return sec;
  }
  function link(id, text, cls) { return h('a', { class: cls || 'ov-more', href: href(id), text: text }); }

  var MKEN = { bourse: 'Tehran Stock Exchange', gold: 'Gold & coins', fx: 'Currencies', crypto: 'Crypto', cmdty: 'Commodities & energy', fund: 'Funds', world: 'Global markets' };
  var DIR = { up: ['Up', 'sev-good'], down: ['Down', 'sev-crit'], flat: ['Flat', ''] };
  var REC = { SELL: ['Sell', 'sev-crit'], REDUCE: ['Reduce', 'sev-warn'], ADD: ['Add', 'sev-good'], HOLD: ['Hold', ''], NA: ['No action', ''] };
  var REC_ORDER = { SELL: 0, REDUCE: 1, ADD: 2, HOLD: 3, NA: 4 };

  /* 1 — what is happening */
  function whatIsHappening(sec) {
    var UN = Hub.unified, MK = Hub.market, fr = MK && MK.freshness ? MK.freshness() : null, ov = UN ? UN.overview() : [];
    if (fr) sec.appendChild(h('p', { class: 'ov-state ' + (fr.tone || ''), 'data-notr': '1' }, [h('b', { text: fr.fa }), ' — ' + (fr.cause || '')]));
    if (!ov.length) { sec.appendChild(h('p', { class: 'muted', text: 'No market data on this device yet.' })); if (fr && fr.action) sec.appendChild(h('p', { class: 'small', 'data-notr': '1', text: fr.action })); return; }
    var ul = h('ul', { class: 'ov-markets' });
    ov.forEach(function (g) {
      var d = g.dom ? DIR[g.dom] : null, tot = g.up + g.down + g.flat;
      ul.appendChild(h('li', { class: 'ov-mkt' }, [h('span', { class: 'ov-mkt-n', 'data-notr': '1', text: (lang() === 'fa' ? g.fa : MKEN[g.id] || g.fa) }),
        h('span', { class: 'ov-mkt-d ' + (d ? d[1] : ''), text: d ? d[0] : 'No current forecast' }),
        h('span', { class: 'ov-mkt-s small muted', 'data-notr': '1', text: tot ? num(g.up) + ' ↑ · ' + num(g.down) + ' ↓ · ' + num(g.flat) + ' →' : '' })]));
    });
    sec.appendChild(ul);
    sec.appendChild(h('p', { class: 'small muted', text: 'Direction is the 20-session forecast of most assets in the market. It is a reading, not an instruction.' }));
    sec.appendChild(link('market-dash', 'Full market dashboard'));
  }

  /* 2 — what matters most */
  function whatMatters(sec) {
    var AR = Hub.area, r = AR.attention(5);
    if (!r.items.length) { sec.appendChild(h('p', { class: 'muted', text: 'Nothing needs your attention now.' })); return; }
    var ol = h('ol', { class: 'attn-list' });
    r.items.forEach(function (it) {
      ol.appendChild(h('li', { class: 'attn sev-' + it.sev + (it.stale ? ' stale' : '') }, [h('a', { href: it.link ? href(String(it.link).replace(/^#/, '')) : '#', 'data-notr': '1', text: AR.tx(it.text) }), it.stale ? h('span', { class: 'chip', text: 'stale' }) : null]));
    });
    sec.appendChild(ol);
    if (r.total > r.items.length) sec.appendChild(h('p', { class: 'small muted', 'data-notr': '1', text: '+' + (r.total - r.items.length) }));
  }

  /* 3 — best opportunities (valid only; evidence grade, never confidence) */
  function opportunities(sec) {
    var UN = Hub.unified, list = UN.opps(), near = UN.near(), fr = Hub.market && Hub.market.freshness ? Hub.market.freshness() : null;
    if (!list.length) {
      sec.appendChild(h('p', { class: 'ov-none' }, [h('b', { text: 'No action. ' }), 'No asset passes every test now (its own validation, entry, stop and fresh data).']));
      if (fr && fr.tone === 'sev-warn') sec.appendChild(h('p', { class: 'small', 'data-notr': '1', text: fr.cause }));
    } else {
      var ul = h('ul', { class: 'ov-opps' });
      list.slice(0, 3).forEach(function (v) {
        var o = v.opp, m = v.model[v.main] || v.model.M, rng = o.buy ? num(o.buy[0]) + ' – ' + num(o.buy[1]) : '—', stop = isF(o.stop) ? num(o.stop) : '—', tp = o.tp && isF(o.tp[0]) ? num(o.tp[0]) : '—';
        ul.appendChild(h('li', { class: 'ov-opp' }, [
          h('a', { class: 'ov-opp-n', href: '#asset', 'data-notr': '1', text: v.sym, onclick: function (e) { e.preventDefault(); if (Hub.market && Hub.market.openAsset) Hub.market.openAsset(v.key); } }),
          h('span', { class: 'ov-opp-g chip', 'data-notr': '1', text: (Hub.unified.TIERSH[m && m.tier] || '') }),
          h('span', { class: 'ov-opp-l small', 'data-notr': '1', text: 'Entry ' + rng + ' · Stop ' + stop + ' · Target ' + tp + (isF(o.rr) ? ' · R/R ' + num(o.rr, 1) : '') })]));
      });
      sec.appendChild(ul);
      if (list.length > 3) sec.appendChild(h('p', { class: 'small muted', 'data-notr': '1', text: '+' + (list.length - 3) }));
    }
    if (near.length) sec.appendChild(h('p', { class: 'small muted', 'data-notr': '1', text: num(near.length) + ' near an opportunity, not valid yet.' }));
    sec.appendChild(link('trade-center', 'All opportunities'));
  }

  /* 4 — existing positions */
  function positions(sec) {
    var MI = Hub.myinvest, rows = []; try { rows = MI && MI.rows ? MI.rows() : []; } catch (e) { rows = []; }
    if (!rows.length) { sec.appendChild(h('p', { class: 'muted', text: 'No positions recorded.' })); sec.appendChild(link('my-invest', 'Record a position')); return; }
    rows = rows.slice().sort(function (a, b) { return (REC_ORDER[a.rec] == null ? 9 : REC_ORDER[a.rec]) - (REC_ORDER[b.rec] == null ? 9 : REC_ORDER[b.rec]); });
    var ul = h('ul', { class: 'ov-pos' });
    rows.slice(0, 6).forEach(function (o) {
      var r = REC[o.rec] || REC.NA, sym = (o.v && o.v.sym) || (o.p && o.p.asset) || '', en = o.p && +o.p.entry, pl = isF(o.px) && en > 0 ? o.px / en - 1 : NaN;
      ul.appendChild(h('li', { class: 'ov-p' }, [h('b', { 'data-notr': '1', text: sym }), h('span', { class: 'ov-p-r ' + r[1], text: r[0] }),
        h('span', { class: 'small muted', 'data-notr': '1', text: (isF(pl) ? (pl >= 0 ? '+' : '') + num(pl * 100, 1) + '%' : '') + (o.stopHit ? ' · stop reached' : '') })]));
    });
    sec.appendChild(ul);
    if (rows.length > 6) sec.appendChild(h('p', { class: 'small muted', 'data-notr': '1', text: '+' + (rows.length - 6) }));
    sec.appendChild(link('my-invest', 'All positions'));
  }

  /* 5 — risks */
  function risks(sec) {
    var UN = Hub.unified, items = [], D = null, bad = []; try { D = UN.datesInfo(); } catch (e) { /* ignore */ } try { bad = UN.check(); } catch (e) { /* ignore */ }
    if (D && D.warn) items.push({ text: D.warn, sev: 2 });
    if (bad.length) items.push({ text: num(bad.length) + ' consistency problem(s) between forecasts and decisions; affected assets are not shown as opportunities.', sev: 2 });
    var eco = Hub.area.attention(30).items.filter(function (i) { return i.area === 'economy'; }).slice(0, 3);
    eco.forEach(function (i) { items.push({ text: Hub.area.tx(i.text), sev: i.sev, link: i.link, stale: i.stale }); });
    if (!items.length) { sec.appendChild(h('p', { class: 'muted', text: 'No risk flags now.' })); return; }
    var ul = h('ul', { class: 'ov-risks' });
    items.forEach(function (i) { ul.appendChild(h('li', { class: 'sev-' + i.sev }, [i.link ? h('a', { href: href(String(i.link).replace(/^#/, '')), 'data-notr': '1', text: i.text }) : h('span', { 'data-notr': '1', text: i.text }), i.stale ? h('span', { class: 'chip', text: 'stale' }) : null])); });
    sec.appendChild(ul);
  }

  /* footer — how often the system has been right (so the screen is never read as a promise) */
  function record() {
    var SC = Hub.scorecard, S = null; try { S = SC && SC.summary ? SC.summary() : null; } catch (e) { S = null; }
    var line = S && S.rows ? 'Decision log: ' + num(S.rows) + ' recorded · ' + num(S.scored) + ' with a real outcome · ' + num(S.pending) + ' waiting for their horizon to end.' : 'No decisions recorded yet, so there is no track record to show.';
    return h('p', { class: 'ov-record small muted' }, [h('span', { 'data-notr': '1', text: line + ' ' }), link('forecast', 'Track record', 'ov-more inline')]);
  }

  function render(el) {
    var box = h('div', { class: 'ov' }); el.appendChild(box);
    function draw() {
      box.textContent = '';
      var grid = h('div', { class: 'ov-grid' });
      safe(grid, 'What is happening', whatIsHappening); safe(grid, 'What matters now', whatMatters); safe(grid, 'Best opportunities', opportunities);
      safe(grid, 'Your positions', positions); safe(grid, 'Risks to watch', risks);
      box.appendChild(grid); box.appendChild(record());
    }
    draw();
    var redraw = function () { if (Hub.util && Hub.util.whenIdle) Hub.util.whenIdle('overview', draw); else draw(); };
    root.addEventListener('hub:store', redraw); root.addEventListener('hub:area', redraw);
    return function () { root.removeEventListener('hub:store', redraw); root.removeEventListener('hub:area', redraw); };
  }

  if (Hub.area && Hub.area.provide) Hub.area.provide('overview', { id: 'overview-main', order: 10, render: render });
  var FA = Hub.FA = Hub.FA || {};
  Object.assign(FA, { 'What is happening': 'چه خبر است؟', 'Best opportunities': 'بهترین فرصت‌ها', 'Your positions': 'موقعیت‌های شما', 'Risks to watch': 'ریسک‌های قابل توجه',
    'Up': 'صعودی', 'Down': 'نزولی', 'Flat': 'خنثی', 'No current forecast': 'پیش‌بینی جاری ندارد', 'Sell': 'فروش', 'Reduce': 'کاهش', 'Add': 'افزودن', 'Hold': 'نگهداری', 'No action': 'عدم اقدام',
    'No market data on this device yet.': 'هنوز داده‌ای از بازار روی این دستگاه نیست.', 'Full market dashboard': 'داشبورد کامل بازار', 'All opportunities': 'همهٔ فرصت‌ها',
    'Direction is the 20-session forecast of most assets in the market. It is a reading, not an instruction.': 'جهت یعنی پیش‌بینی ۲۰ جلسه‌ای بیشتر دارایی‌های آن بازار؛ یک خوانش است، نه دستور.',
    'No action. ': 'عدم اقدام. ', 'No asset passes every test now (its own validation, entry, stop and fresh data).': 'اکنون هیچ دارایی همهٔ آزمون‌ها را نمی‌گذراند (اعتبارسنجی خودِ دارایی، ورود، حد ضرر و داده تازه).',
    'No positions recorded.': 'موقعیتی ثبت نشده است.', 'Record a position': 'ثبت موقعیت', 'All positions': 'همهٔ موقعیت‌ها', 'No risk flags now.': 'اکنون هشدار ریسکی نیست.', 'Track record': 'کارنامه',
    'No decisions recorded yet, so there is no track record to show.': 'هنوز تصمیمی ثبت نشده و کارنامه‌ای برای نمایش نیست.' });
  Hub.overview = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
