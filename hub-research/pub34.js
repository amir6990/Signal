// directive 34: decide statuses across all families (BH), refit the final models the selections need, score today, write hub/data/ammim.json
const fs = require('fs'); const FL = require('./famlib.js'); const AM = Hub.ammim, AL = Hub.ammimlab;
const FAMS = Object.keys(AM.FAM).concat(Object.keys(AM.EXCLUDED || {})).filter(f => fs.existsSync('am-' + f + '.json')), R = {}; FAMS.forEach(f => R[f] = JSON.parse(fs.readFileSync('am-' + f + '.json')));
// BH over every pre-registered primary test (family × horizon × target)
const J = {}; FAMS.forEach(f => { J[f] = {}; Object.keys(R[f].h).forEach(h => { J[f][h] = { t: R[f].h[h].t }; }); }); const D = AL.decide(J); Object.keys(AM.EXCLUDED || {}).forEach(f => { delete R[f]; });   // BH over all 180 pre-registered tests, then the user-excluded family is dropped
const diag = { d33: JSON.parse(fs.readFileSync('diag1.json')), raw: JSON.parse(fs.readFileSync('diag2.json')), stk: JSON.parse(fs.readFileSync('stk.json')), fixed: { vol: 0.00047, upDays: 0.875, drops: 0.0211 } };
const store = { v: AM.VER, ver: 1, at: Date.now(), dataTo: 0, m: D.m, fam: {}, models: {}, diag, hist: [], snaps: [] }, now = { v: AM.VER, ver: 1, at: Date.now(), by: {} };
for (const f of FAMS) { if (!R[f]) continue; const X = R[f], need = {}; store.fam[f] = { n: X.n, names: X.names, L5: X.L5, from: X.from, to: X.to, keys: X.keys, h: {} }; store.dataTo = Math.max(store.dataTo, X.to);
  for (const h of Object.keys(X.h)) { const H = X.h[h]; store.fam[f].h[h] = { t: H.t, adp: H.adp, W: H.W, oos: H.oos };
    Object.keys(H.t).forEach(tg => { const x = H.t[tg]; if (x.st === 'approved' || x.st === 'trial') { const s = x.sel; if (s === 'STK') { need.LIN = need.GBM = 1; } else if (s === 'ADP') { need.LIN = need.GBM = 1; } else need[s] = 1; } }); }
  const live = Object.keys(X.h).some(h => Object.values(X.h[h].t).some(x => x.st === 'approved' || x.st === 'trial'));
  if (!live) { console.log(f, 'no approved / trial selection — no model stored'); continue; }
  const F = FL.family(f), P = AL.build(f, F.A, F.ext); store.models[f] = {};
  for (const h of Object.keys(X.h)) { const H = X.h[h], nh = { comps: [] }; Object.keys(H.t).forEach(tg => { const x = H.t[tg]; if (x.st !== 'approved' && x.st !== 'trial') return; AM.COMP[tg].forEach(c => nh.comps.push(c[0])); const s = x.sel; if (s === 'STK' || s === 'ADP') { nh.LIN = nh.GBM = 1; } else nh[s] = 1; });
    if (!nh.comps.length) continue; const fn = AL.finalNow(P, +h); if (!fn) continue; store.models[f][h] = AL.serialize(P, fn.M, nh);
    P.A.forEach((x, ai) => { const t = x.n - 1; if (!AM.isF(x.F.m60[t])) return; const o = now.by[x.a.key] = now.by[x.a.key] || { fam: f, sym: x.a.sym, h: {} }, e = o.h[h] = { d: x.a.d[t], px: x.a.c[t], s: Math.round(x.O.sd20(t) * Math.sqrt(+h) * 1e5) / 1e5, g: x.rg[t], p: {}, b0: {} };
      Object.keys(H.t).forEach(tg => { const s = H.t[tg]; if (s.st !== 'approved' && s.st !== 'trial') return; e.p[tg] = AL.selPred(P, fn.M, s.sel, tg, ai, t, H.adp[tg], H.W[tg]).map(v => Math.round(v * 1e4) / 1e4); e.b0[tg] = AL.selPred(P, fn.M, 'B0', tg, ai, t).map(v => Math.round(v * 1e4) / 1e4); }); }); }
  console.log(f, 'models', Object.keys(store.models[f]).join(','), JSON.stringify(need)); }
// H-ECM, frozen today: pooled logistic of the 60-session sign on the ECM z for the 8 gold assets (confirmatory on future data only)
{ const F = FL.family('gold'), P = AL.build('gold', F.A, F.ext), X = [], y = []; P.A.forEach(x => { for (let t = 0; t + 60 < x.n; t++) { const z = x.F.ecm[t]; if (AM.isF(z)) { X.push(Float64Array.of(z)); y.push(x.a.c[t + 60] > x.a.c[t] ? 1 : 0); } } });
  const b = AM.ridge(X, y, 'b', 1); let up = 0; y.forEach(v => up += v); store.hecm = { b, base: up / y.length, n: y.length, from: 20261122, frozenAt: '2026-12-01', h: 60 };
  if (fs.existsSync('hecm.json')) { const Hh = JSON.parse(fs.readFileSync('hecm.json')), pr = Hh.primary; store.hecm.hist = Hh; store.hecm.st = pr.all.skill > 0 && pr.all.p < 0.05 && pr.all.indep >= 10 && pr.thirds.filter(t => t.skill > 0).length >= 2 ? 'approved' : pr.all.skill > 0 ? 'trial' : 'rejected'; }
  console.log('H-ECM', JSON.stringify({ b: store.hecm.b, base: store.hecm.base, st: store.hecm.st })); }
if (fs.existsSync('hist20.json')) store.diag.hist20 = JSON.parse(fs.readFileSync('hist20.json'));
store.snaps.push({ ver: 1, at: store.at, st: summary(store) }); store.hist.push({ ver: 1, at: store.at, n: 0, note: 'نسخهٔ نخست (آزمون تاریخی)' });
function summary(S) { const o = {}; Object.keys(S.fam).forEach(f => Object.keys(S.fam[f].h).forEach(h => Object.keys(S.fam[f].h[h].t).forEach(tg => { const x = S.fam[f].h[h].t[tg]; o[f + '|' + h + '|' + tg] = x.st + ':' + x.sel; }))); return o; }
const snap = { version: 1, publishedAt: new Date().toISOString(), by: 'harness-d34', stores: { 'hub.ammim.v1': store, 'hub.ammimnow.v1': now } };
fs.writeFileSync((process.env.DATA_DIR||require('path').join(__dirname,'..','hub','data'))+'/ammim.json', JSON.stringify(snap)); console.log('written', (fs.statSync((process.env.DATA_DIR||require('path').join(__dirname,'..','hub','data'))+'/ammim.json').size / 1e6).toFixed(2) + ' MB', 'tests', D.m);
const c = {}; Object.values(store.fam).forEach(F => Object.values(F.h).forEach(H => Object.values(H.t).forEach(x => c[x.st] = (c[x.st] || 0) + 1))); console.log(JSON.stringify(c));
