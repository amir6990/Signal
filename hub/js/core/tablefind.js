/* Hub.tablefind — search + column-sort on EVERY read-only data table in the app (auto-attached; no per-screen wiring).
   Skips editable tables (inputs/selects inside), heat-maps, tables <8 rows, and anything marked data-nofind. */
(function () {
  'use strict';
  var MIN = 8, view = null, timer = null, busy = false;
  function norm(s) { return String(s || '').replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; }).replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 1776; }).replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').toLowerCase(); }
  function num(s) { var t = norm(s).replace(/[,٬\s%]/g, ''); var m = t.match(/^[-+−]?\d+(\.\d+)?/); return m ? parseFloat(m[0].replace('−', '-')) : NaN; }
  function eligible(t) {
    if (t.getAttribute('data-nofind') != null || t.getAttribute('data-find') === 'on' || t.classList.contains('heat')) return false;
    var tb = t.tBodies && t.tBodies[0]; if (!tb || tb.rows.length < MIN) return false;
    if (t.querySelector('input, select, textarea')) return false;
    return true;
  }
  function attach(t) {
    t.setAttribute('data-find', 'on');
    var tb = t.tBodies[0], rows = Array.prototype.slice.call(tb.rows);
    var bar = document.createElement('div'); bar.className = 'tfind'; bar.setAttribute('dir', 'rtl');
    var inp = document.createElement('input'); inp.type = 'search'; inp.className = 'f-text'; inp.placeholder = 'جستجو در این جدول…'; inp.setAttribute('aria-label', 'جستجو در جدول');
    var cnt = document.createElement('span'); cnt.className = 'small muted';
    bar.appendChild(inp); bar.appendChild(cnt);
    var host = t.closest('.grid-wrap, .tbl-wrap, .scroll') || t; host.parentNode.insertBefore(bar, host);
    var colF = {}, txt = rows.map(function (r) { return norm(r.textContent); });
    function run() {
      var q = norm(inp.value).trim().split(/\s+/).filter(Boolean), n = 0;
      rows.forEach(function (r, i) { var ok = q.every(function (w) { return txt[i].indexOf(w) >= 0; }); if (ok) Object.keys(colF).forEach(function (c) { var f = colF[c], v = r.cells[c] ? r.cells[c].textContent.trim() : ''; if (f.eq && v !== f.eq) ok = false; if (f.has && norm(v).indexOf(f.has) < 0) ok = false; }); r.style.display = ok ? '' : 'none'; if (ok) n++; });
      cnt.textContent = q.length ? (n + ' از ' + rows.length) : (rows.length + ' ردیف');
    }
    inp.addEventListener('input', run); run();
    /* per-column filters: a drop-down for columns with few distinct values (horizon, group, direction, status), a text box otherwise */
    var hr = t.tHead ? t.tHead.rows[t.tHead.rows.length - 1] : null;
    if (hr) { var fr = document.createElement('tr'); fr.className = 'tf-row';
      Array.prototype.forEach.call(hr.cells, function (th, c) { var td = document.createElement('th'), vals = {}, nv = 0; rows.forEach(function (r) { var v = r.cells[c] ? r.cells[c].textContent.trim() : ''; if (v && !vals[v]) { vals[v] = 1; nv++; } });
        var ctl; if (nv >= 1 && nv <= 12) { ctl = document.createElement('select'); var o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'همه'; ctl.appendChild(o0); Object.keys(vals).sort(function (a, b) { return a.localeCompare(b, 'fa'); }).forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v.length > 28 ? v.slice(0, 28) + '…' : v; ctl.appendChild(o); }); ctl.addEventListener('change', function () { colF[c] = { eq: ctl.value }; run(); }); }
        else { ctl = document.createElement('input'); ctl.type = 'search'; ctl.placeholder = '…'; ctl.addEventListener('input', function () { colF[c] = { has: norm(ctl.value).trim() }; run(); }); }
        ctl.className = 'tf-ctl'; ctl.setAttribute('aria-label', 'فیلتر ستون ' + th.textContent.trim()); td.appendChild(ctl); fr.appendChild(td); });
      hr.parentNode.appendChild(fr); }
    var dir = {};
    var ths = hr ? Array.prototype.slice.call(hr.cells) : [];
    ths.forEach(function (th, c) {
      th.style.cursor = 'pointer'; th.title = 'مرتب‌سازی'; th.setAttribute('aria-sort', 'none');
      th.addEventListener('click', function () {
        dir[c] = dir[c] === 1 ? -1 : 1; ths.forEach(function (x) { x.setAttribute('aria-sort', 'none'); }); th.setAttribute('aria-sort', dir[c] === 1 ? 'ascending' : 'descending');
        var keyed = rows.map(function (r, i) { var s = r.cells[c] ? r.cells[c].textContent : ''; return { r: r, i: i, s: norm(s), n: num(s) }; });
        var numeric = keyed.filter(function (k) { return !isNaN(k.n); }).length > keyed.length / 2;
        keyed.sort(function (a, b) { var x, y; if (numeric) { x = isNaN(a.n) ? -Infinity : a.n; y = isNaN(b.n) ? -Infinity : b.n; return (x - y) * dir[c] || a.i - b.i; } return a.s.localeCompare(b.s, 'fa') * dir[c] || a.i - b.i; });
        keyed.forEach(function (k) { tb.appendChild(k.r); }); rows = keyed.map(function (k) { return k.r; }); txt = rows.map(function (r) { return norm(r.textContent); });
      });
    });
  }
  function scan() { if (busy) return; busy = true; try { var root = view || document; Array.prototype.forEach.call(root.querySelectorAll('table'), function (t) { if (t.getAttribute('data-find') !== 'on' && eligible(t)) { try { attach(t); } catch (e) { if (window.console) console.error('tablefind: ' + e.message); } } }); } finally { busy = false; } }
  function later() { clearTimeout(timer); timer = setTimeout(scan, 250); }
  function init() { view = document.getElementById('view'); if (!view || typeof MutationObserver === 'undefined') return; new MutationObserver(function () { if (!busy) later(); }).observe(view, { childList: true, subtree: true }); scan(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.Hub = window.Hub || {}; Hub.tablefind = { scan: scan };
})();
