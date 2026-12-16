// Altis AMMIM publish after a refit (the Finance Hub research run research/refit/pub34.js on Altis's data): BH over every
// pre-registered test of all families (the excluded fixed-income family keeps its frozen pre-registered result, so m stays 180),
// final models refit for the approved / trial selections, today's forecasts scored, a new version recorded.
// The H-ECM register and the study diagnostics are carried forward unchanged (from the previous Altis file, or the one-time carry of
// the Finance Hub's store in frozen/carry.json).
// Usage: node pub.cjs <dir with am-*.json> <hist store> <shares file> <out ammim.json> [note]
const fs = require('fs'), path = require('path');
const { AM, AL, open } = require('./lib.cjs');
const { scoreAll } = require('./score.cjs');
const [dir, hist, shares, OUTF, note] = process.argv.slice(2);
if (!dir || !hist || !OUTF) { console.error('usage: pub.cjs <am dir> <hist> <shares> <out> [note]'); process.exit(2); }
let PREV = null; try { PREV = JSON.parse(fs.readFileSync(OUTF, 'utf8')).stores['hub.ammim.v1']; } catch (e) { PREV = JSON.parse(fs.readFileSync(path.join(__dirname, 'frozen', 'carry.json'), 'utf8')); }
const NEWVER = (PREV.ver || 1) + 1;
const fx = path.join(dir, 'am-fixed.json'); if (!fs.existsSync(fx)) fs.copyFileSync(path.join(__dirname, 'frozen', 'am-fixed.json'), fx);
const FAMS = Object.keys(AM.FAM).concat(Object.keys(AM.EXCLUDED || {})).filter((f) => fs.existsSync(path.join(dir, 'am-' + f + '.json'))), R = {};
FAMS.forEach((f) => { R[f] = JSON.parse(fs.readFileSync(path.join(dir, 'am-' + f + '.json'), 'utf8')); });
const missing = Object.keys(AM.FAM).filter((f) => !R[f]); if (missing.length) { console.error('missing walk-forward results: ' + missing.join(', ')); process.exit(4); }
const J = {}; FAMS.forEach((f) => { J[f] = {}; Object.keys(R[f].h).forEach((h) => { J[f][h] = { t: R[f].h[h].t }; }); });
const D = AL.decide(J); Object.keys(AM.EXCLUDED || {}).forEach((f) => { delete R[f]; });
const at = Date.now(), store = { v: AM.VER, ver: NEWVER, at, dataTo: 0, m: D.m, fam: {}, models: {}, diag: PREV.diag, hist: (PREV.hist || []).slice(), snaps: (PREV.snaps || []).slice() };
const O = open({ hist, shares });
for (const f of Object.keys(R)) {
  const X = R[f]; store.fam[f] = { n: X.n, names: X.names, L5: X.L5, from: X.from, to: X.to, keys: X.keys, h: {} }; store.dataTo = Math.max(store.dataTo, X.to);
  for (const h of Object.keys(X.h)) { const H = X.h[h]; store.fam[f].h[h] = { t: H.t, adp: H.adp, W: H.W, oos: H.oos }; }
  const live = Object.keys(X.h).some((h) => Object.values(X.h[h].t).some((x) => x.st === 'approved' || x.st === 'trial'));
  if (!live) { console.log(f, 'no approved / trial selection: no model stored'); continue; }
  const F = O.family(f), P = AL.build(f, F.A, F.ext); store.models[f] = {};
  for (const h of Object.keys(X.h)) {
    const H = X.h[h], nh = { comps: [] };
    Object.keys(H.t).forEach((tg) => { const x = H.t[tg]; if (x.st !== 'approved' && x.st !== 'trial') return; AM.COMP[tg].forEach((c) => nh.comps.push(c[0])); const s = x.sel; if (s === 'STK' || s === 'ADP') { nh.LIN = nh.GBM = 1; } else nh[s] = 1; });
    if (!nh.comps.length) continue; const fn = AL.finalNow(P, +h); if (!fn) continue; store.models[f][h] = AL.serialize(P, fn.M, nh);
  }
  console.log(f, 'models', Object.keys(store.models[f]).join(','));
}
if (PREV.hecm) store.hecm = PREV.hecm;
const summary = (S) => { const o = {}; Object.keys(S.fam).forEach((f) => Object.keys(S.fam[f].h).forEach((h) => Object.keys(S.fam[f].h[h].t).forEach((tg) => { const x = S.fam[f].h[h].t[tg]; o[f + '|' + h + '|' + tg] = x.st + ':' + x.sel; }))); return o; };
store.snaps.push({ ver: NEWVER, at, st: summary(store) }); store.hist.push({ ver: NEWVER, at, n: 0, note: note || ('بازبرازش Altis روی دادهٔ خودش (داده تا ' + store.dataTo + ')') });
const now = scoreAll(store, { hist, shares });
const snap = { version: 1, publishedAt: new Date(at).toISOString(), by: 'altis-engine', stores: { 'hub.ammim.v1': store, 'hub.ammimnow.v1': now } };
fs.mkdirSync(path.dirname(OUTF), { recursive: true }); fs.writeFileSync(OUTF, JSON.stringify(snap));
const c = {}; Object.values(store.fam).forEach((F) => Object.values(F.h).forEach((H) => Object.values(H.t).forEach((x) => { c[x.st] = (c[x.st] || 0) + 1; })));
console.log('written', OUTF, (fs.statSync(OUTF).size / 1e6).toFixed(2) + ' MB', 'version', NEWVER, 'tests', D.m, JSON.stringify(c), 'forecasts', Object.keys(now.by).length);
