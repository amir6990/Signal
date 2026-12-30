// Altis Macro: the page's calculations against values computed independently in Python, and the files the page is made of. Offline.
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'macro'), require = createRequire(import.meta.url), E = require(path.join(root, 'engine.js'));
let bad = 0; const ok = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) bad++; }, near = (a, b, t) => Math.abs(a - b) <= (t || 1e-6) * Math.max(1, Math.abs(b));
const D = JSON.parse(fs.readFileSync(path.join(root, 'data.js'), 'utf8').replace(/^window\.MACRO=/, '').replace(/;\s*$/, '')), S = D.series;
for (const id of ['ir_sci', 'ir_cpi', 'ir_usd', 'ir_gold18', 'ir_coin', 'w_brent', 'w_gold', 'w_copper', 'ecb_eurusd', 'oe_USA', 'ecb_hicp', 'oe_G20', 'oe_IND', 'ust10', 'effr']) {
  const m = D.models[id], f = E.forecast(id, S, m, '2026-12'); ok(id + ' path equals the Python reference', f.last === m.last && f.rows.every((r, i) => near(r.lc, m.center[i], 1e-5)));
  ok(id + ' ranges are ordered', f.rows.every((r) => r.q.every((v, i) => !i || v >= r.q[i - 1])));
}
const base = E.iran(S, D.models.sci_cond, 3.3), more = E.iran(S, D.models.sci_cond, 3.3, .06), i0 = base.rows.findIndex((r) => r.p === '1405-12'), i1 = base.rows.findIndex((r) => r.p === '1406-08');
ok('extra money leaves 1405 alone', near(more.rows[i0].idx, base.rows[i0].idx, 1e-9)); ok('and lifts Aban 1406 by 8/12 of the yearly effect', near(Math.log(more.rows[i1].idx / base.rows[i1].idx), .04, 1e-9));
const ix = Object.fromEntries(S.ir_sci_idx.data), l = S.ir_sci_idx.data.at(-1), n = E.needed(S, 58.8), left = 12 - +l[0].slice(5);
ok('monthly inflation needed for the IMF figure', n.n === left && near(Math.pow(1 + n.m / 100, left) * l[1], ix[(+l[0].slice(0, 4) - 1) + '-12'] * 1.588, 1e-9));
ok('the leading index agrees with the published yearly rate', near((l[1] / ix[(+l[0].slice(0, 4) - 1) + l[0].slice(4)] - 1) * 100, S.ir_sci_yoy.data.at(-1)[1], .1 / 90));
// ---- the estimate of the Central Bank figure, and the whole stock market
const B = E.bridge(S); ok('the estimate exists only while the Central Bank is a month behind, and is ordered', S.ir_cpi_idx.data.at(-1)[0] < l[0] ? B && B.p === E.per(S.ir_cpi_idx.data.at(-1)[0], 1) && B.lo < B.y && B.y < B.hi : !B);
{ const T = JSON.parse(JSON.stringify(S)), c = T.ir_cpi_idx.data.at(-1); E.lay(T, { pts: { ir_cpi_idx: { [E.per(c[0], 1)]: c[1] * 1.06 } } }); ok('and goes away when the Central Bank publishes', E.per(c[0], 1) < l[0] || !E.bridge(T)); }
const mk = D.models.mkt.h[9], r = E.market(mk, Math.log(1.41), Math.log(1.49)); ok('stock index given dollar and prices', near(r.c, (Math.exp(mk.a + mk.b * Math.log(1.41)) - 1) * 100, 1e-9) && near(r.real, ((1 + r.c / 100) / 1.49 - 1) * 100, 1e-9) && r.lo < r.c && r.c < r.hi && near(r.one, 41, 1e-9));
ok('calendar', String(E.g2j(2026, 12, 27)) === '1405,10,6' && String(E.g2j(2025, 3, 20)) === '1403,12,30' && String(E.g2j(2025, 3, 21)) === '1404,1,1');
// ---- the cloud file over the built-in data, and lateness
const T = JSON.parse(JSON.stringify(S)), l0 = T.ir_cpi_idx.data.at(-1), nx = E.per(l0[0], 1); E.lay(T, { pts: { ir_cpi_idx: { [nx]: l0[1] * 1.05 }, ir_sci_yoy: { [E.per(l[0], 1)]: 90 } } });
ok('a newer index brings its monthly, yearly and twelve-month rates', T.ir_cpi_m.data.at(-1)[0] === nx && near(T.ir_cpi_m.data.at(-1)[1], 5, 1e-6) && T.ir_cpi_yoy.data.at(-1)[0] === nx && T.ir_cpi_avg.data.at(-1)[0] === nx);
ok('forecasts start from the newest month', E.view('ir_cpi', T, D.models.ir_cpi, '2027-01').last === nx);
{ const p = E.per(l[0], 1), v = T.ir_sci_idx.data.at(-1); ok('a new Statistical Centre rate carries its index, forecast and scenario forward', v[0] === p && near(v[1], ix[E.per(p, -12)] * 1.9, 1e-9) && E.view('ir_sci', T, D.models.ir_sci, '2027-01').last === p && E.iran(T, D.models.sci_cond, 3.3).rows[0].p === E.per(p, 1)); }
const d1 = Date.UTC(2026, 11, 29); ok('nothing late on the day it was built', ['ir_cpi_yoy', 'ir_sci_yoy', 'ir_pmi_econ', 'ir_m2_yoy', 'ir_ib', 'ir_usd'].every((k) => E.late(k, S, d1) <= 0)); ok('and late three months on', ['ir_cpi_yoy', 'ir_sci_yoy', 'ir_pmi_econ', 'ir_ib'].every((k) => E.late(k, S, d1 + 90 * 864e5) > 0));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]).filter((u) => !/^https?:/.test(u));
ok('every file of the page exists', refs.every((u) => fs.existsSync(path.join(root, u.split('?')[0])))); ok('the offline list matches the page', refs.filter((u) => /\?v=/.test(u)).every((u) => sw.includes(JSON.stringify(u))));
const C = require(path.join(root, 'content.js')) && 0 || (() => { const w = {}; new Function('window', fs.readFileSync(path.join(root, 'content.js'), 'utf8'))(w); return w.MC; })(), V = D.events;
ok('every event on the map has its tests', C.events.every((e) => e.fixed || e.sides.every((s) => V.tests.some((x) => x.ev === s.t)))); ok('every tested asset has a name', V.tests.every((x) => C.assets[x.a])); ok('every industry is written in full', C.ind.length >= 12 && C.ind.every((x) => ['n', 'v', 'say', 'sale', 'cost', 'left', 'cash'].every((k) => x[k])));
ok('no name of an earlier project in what people read', !/Finance ?- ?Site|Finance Hub/i.test(['app.js', 'content.js', 'data.js', 'index.html'].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('')));
ok('no key, token or BrsApi address in the page', !/brsapi|api[_-]?key|token=/i.test(['app.js', 'engine.js', 'content.js', 'xlsx.js'].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('')));
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
