/* Altis · Excel export shared by the pages: ExcelJS (market/vendor/exceljs.min.js, MIT) is loaded only on the first
 * export. A sheet is [name, headers, rows, percent columns (1-based)]; the file is saved through the browser's own download.
 * A cell is a plain value, {v, f} (a number with its own format) or {t, u} (a text with a link).
 * The export button of the pages that have none of their own is put on the page by market/export.js. */
(function () {
  'use strict';
  var XL = null;
  function lib() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (XL) return XL;
    XL = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'vendor/exceljs.min.js';
      s.onload = function () { window.ExcelJS ? ok(window.ExcelJS) : no(new Error('ExcelJS')); };
      s.onerror = function () { XL = null; no(new Error('ExcelJS')); };
      document.head.appendChild(s);
    });
    return XL;
  }
  /* ---------- helpers for the pages' sheets ---------- */
  function n(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function p(v) { return n(v) == null ? null : { v: v, f: '0.00%' }; }
  // 20261221 or '2026-12-21…' → '1405/09/30' (Latin digits, so the column sorts as dates)
  function j(d) {
    var J = window.MKJ, x = typeof d === 'number' ? d : +String(d == null ? '' : d).slice(0, 10).replace(/-/g, '');
    var g = J && x > 19500101 ? J.gd(x) : null; return g == null ? null : J.toJ(g);
  }
  function link(t, u) { return u ? { t: String(t == null ? '' : t), u: u } : t; }
  // columns: [header, value(row, i), 'p' for percent]
  function sheet(name, cols, rows) {
    return [name, cols.map(function (c) { return c[0]; }), (rows || []).map(function (r, i) { return cols.map(function (c) { var v = c[1](r, i); return c[2] === 'p' ? p(v) : typeof v === 'number' ? n(v) : v === undefined ? null : v; }); }), []];
  }
  // label and value rows: [label, value, unit]
  function kv(name, rows) { return [name, ['شرح', 'مقدار', 'واحد'], rows.filter(Boolean).map(function (r) { var v = r[1]; return [r[0], v === undefined || (typeof v === 'number' && !isFinite(v)) ? null : v, r[2] || '']; }), []]; }

  // one number format for a column, from the size of its middle value; the cell always keeps the full number
  function fmtOf(a) {
    if (!a.some(function (v) { return v % 1; })) return '#,##0';
    var s = a.map(Math.abs).filter(Boolean).sort(function (x, y) { return x - y; }), m = s[s.length >> 1];
    return m < 1 ? '0.0000' : m < 1000 ? '#,##0.00' : '#,##0';
  }
  function book(X, sheets, info) {
    var wb = new X.Workbook(), used = {}; wb.creator = 'Altis'; wb.created = new Date();
    sheets.forEach(function (s) {
      // Excel refuses these characters in a sheet name, names over 31 characters and two sheets with one name
      var base = String(s[0]).replace(/[:\\\/?*\[\]]/g, ' ').slice(0, 31), nm = base, k = 2; while (used[nm]) nm = base.slice(0, 27) + ' ' + k++; used[nm] = 1;
      var ws = wb.addWorksheet(nm, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] }), pc = s[3] || [], perCell = s[1][0] === 'شرح' && s[1][1] === 'مقدار';
      ws.addRow(s[1]); ws.getRow(1).font = { bold: true };
      var W = s[1].map(function (h) { return String(h).length; }), N = s[1].map(function () { return []; });
      s[2].forEach(function (x) {
        var row = ws.addRow(x.map(function (c) { return c && typeof c === 'object' ? ('u' in c ? { text: c.t || c.u, hyperlink: c.u } : c.v) : c; }));
        if (perCell) row.getCell(1).alignment = { horizontal: 'right', readingOrder: 'rtl' };   // «EPS …» would start from the left
        x.forEach(function (c, i) {
          var o = c && typeof c === 'object', v = o ? ('u' in c ? c.t : c.v) : c, cell;
          if (o || (perCell && typeof v === 'number')) { cell = row.getCell(i + 1); if (o && 'u' in c) cell.font = { color: { argb: 'FF0563C1' }, underline: true }; else cell.numFmt = c && c.f || fmtOf([v]); }
          else if (typeof v === 'number') N[i].push(v);
          W[i] = Math.max(W[i], typeof v === 'number' ? Math.round(Math.abs(v)).toString().length * 1.35 + 2 : String(v == null ? '' : v).length);
        });
      });
      s[1].forEach(function (h, i) {
        var col = ws.getColumn(i + 1); col.width = Math.min(60, Math.max(10, W[i] + 2));
        if (pc.indexOf(i + 1) >= 0) ws.eachRow(function (r, k) { if (k > 1) r.getCell(i + 1).numFmt = '0.0%'; });
        else if (N[i].length && !perCell) { var f = fmtOf(N[i]); ws.eachRow(function (r, k) { var c = r.getCell(i + 1); if (k > 1 && typeof c.value === 'number' && !(c.numFmt && c.numFmt !== 'General')) c.numFmt = f; }); }
      });
      if (s[2].length && !perCell) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: s[2].length + 1, column: s[1].length } };
    });
    if (info && info.length) {
      var ws = wb.addWorksheet('منبع', { views: [{ rightToLeft: true }] });
      info.forEach(function (x) { ws.addRow(x); }); ws.getColumn(1).width = 30; ws.getColumn(2).width = 70;
    }
    return wb;
  }
  function save(buf, name) {
    var a = document.createElement('a'), u = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.href = u; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
  }
  // btn: the pressed button (disabled while the file is made); make(): returns {sheets, info, name}
  function exportBtn(btn, make) {
    btn.disabled = true; var t0 = btn.textContent; btn.textContent = 'در حال ساخت…';
    lib().then(function (X) { var m = make(); return book(X, m.sheets, m.info).xlsx.writeBuffer().then(function (buf) { save(buf, m.name); }); })
      .then(function () { btn.textContent = t0; btn.disabled = false; }, function () { btn.textContent = 'ساخته نشد'; btn.disabled = false; setTimeout(function () { btn.textContent = t0; }, 4000); });
  }
  window.MKX = { lib: lib, book: book, exportBtn: exportBtn, n: n, p: p, j: j, link: link, sheet: sheet, kv: kv };
})();
