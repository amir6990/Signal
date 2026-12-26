/* IPO Desk full records (ipo-desk/data/ipo-detail.json): every value names a source that exists, every symbol is in the list,
 * no number is NaN, and the browser copy (ipo-detail.js) matches the JSON. Run: node tests/ipo/test_ipo_detail.js */
const fs = require('fs'), path = require('path');
const R = path.resolve(__dirname, '../../ipo-desk/data');
const det = JSON.parse(fs.readFileSync(path.join(R, 'ipo-detail.json'), 'utf8')), base = JSON.parse(fs.readFileSync(path.join(R, 'ipo-data.json'), 'utf8'));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const syms = new Set(base.rows.map((r) => r.sym));
for (const [s, r] of Object.entries(det.rows)) {
  ok(syms.has(s), 'symbol in the list: ' + s);
  for (const [k, c] of Object.entries(r.f)) {
    ok(det.src[c.s], s + '.' + k + ' source ' + c.s);
    ok(!(typeof c.v === 'number' && !isFinite(c.v)), s + '.' + k + ' finite');
    ok(c.v !== null && c.v !== '', s + '.' + k + ' not empty');
  }
  if (r.perf) ok(det.src[r.perf.s], s + ' performance source');
}
for (const [id, s] of Object.entries(det.src)) { ok(s.t && s.kind && s.at, 'source ' + id + ' has title, kind and date'); if (s.u) ok(/^https:\/\//.test(s.u), 'source ' + id + ' https'); }
const js = fs.readFileSync(path.join(R, 'ipo-detail.js'), 'utf8'); const m = js.match(/window\.IPO_DETAIL=(.*);\s*$/s);
ok(m && JSON.stringify(JSON.parse(m[1])) === JSON.stringify(det), 'browser copy matches');
console.log(fail ? 'FAILED ' + fail : 'ipo-detail: ' + Object.keys(det.rows).length + ' records, ' + Object.values(det.rows).reduce((a, r) => a + Object.keys(r.f).length, 0) + ' sourced values, all good');
process.exit(fail ? 1 : 0);
