// directive 35a: historical monitoring of the share direction rule (h = 20) over the whole walk-forward record, realistic execution
const fs = require('fs'); const FL = require('./famlib.js'); const AM = Hub.ammim, AL = Hub.ammimlab; const h = 20;
const F = FL.family('stock'), P = AL.build('stock', F.A, F.ext), Rn = AL.run(P, h, {}); const L = JSON.parse(fs.readFileSync('am-stock.json')), sel = L.h[h].t.T1.sel; console.log('selected', sel, 'rows', Rn.R.length, 'OOS', Rn.cal[Rn.start], '→', Rn.cal[Rn.end]);
const cost = 0.012 + 2 * 0.005, isF = AM.isF;
// per row: score = P(up) − P(down) of the selected candidate; momentum rank; realised returns under two executions
const rows = Rn.R.map(r => { const x = P.A[r.ai], a = x.a, t = r.t, p = AL.getP(r.p, sel, 'T1'), e = t + 1 <= x.n - 1 ? t + 1 : null;
  const closeRet = t + h < x.n ? a.c[t + h] / a.c[t] - 1 : NaN, openRet = e != null && t + h < x.n && a.o && a.o[e] > 0 ? a.c[t + h] / a.o[e] - 1 : NaN;
  return { c: r.c, d: Rn.cal[r.c], ai: r.ai, s: p[0] - p[1], mom: x.F.rk_m20 ? x.F.rk_m20[t] : NaN, lockT: a.lock[t] || 0, lockN: e != null ? a.lock[e] || 0 : 0, rc: closeRet, ro: openRet, hold: r.c >= Rn.split }; });
const byC = {}; rows.forEach(r => (byC[r.c] = byC[r.c] || []).push(r)); const cs = Object.keys(byC).map(Number).sort((a, b) => a - b);
// rule variants evaluated on EVERY rebalance offset (20 sleeves, one per offset), executable entries only
function variant(name, pick, exec) { const per = []; cs.forEach(c => { const L0 = byC[c].filter(r => exec(r) && isF(exec === EO ? r.ro : r.rc)); if (L0.length < 30) return; const ret = r => (exec === EO ? r.ro : r.rc) - cost, all = L0.map(ret), S = pick(L0).map(ret);
    if (!S.length) return; const m = a => a.reduce((x, y) => x + y, 0) / a.length; per.push({ c, d: Rn.cal[c], n: S.length, sel: m(S), all: m(all), ex: m(S) - m(all), hold: c >= Rn.split }); }); return { name, per }; }
const EC = r => !(r.lockT > 0), EO = r => !(r.lockT > 0) && !(r.lockN > 0);                         // close-entry: not limit-up at t; next-open entry: also not limit-up at t+1
const thr = k => L0 => L0.filter(r => r.s >= k), q5 = key => L0 => { const v = L0.filter(r => isF(r[key])).sort((a, b) => b[key] - a[key]); return v.slice(0, Math.max(1, Math.floor(v.length / 5))); };
const V = [variant('rule (P(up) − P(down) ≥ 0.4), close entry', thr(0.4), EC), variant('rule ≥ 0.4, next-open entry, no buy on a limit-up day', thr(0.4), EO)];
[0, 0.1, 0.2, 0.3, 0.5].forEach(k => V.push(variant('rule ≥ ' + k + ', next-open', thr(k), EO))); V.push(variant('model top 20 % by score, next-open', q5('s'), EO), variant('plain momentum top 20 % (20-session rank), next-open', q5('mom'), EO));
// statistics: mean excess per rebalance date, block bootstrap over dates (block 20), by half-year, share of positive 20-session blocks, sleeve equity drawdown
function stats(per, f) { const P2 = per.filter(f || (() => true)), d = P2.map(x => x.ex); if (d.length < 40) return null; const b = AL.boot(d, 20, 2000, 9); const blocks = []; for (let i = 0; i < P2.length; i += 20) { const s = P2.slice(i, i + 20); blocks.push(s.reduce((x, y) => x + y.ex, 0) / s.length); }
  let eq = 1, pk = 1, mdd = 0; P2.forEach(x => { eq *= 1 + x.sel / 20; pk = Math.max(pk, eq); mdd = Math.max(mdd, 1 - eq / pk); }); const m = a => a.reduce((x, y) => x + y, 0) / a.length;
  return { dates: d.length, nTrades: P2.reduce((s, x) => s + x.n, 0), sel: m(P2.map(x => x.sel)), all: m(P2.map(x => x.all)), ex: b.mean, p: b.p, posBlocks: blocks.filter(v => v > 0).length + '/' + blocks.length, mdd }; }
const out = { sel, oos: [Rn.cal[Rn.start], Rn.cal[Rn.split], Rn.cal[Rn.end]], v: [] };
V.forEach(v => { const half = {}; v.per.forEach(x => { const y = String(x.d).slice(0, 4) + (+String(x.d).slice(4, 6) <= 6 ? 'H1' : 'H2'); (half[y] = half[y] || []).push(x); });
  const o = { name: v.name, all: stats(v.per), val: stats(v.per, x => !x.hold), hold: stats(v.per, x => x.hold), half: {} }; Object.keys(half).sort().forEach(k => { const a = half[k], m = z => a.reduce((s, x) => s + x[z], 0) / a.length; o.half[k] = { dates: a.length, n: a.reduce((s, x) => s + x.n, 0), sel: m('sel'), all: m('all'), ex: m('ex') }; }); out.v.push(o);
  const f = z => z ? (z.sel * 100).toFixed(2) + '% vs ' + (z.all * 100).toFixed(2) + '% ex ' + (z.ex * 100).toFixed(2) + ' p ' + z.p.toFixed(3) + ' +blk ' + z.posBlocks + ' n ' + z.nTrades : '—';
  console.log('\n' + v.name + '\n  all  ' + f(o.all) + '\n  val  ' + f(o.val) + '\n  hold ' + f(o.hold) + '\n  ' + Object.keys(o.half).map(k => k + ' ' + (o.half[k].ex * 100).toFixed(2) + '(' + o.half[k].n + ')').join(' | ')); });
fs.writeFileSync('hist20.json', JSON.stringify(out));
