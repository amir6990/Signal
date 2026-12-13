// loads the real ExcelJS bundle and the hub's Excel helper, builds the desk sheets from hub/data/actiondesk.json, writes and re-reads the workbook
const fs = require('fs'), path = require('path'), vm = require('vm');
const R = process.argv[2] || path.resolve(__dirname, '../..');
const g = global; g.window = g; g.self = g;
const run = f => vm.runInThisContext(fs.readFileSync(path.join(R, f), 'utf8'), { filename: f });
g.ExcelJS = require(path.join(R, 'hub/vendor/exceljs.min.js'));
g.Hub = { util: { store: { get: (k, d) => k === 'hub.actiondesk.v1' ? JSON.parse(fs.readFileSync(path.join(R, 'hub/data/actiondesk.json'), 'utf8')).stores[k] : d } } };
run('hub/js/core/xl.js'); run('hub/js/models/actiondesk.js');
const D = g.Hub.actionDesk.data(); if (!D || !D.items.length) throw new Error('no desk data');
const b = g.Hub.xl.book(g.ExcelJS, 'Trading'); g.Hub.actionDesk.excel(b);
b.wb.xlsx.writeBuffer().then(async buf => {
  const wb2 = new g.ExcelJS.Workbook(); await wb2.xlsx.load(buf);
  const names = wb2.worksheets.map(w => w.name); console.log('sheets', names.join(' | '), 'bytes', buf.length);
  const ws = wb2.worksheets[0]; let rows = 0; ws.eachRow(() => rows++); console.log('desk rows', rows, 'items', D.items.length);
  for (const n of ['میز اقدام', 'سابقهٔ قاعده‌ها', 'دفتر پیش‌بینی', 'بدون اقدام']) if (!names.includes(n)) throw new Error('missing sheet ' + n);
  if (rows < D.items.length) throw new Error('desk sheet is short');
  console.log('first rows:'); for (let r = 1; r <= 6; r++) console.log(r, JSON.stringify(ws.getRow(r).values).slice(0, 220));
  console.log('PASS');
}).catch(e => { console.error('FAIL', e); process.exit(1); });
