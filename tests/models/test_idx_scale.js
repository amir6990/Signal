/* Index rows at 1/10 or 10x scale from the TSETMC history endpoint (found 2026-12-14 in 71 sector indices).
 * signals.fixIdxScale cuts the series at one-day x10 / ÷10 breaks and brings every piece to the scale of the newest row from the
 * live index list (rows with a `live` key), or with none, to the scale of most of the last 250 rows. Real moves are never touched.
 * Run: node tests/models/test_idx_scale.js   (exit code 1 on any failure) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HUB = path.join(__dirname, '..', '..', 'hub');
const win = { console, Date, Math, JSON, Promise, setTimeout, clearTimeout, setInterval() { return 0; } };
win.window = win; win.globalThis = win; win.self = win;
const ctx = vm.createContext(win);
['js/core/fin.js', 'js/models/signals.js'].forEach(f => {
  try { vm.runInContext(fs.readFileSync(path.join(HUB, f), 'utf8'), ctx, { filename: f }); }
  catch (e) { if (!/util|store|document|of undefined/.test(e.message)) throw e; }
});
const S = win.Hub.signals; let fails = 0;
function ok(name, c, info) { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + name + (info ? ': ' + info : '')); }
ok('fixIdxScale loaded', S && typeof S.fixIdxScale === 'function');
const mk = (vals, liveAt) => vals.map((v, i) => { const r = { date: 20260100 + i, close: v, high: v * 1.01, low: v * 0.99 }; if (liveAt === i) r.live = 0; return r; });
const cl = r => r.rows.map(x => Math.round(x.close));

let r = S.fixIdxScale(mk([1000, 1010, 101, 1020, 1030]));
ok('a single shifted day is scaled back', JSON.stringify(cl(r)) === '[1000,1010,1010,1020,1030]' && r.fixed === 1 && r.breaks === 2, JSON.stringify(cl(r)));
ok('high and low move with close', Math.abs(r.rows[2].high - 1020.1) < 0.01);
r = S.fixIdxScale(mk(Array.from({ length: 300 }, (_, i) => i >= 100 && i < 160 ? (1000 + i) / 10 : 1000 + i)));
ok('a long shifted run (60 rows) between two breaks is scaled back', r.fixed === 60 && r.rows.every((x, i) => Math.abs(x.close - (1000 + i)) < 1e-6));
r = S.fixIdxScale(mk([10000, 10100, 1010, 1020, 1030, 10400], 5));
ok('the live row sets the scale', JSON.stringify(cl(r)) === '[10000,10100,10100,10200,10300,10400]');
r = S.fixIdxScale(mk([10000, 10100, 10200, 1030, 1040], 4));
ok('an open shifted tail before a live row of the same scale: old rows follow the live scale', JSON.stringify(cl(r)) === '[1000,1010,1020,1030,1040]', JSON.stringify(cl(r)));
r = S.fixIdxScale(mk([1000, 1050, 1103, 1048, 1700, 1720]));
ok('real moves (even x1.6) are left alone', r.fixed === 0 && r.breaks === 0);
r = S.fixIdxScale(mk(Array.from({ length: 300 }, (_, i) => i < 280 ? 500 + i : 50 + i / 10)));
ok('no live row: the scale of most of the last 250 rows wins', Math.round(r.rows[299].close) === 799 && Math.round(r.rows[0].close) === 500);
const before = mk([1000, 100, 1010]); S.fixIdxScale(before);
ok('the input rows are not changed', before[1].close === 100);
ok('empty input', S.fixIdxScale([]).rows.length === 0 && S.fixIdxScale(null).fixed === 0);
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
