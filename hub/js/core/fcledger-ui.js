/* Forecast ledger panel — Research & Track Record. Read-only view of hub/data/fc-latest.json (written by the forecasting ledger job).
   Shows calibrated RANGES (80% and 95%) as price levels with their dates, and the graded coverage once outcomes exist.
   It never shows a direction probability: every scenario p is null by design, and the panel says that ranges are not a direction forecast. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {}, DOC = null, ERR = null, BUSY = false;
  var T = { en: { title: 'Forecast ranges and their track record', note: 'Ranges are calibrated, not a direction forecast. A range says where the price is likely to be, not whether it will rise or fall.',
      asset: 'Asset', hz: 'Horizon', r80: '80% range', r95: '95% range', asof: 'As of', exp: 'Expires', sess: 'sessions', cov: 'Graded coverage', covNone: 'No forecast has reached its horizon yet, so there is no graded coverage to show.',
      covRow: 'Inside the 80% range / the 95% range', n: 'graded', unavailable: 'The forecast ledger is not available here.', loading: 'Loading the forecast ledger…', upd: 'Ledger updated', cls: { gold: 'Gold & coins', fx: 'Currencies', index: 'Tehran index' } },
    fa: { title: 'بازه‌های پیش‌بینی و کارنامهٔ آن‌ها', note: 'بازه‌ها کالیبره شده‌اند و پیش‌بینی جهت نیستند. بازه می‌گوید قیمت احتمالاً کجا خواهد بود، نه اینکه بالا می‌رود یا پایین.',
      asset: 'دارایی', hz: 'افق', r80: 'بازهٔ ۸۰٪', r95: 'بازهٔ ۹۵٪', asof: 'تاریخ پایه', exp: 'انقضا', sess: 'جلسه', cov: 'پوشش ارزیابی‌شده', covNone: 'هنوز هیچ پیش‌بینی به پایان افق نرسیده و پوشش ارزیابی‌شده‌ای نیست.',
      covRow: 'داخل بازهٔ ۸۰٪ / بازهٔ ۹۵٪', n: 'ارزیابی‌شده', unavailable: 'دفتر پیش‌بینی در این‌جا در دسترس نیست.', loading: 'در حال بارگذاری دفتر پیش‌بینی…', upd: 'به‌روزرسانی دفتر', cls: { gold: 'طلا و سکه', fx: 'ارز', index: 'شاخص بورس' } } };
  function lang() { return Hub.i18n && Hub.i18n.lang && Hub.i18n.lang() === 'fa' ? 'fa' : 'en'; }
  function h(tag, a, kids) { var e = document.createElement(tag); a = a || {}; Object.keys(a).forEach(function (k) { if (k === 'text') e.textContent = a[k]; else if (k === 'class') e.className = a[k]; else e.setAttribute(k, a[k]); }); (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
  function nf(x) { var big = Math.abs(x) >= 1000; return Number(x).toLocaleString(lang() === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: big ? 0 : 2 }); }
  function pc(x) { return Number(x * 100).toLocaleString(lang() === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: 0 }) + '%'; }
  function ds(d) { var s = String(d || ''); return s.length === 8 ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : s; }
  function load() { if (BUSY || !root.fetch || !/^https?:$/.test((root.location || {}).protocol || '')) return Promise.resolve(null); BUSY = true;
    return root.fetch('data/fc-latest.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (d) { DOC = d; ERR = null; return d; }).catch(function (e) { ERR = e.message; return null; }).then(function (d) { BUSY = false; return d; }); }
  function name(k) { try { var v = Hub.unified && Hub.unified.view ? Hub.unified.view(k) : null; return v && v.sym ? v.sym : k.replace(/^[a-z]+:/, ''); } catch (e) { return k.replace(/^[a-z]+:/, ''); } }
  function draw(box) {
    var t = T[lang()]; box.textContent = '';
    box.appendChild(h('p', { class: 'small muted', 'data-notr': '1', text: t.note }));
    if (!DOC) { box.appendChild(h('p', { class: 'muted', 'data-notr': '1', text: ERR ? t.unavailable + ' (' + ERR + ')' : BUSY ? t.loading : t.unavailable })); return; }
    var L = (DOC.latest || []).filter(function (f) { return f && f.range && f.range.p80 && f.range.p95; }).sort(function (a, b) { return String(a.cls).localeCompare(String(b.cls)) || a.h - b.h; });
    if (L.length) { var tb = h('table', { class: 'grid' }), hd = h('tr'); [t.asset, t.hz, t.r80, t.r95, t.asof, t.exp].forEach(function (c) { hd.appendChild(h('th', { 'data-notr': '1', text: c })); }); tb.appendChild(h('thead', {}, [hd]));
      var tbody = h('tbody'); L.forEach(function (f) { tbody.appendChild(h('tr', {}, [h('td', { 'data-notr': '1', text: name(f.asset) }), h('td', { 'data-notr': '1', text: nf(f.h) + ' ' + t.sess }), h('td', { 'data-notr': '1', text: nf(f.range.p80[0]) + ' – ' + nf(f.range.p80[1]) }), h('td', { 'data-notr': '1', text: nf(f.range.p95[0]) + ' – ' + nf(f.range.p95[1]) }), h('td', { 'data-notr': '1', text: ds(f.asOf) }), h('td', { 'data-notr': '1', text: ds(f.expires) })])); });
      tb.appendChild(tbody); box.appendChild(h('div', { class: 'tbl-wrap', style: 'overflow-x:auto' }, [tb])); }
    var S = DOC.summary || {}, keys = Object.keys(S);
    box.appendChild(h('h3', { 'data-notr': '1', text: t.cov }));
    if (!keys.length) box.appendChild(h('p', { class: 'muted', 'data-notr': '1', text: t.covNone }));
    else { var ul = h('ul'); keys.forEach(function (k) { var q = S[k], p = k.split('|'); ul.appendChild(h('li', { 'data-notr': '1', text: (t.cls[p[0]] || p[0]) + ' · ' + (p[1] || '').replace('h', '') + ' ' + t.sess + ': ' + t.covRow + ' ' + pc(q.cov80) + ' / ' + pc(q.cov95) + ' (' + nf(q.n) + ' ' + t.n + ')' })); }); box.appendChild(ul); }
    box.appendChild(h('p', { class: 'small muted', 'data-notr': '1', text: t.upd + ': ' + ds(DOC.updatedAt) }));
  }
  function render(el) { var box = h('div', { class: 'fc-ledger' }); el.appendChild(box); draw(box); if (!DOC) load().then(function () { if (document.body.contains(box)) draw(box); });
    var again = function () { if (document.body.contains(box)) draw(box); }; root.addEventListener('hub:lang', again); return function () { root.removeEventListener('hub:lang', again); }; }
  /* scenario state -> store: data/scenario.json (written by the ledger job) is copied into hub.scenario.v1, the key portfolio alerts already read (palerts.scenarioEvents).
     This file is its only writer; the key is re-fetchable data, so the backup skips it. Written only when a version changed. */
  function syncScenario() { if (!root.fetch || !/^https?:$/.test((root.location || {}).protocol || '') || !Hub.util || !Hub.util.store) return Promise.resolve(null);
    return root.fetch('data/scenario.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      var S = j && j.stores && j.stores['hub.scenario.v1']; if (!S || !S.by) return null; var cur = Hub.util.store.get('hub.scenario.v1', null), chg = !cur || !cur.by || Object.keys(S.by).some(function (k) { return !cur.by[k] || cur.by[k].ver !== S.by[k].ver; });
      if (chg) { var ok = Hub.util.store.set('hub.scenario.v1', { by: S.by, at: Date.now(), src: j.publishedAt }); if (ok === false && Hub.util.errors) Hub.util.errors.log('scenario-sync', 'store write refused'); } return S; })
      .catch(function (e) { if (Hub.util && Hub.util.errors) Hub.util.errors.log('scenario-sync', e && e.message || String(e)); return null; }); }
  if (root.document && !root.HUB_HEADLESS) { setTimeout(syncScenario, 4000); setInterval(syncScenario, 30 * 60 * 1000); }
  var P = { area: 'research', id: 'forecast-ledger', order: 30, title: { en: T.en.title, fa: T.fa.title }, render: render };
  Hub.fcLedgerUI = { syncScenario: syncScenario, render: render, area: P };   // parked for area.js to adopt when this file loads first
  if (Hub.area && Hub.area.provide) Hub.area.provide('research', P);
})(typeof window !== 'undefined' ? window : globalThis);
