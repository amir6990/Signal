// directive 34: decide statuses across all families (BH), refit the final models the selections need, score today, write hub/data/ammim.json
const fs = require('fs'); const FL = require('./famlib.js'); const AM = Hub.ammim, AL = Hub.ammimlab;
const PREV = JSON.parse(fs.readFileSync((process.env.HUB_DATA||require('path').resolve(__dirname,'../../hub/data'))+'/ammim.json')).stores['hub.ammim.v1'], NEWVER = (PREV.ver || 1) + 1, FROZEN_NOTE = process.env.REFIT_NOTE || 'بازبرازش (داده تا ' + (process.env.REFIT_TO || '') + ')';
const FAMS = Object.keys(AM.FAM).concat(Object.keys(AM.EXCLUDED || {})).filter(f => fs.existsSync('am-' + f + '.json')), R = {}; FAMS.forEach(f => R[f] = JSON.parse(fs.readFileSync('am-' + f + '.json')));
// BH over every pre-registered primary test (family × horizon × target)
const J = {}; FAMS.forEach(f => { J[f] = {}; Object.keys(R[f].h).forEach(h => { J[f][h] = { t: R[f].h[h].t }; }); }); const D = AL.decide(J); Object.keys(AM.EXCLUDED || {}).forEach(f => { delete R[f]; });   // BH over all 180 pre-registered tests, then the user-excluded family is dropped
const diag = PREV.diag;   // static diagnostics of the pre-registered study are carried forward unchanged
const store = { v: AM.VER, ver: NEWVER, at: Date.now(), dataTo: 0, m: D.m, fam: {}, models: {}, diag, hist: (PREV.hist || []).slice(), snaps: (PREV.snaps || []).slice() }, now = { v: AM.VER, ver: NEWVER, at: Date.now(), by: {} };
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
// H-ECM register was frozen on 2026-12-01 and is confirmatory on future data only: carried forward unchanged
if (PREV.hecm) store.hecm = PREV.hecm;
if (fs.existsSync('hist20.json')) store.diag.hist20 = JSON.parse(fs.readFileSync('hist20.json'));
store.snaps.push({ ver: NEWVER, at: store.at, st: summary(store) }); store.hist.push({ ver: NEWVER, at: store.at, n: 0, note: FROZEN_NOTE });
function summary(S) { const o = {}; Object.keys(S.fam).forEach(f => Object.keys(S.fam[f].h).forEach(h => Object.keys(S.fam[f].h[h].t).forEach(tg => { const x = S.fam[f].h[h].t[tg]; o[f + '|' + h + '|' + tg] = x.st + ':' + x.sel; }))); return o; }
const snap = { version: 1, publishedAt: new Date().toISOString(), by: 'cloud-refit', stores: { 'hub.ammim.v1': store, 'hub.ammimnow.v1': now } };
fs.writeFileSync((process.env.HUB_DATA||require('path').resolve(__dirname,'../../hub/data'))+'/ammim.json', JSON.stringify(snap)); console.log('written', (fs.statSync((process.env.HUB_DATA||require('path').resolve(__dirname,'../../hub/data'))+'/ammim.json').size / 1e6).toFixed(2) + ' MB', 'tests', D.m);
const c = {}; Object.values(store.fam).forEach(F => Object.values(F.h).forEach(H => Object.values(H.t).forEach(x => c[x.st] = (c[x.st] || 0) + 1))); console.log(JSON.stringify(c));
