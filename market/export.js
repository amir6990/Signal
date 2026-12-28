/* Altis · «خروجی اکسل» on every page of the menu.
 * Each page file has an xl(route) that returns { name, sheets, info } for what the page shows now (its tab, search, filters
 * and order, with all the rows), or null while its data is not there. This file puts one button at the head of the page and
 * saves the file through market/xlsx.js. «سیگنال», «پیش‌بینی» and «اوراق و اخزا» have a button of their own and are left alone;
 * «فرستادن داده» is a settings page with no table. */
(function () {
  'use strict';
  var PAGES = { '': 'MarketPlatform', watch: 'MarketPages', map: 'MarketPages', tape: 'MarketPages', filters: 'MarketPages', rank: 'MarketPages', sym: 'MarketPages',
    ta: 'MarketTA', fa: 'MarketFundamental', opt: 'MarketOptions', funds: 'MarketFunds', fw: 'MarketFundWatch', com: 'MarketCommodity', mf: 'AltisFlow' };
  var TITLE = 'خروجی اکسل';
  function route() { return (location.hash || '').replace(/^#\/?/, '').split('/').map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } }); }
  function source() { var X = window[PAGES[route()[0]] || '']; return X && typeof X.xl === 'function' ? X : null; }
  function stamp() {
    var z = new Date(Date.now() + 3.5 * 36e5), d = z.getUTCFullYear() * 1e4 + (z.getUTCMonth() + 1) * 100 + z.getUTCDate(), t = ('0' + z.getUTCHours()).slice(-2) + ('0' + z.getUTCMinutes()).slice(-2);
    return { j: window.MKX.j(d) || String(d), t: t };
  }
  function make() {
    var X = source(), o = X && window.MKX ? X.xl(route()) : null; if (!o || !o.sheets || !o.sheets.length) return null;
    var s = stamp();
    return { sheets: o.sheets, name: 'altis-' + o.name + '-' + s.j.replace(/\//g, '') + '-' + s.t + '.xlsx', info: (o.info || []).concat([['ساخت فایل', s.j + ' ' + s.t.slice(0, 2) + ':' + s.t.slice(2)]]) };
  }
  function say(b, t) { b.textContent = t; setTimeout(function () { b.textContent = TITLE; }, 4000); }
  // the page's own first heading takes the button; a page that starts without one (the home page) gets a thin row above it
  function place() {
    var v = document.getElementById('view'); if (!v || !source() || v.querySelector('[data-xl]')) return;
    var f = v.firstElementChild; if (!f || f.classList.contains('boot') || f.classList.contains('empty')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm xl'; b.setAttribute('data-xl', ''); b.textContent = TITLE;
    var h = f.classList.contains('pagehd') ? f : f.querySelector('.symhd, .hd');
    if (!h) { h = document.createElement('div'); h.className = 'span12 xlbar'; v.insertBefore(h, f); }
    h.classList.add('hasxl'); h.appendChild(b);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-xl]'); if (!b || b.disabled) return;
    var o; try { o = make(); } catch (x) { if (window.console) console.error('export: ' + (x && x.message)); say(b, 'ساخته نشد'); return; }
    if (!o) { say(b, 'هنوز داده‌ای برای خروجی نیست'); return; }
    window.MKX.exportBtn(b, function () { return o; });
  });
  var v = document.getElementById('view');
  if (v && window.MutationObserver) new MutationObserver(place).observe(v, { childList: true });
  place();
  window.AltisExport = { make: make, pages: PAGES };
})();
