// Economic Intelligence: back-test of the pre-registered early-warning detectors (docs/intel/preregistration.md v0.1).
// Reads weekly bars from hub/data/tse.json (hub.longview.v1). Writes docs/intel/backtest-result.json and prints a table.
import fs from 'node:fs'; import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../hub/js/core/intel/detect.js');
const LV = JSON.parse(fs.readFileSync('hub/data/tse.json', 'utf8')).stores['hub.longview.v1'].data;
const MAP = JSON.parse(fs.readFileSync('hub/data/intel/transmission-map.json', 'utf8'));
const S = { TEDPIX: ['شاخص کل بورس', 'equity_ir'], EW: ['شاخص هم‌وزن بورس', 'equity_ir'], USD: ['دلار آزاد تهران', 'fx_ir'], USDT: ['تتر (USDT)', 'fx_ir'], EUR: ['یورو', 'fx_ir'], AED: ['درهم امارات', 'fx_ir'],
  COIN: ['سکه امامی', 'gold_ir'], GOLD18: ['طلای ۱۸ عیار', 'gold_ir'], OUNCE: ['انس جهانی طلا', 'gold_global'], BRENT: ['نفت برنت', 'oil'], BTC: ['بیت‌کوین (دلار)', 'crypto'] };
const W = {}; for (const k in S) W[k] = LV[S[k][0]].w;
// classes linked when any event of the transmission map lists both
const link = new Set(); for (const e of MAP.events) { const c = [...new Set(e.effects.map(x => x.asset))]; for (const a of c) for (const b of c) link.add(a + '|' + b); }
const linked = (a, b) => a === b || link.has(S[a][1] + '|' + S[b][1]);
// target: a major move starts at week s = |log(C[s+4]/C[s])| in the top 10% of that series' 4-week moves
const H = 4, TOP = 0.10, major = {}, vol = {};
for (const k in W) { const C = D.closes(W[k]), m = []; for (let i = 0; i + H < C.length; i++) m.push({ w: C[i].w, a: Math.abs(Math.log(C[i + H].c / C[i].c)) });
  const thr = m.map(x => x.a).sort((a, b) => a - b)[Math.floor((1 - TOP) * (m.length - 1))]; major[k] = new Map(m.map(x => [x.w, x.a >= thr]));
  vol[k] = D.d4(W[k]).map(x => ({ w: x.w, d: x.d })); }   // baseline 2 = "last 4 weeks' volatility in its top decile" (point in time)
const hitAt = (t, targets) => { for (let s = t + 1; s <= t + H; s++) for (const k of targets) if (major[k].get(s)) return s - t; return 0; };
const known = (t, targets) => targets.some(k => major[k].has(t + 2 * H));   // the outcome window is fully observed
const dedupe = sig => { const o = []; let last = -1e9; for (const x of sig.sort((a, b) => a.w - b.w)) if (x.w - last >= H) { o.push(x); last = x.w; } return o; };
const split = x => (String(x.d) < '20200101' ? 'p1' : 'p2');
function lbinom(n, k) { const lg = z => { let s = 0; for (let i = 2; i <= z; i++) s += Math.log(i); return s; }; return lg(n) - lg(k) - lg(n - k); }
function pUpper(n, h, p) { if (n === 0) return 1; let s = 0; for (let k = h; k <= n; k++) s += Math.exp(lbinom(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p)); return Math.min(1, s); }
function score(sig, targets) { sig = dedupe(sig.filter(x => known(x.w, targets))); const r = { n: sig.length, h: 0, lead: [], p1: { n: 0, h: 0 }, p2: { n: 0, h: 0 }, dirSame: 0, dirN: 0 };
  for (const x of sig) { const l = hitAt(x.w, targets), p = split(x); r[p].n++; if (l) { r.h++; r[p].h++; r.lead.push(l); } } return r; }
function base(targets) { const all = []; for (const k of targets) for (const x of vol[k]) all.push(x); return score(all, targets); }
const cells = [];
function cell(det, name, sig, targets) { const r = score(sig, targets), b = base(targets); cells.push({ det, name, targets, ...r, b }); }
for (const k in W) { cell('D1', k, D.d1(W[k]), [k]); cell('D2', k, D.d2(W[k]), [k]); cell('D4', k, D.d4(W[k]), [k]); }
const R3 = [['USDT/USD', W.USDT, W.USD, ['USDT', 'USD']], ['COIN/GOLD18', W.COIN, W.GOLD18, ['COIN', 'GOLD18']], ['COIN/(OUNCE*USD)', W.COIN, D.product(W.OUNCE, W.USD), ['COIN', 'USD', 'OUNCE']], ['TEDPIX/USD', W.TEDPIX, W.USD, ['TEDPIX', 'USD']]];
for (const [n, A, B, t] of R3) cell('D3', n, D.d3(A, B), t);
// D7 on everything: D1-D4 tagged with the series they fired on (D3 tagged with its first leg)
const all = []; for (const k in W) for (const f of [D.d1, D.d2, D.d4]) for (const x of f(W[k])) all.push({ ...x, series: k });
for (const [, A, B, t] of R3) for (const x of D.d3(A, B)) all.push({ ...x, series: t[0] });
for (const k in W) { const own = D.d7(all, linked).filter(x => x.series === k); cell('D7', k, own, Object.keys(W).filter(j => linked(k, j))); }
// pass rule
const prec = (h, n) => (n ? h / n : NaN);
for (const c of cells) { c.prec = prec(c.h, c.n); c.bp = prec(c.b.h, c.b.n); c.p = c.bp > 0 && c.bp < 1 ? pUpper(c.n, c.h, c.bp) : 1;
  c.per = ['p1', 'p2'].map(p => { const bp = prec(c.b[p].h, c.b[p].n), pr = prec(c[p].h, c[p].n); return { p, n: c[p].n, prec: pr, bp, ok: c[p].n > 0 && pr >= 1.5 * bp && pUpper(c[p].n, c[p].h, bp) < 0.05 }; });
  c.medLead = c.lead.length ? c.lead.sort((a, b) => a - b)[Math.floor(c.lead.length / 2)] : null; }
const order = cells.map((c, i) => [c.p, i]).sort((a, b) => a[0] - b[0]); let m = cells.length; order.forEach(([p, i], j) => { cells[i].holm = Math.min(1, p * (m - j)); });
for (let j = 1; j < order.length; j++) { const i = order[j][1], pi = order[j - 1][1]; cells[i].holm = Math.max(cells[i].holm, cells[pi].holm); }
for (const c of cells) c.pass = c.n >= 30 && c.prec >= 1.5 * c.bp && c.holm < 0.05 && c.per.every(x => x.ok);
const f = x => (x == null || !isFinite(x) ? '  -  ' : (x * 100).toFixed(0).padStart(4) + '%');
console.log('det  cell                 n  prec  base2  ratio  holm-p   2008-19(n prec/b)   2020-26(n prec/b)  lead  PASS');
for (const c of cells) console.log(c.det.padEnd(4), c.name.padEnd(17), String(c.n).padStart(4), f(c.prec), f(c.bp), (c.prec / c.bp).toFixed(2).padStart(6), c.holm.toFixed(3).padStart(7), c.per.map(x => `${String(x.n).padStart(4)} ${f(x.prec)}/${f(x.bp)}${x.ok ? '*' : ' '}`).join('  '), String(c.medLead).padStart(4), c.pass ? 'PASS' : '');
fs.writeFileSync('hub/data/intel/backtest-summary.json', JSON.stringify({ at: new Date().toISOString(), prereg: 'v0.1', required: 1.5, best: +Math.max(...cells.filter(c => c.n >= 30).map(c => c.prec / c.bp)).toFixed(2), passed: cells.filter(c => c.pass).length, tested: cells.length, cells: cells.map(c => ({ det: c.det, name: c.name, n: c.n, prec: +c.prec.toFixed(3), base: +c.bp.toFixed(3), ratio: +(c.prec / c.bp).toFixed(2), holm: +c.holm.toFixed(3), pass: c.pass })) }));
fs.writeFileSync('docs/intel/backtest-result.json', JSON.stringify({ at: new Date().toISOString(), prereg: 'v0.1', dataAsOf: Object.fromEntries(Object.entries(W).map(([k, v]) => [k, [v[0][0], v[v.length - 1][0], v.length]])), cells: cells.map(({ lead, ...c }) => c) }, null, 1));
