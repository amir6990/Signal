// The 12-month trend (information only): the page's section and Excel sheets (market/trend.js), what forecast.mjs copies, and that the
// published file holds no price. No network. Usage: node tests/market/test_trend.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TR = require('../../market/trend.js'), FC = await import(path.join(ROOT, 'scripts', 'market', 'forecast.mjs'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'market/data/engine/trend.json'), 'utf8')), rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/market/engine/desk/tsmom-record.json'), 'utf8'));
const X = { b: (x, c) => '<b class="' + (c || '') + '">' + x + '</b>', fa: (x) => String(x), num: (x, d) => (typeof x === 'number' ? x.toFixed(d || 0) : '—'), pct: (x, d) => (x * 100).toFixed(d == null ? 2 : d) + '%', esc: (x) => String(x).replace(/</g, '&lt;'),
  tone: (x) => (x > 0 ? 'up' : 'down'), symCell: (s) => '<i>' + s + '</i>', row: () => null, panel: () => '', S: { open: {} },
  tbl: (c, R) => '<table>' + R.map((r, i) => '<tr>' + c.map((q) => '<td>' + q.f(r, i) + '</td>').join('') + '</tr>').join('') + '</table>' };
const bad = (h) => /undefined|NaN|\[object|Infinity/.test(h), copy = (o) => Object.assign(JSON.parse(JSON.stringify(T)), o);

ok(TR.ok(T) && T.line === 0.015 && T.shares.length === T.n && T.shares.filter((r) => r[2] > 0).length === T.pos, 'the file: chance limit 1.5%, the shares and the positive count agree');
ok(T.shares.every((r) => r.length === 4 && Math.abs(r[2]) < 200) && !/"(px|price|close|vol)"/.test(JSON.stringify(T)), 'the file holds trend and volatility per share, never a price');
let h = TR.html(T, X);
ok(h.includes('فقط برای اطلاع است و در هیچ سیگنالی وزن ندارد') && !bad(h), 'the section opens with what it is: information, no weight in any signal');
const any = T.watch.shares.ok || Object.values(T.watch.cls).some((c) => c.ok);
ok(h.includes('هیچ گروهی همهٔ شر') === !any, "the verdict words follow today's test");
ok((h.match(/<i>/g) || []).length === Math.min(20, T.n) && h.includes('data-k="trall"'), 'the ten strongest and the ten weakest first, the rest behind one button');
X.S.open = { trall: true }; ok((TR.html(T, X).match(/<i>/g) || []).length === T.n, 'one tap opens every share'); X.S.open = {};
const p = copy({}); p.watch.shares.ok = true; Object.values(p.watch.cls).forEach((c) => { c.ok = true; c.fails = []; }); h = TR.html(p, X);
ok(h.includes('تصمیم جداگانه می‌خواهد') && h.includes('وزن ندارد') && !bad(h), 'a class that passes later is said on the page and still gets no weight by itself');
ok(!bad(TR.html(copy({ mon: [], log: [], pos: 10 }), X)) && TR.html(null, X).includes('ساخته نشده') && TR.html({ v: 1 }, X).includes('ساخته نشده'), 'without data the section says so');
const SH = TR.sheets(T, X); ok(SH.length === 2 && SH.every((s) => s[2].length && s[2].every((r) => r.length === s[1].length)) && TR.sheets(null, X).length === 0, 'Excel: every row has as many cells as the header');
ok(FC.build({ now: 0, trend: T }).tsm.shares.length === T.n && FC.build({ now: 0, trend: null }).tsm === undefined && FC.build({ now: 0, trend: { v: 1 } }).tsm === undefined, 'forecast.json: the whole file when it is good, nothing otherwise');

/* the whole page with the section open */
const J = require('../../market/jcal.js'), at = {}, W = { MK: { fa: X.fa, num: X.num, pct: X.pct, esc: X.esc, tone: X.tone, b: X.b, toman: String, get: () => Promise.resolve(JSON.parse(JSON.stringify(FC.build({ now: 0, trend: T })))) }, MKJ: J, location: { hash: '#/fc' }, addEventListener: () => {},
  localStorage: { getItem: () => null, setItem: () => {} }, document: { addEventListener: () => {}, getElementById: () => null, activeElement: null, hidden: false }, fetch: () => Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve(null) }), Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, setInterval: () => 0, isFinite, encodeURIComponent, decodeURIComponent };
W.window = W; vm.createContext(W); for (const f of ['trend.js', 'verdict.js', 'forecast.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', f), 'utf8'), W);
at.innerHTML = ''; at.contains = () => true; const MF = W.MarketForecast; MF._s.tab = 'more'; MF._s.more = 'trend'; MF.render(['fc'], at, { asOf: () => null, bySym: () => null }); await new Promise((r) => setTimeout(r, 60));
ok(at.innerHTML.includes('روند ۱۲ ماهه فقط برای اطلاع است') && !bad(at.innerHTML), 'the page: «بیشتر ← روند ۱۲ ماهه» draws the section');
ok(MF._sheets().filter((q) => /روند ۱۲ ماهه/.test(q[0])).length === 2, 'the page: both sheets are in its Excel file');
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, at.innerHTML);

/* the record says what the plan asked for */
const zero = ['short', 'weekly', 'feature'].every((k) => rec.add[k].p > 0.017);
ok(rec.shares && ['market', 'industry', 'gold', 'fx'].every((c) => rec.cls[c].fails.length) && zero, 'record: every class failed and no addition to the present signals passed');
const src = ['desk.py', 'forecast.js', 'medium.js', 'medium.py'].map((f) => ['scripts/market/engine/desk/', 'scripts/market/engine/desk/run/', 'market/'].map((d) => path.join(ROOT, d, f)).find((q) => fs.existsSync(q))).filter(Boolean);
ok(src.every((f) => !/\btsm\b/.test(fs.readFileSync(f, 'utf8').replace(/AltisTrend\.\w+\(F\.tsm, medX\(\)\)/g, ''))), 'nothing that makes an order reads the trend');
console.log(n + ' checks passed');
