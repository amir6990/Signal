/* دیده‌بان بازار · Excel export shared by the pages: ExcelJS (market/vendor/exceljs.min.js, MIT) is loaded only on the first
 * export. A sheet is [name, headers, rows, percent columns (1-based)]; the file is saved through the browser's own download. */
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
  function book(X, sheets, info) {
    var wb = new X.Workbook(); wb.creator = 'دیده‌بان بازار'; wb.created = new Date();
    sheets.forEach(function (s) {
      var ws = wb.addWorksheet(String(s[0]).slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
      ws.addRow(s[1]); ws.getRow(1).font = { bold: true };
      s[2].forEach(function (x) { ws.addRow(x); });
      s[1].forEach(function (h, i) { ws.getColumn(i + 1).width = Math.min(48, Math.max(10, String(h).length + 2)); });
      (s[3] || []).forEach(function (ci) { ws.getColumn(ci).numFmt = '0.0%'; });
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
  window.MKX = { lib: lib, book: book, exportBtn: exportBtn };
})();
