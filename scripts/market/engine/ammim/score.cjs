// Today's AMMIM forecasts with the stored (frozen) models on the latest data (the Finance Hub's in-app rescore, hub/js/core/ammimlive.js
// one(): same build with the stored feature names, same attach / selPred). Only cells whose verdict is approved or trial are scored;
// forecast.mjs then copies only the approved ones. An asset whose last session is older than its family's newest by more than
// STALE_DAYS calendar days (a halted share, a stopped fund) gets no forecast.
const { AM, AL, open } = require('./lib.cjs');
const isF = AM.isF, r4 = (v) => (isF(v) ? Math.round(v * 1e4) / 1e4 : null), STALE_DAYS = 10;
const day = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100) / 864e5;
function scoreFamily(f, L, F, out) {
  const Ms = L.models[f], any = Ms && Object.keys(Ms)[0]; if (!any || !F.A.length) return 0;
  const need33 = Object.keys(L.fam[f].h).some((h) => Object.values(L.fam[f].h[h].t).some((x) => (x.st === 'approved' || x.st === 'trial') && /PREV/.test(x.sel)));
  const P = AL.build(f, F.A, F.ext, { last: true, names: Ms[any].names, need33 });
  const newest = Math.max(...P.A.map((x) => x.a.d[x.n - 1])); let n = 0;
  Object.keys(Ms).forEach((h) => {
    const M = AL.attach(P, Ms[h]), H = L.fam[f].h[h];
    P.A.forEach((x, ai) => {
      const t = x.n - 1; if (!isF(x.F.m60[t]) || day(newest) - day(x.a.d[t]) > STALE_DAYS) return;
      const o = out.by[x.a.key] = out.by[x.a.key] || { fam: f, sym: x.a.sym, h: {} }, e = o.h[h] = { d: x.a.d[t], px: x.a.c[t], s: Math.round(x.O.sd20(t) * Math.sqrt(+h) * 1e5) / 1e5, g: x.rg[t], p: {}, b0: {} };
      Object.keys(H.t).forEach((tg) => { const s = H.t[tg]; if (s.st !== 'approved' && s.st !== 'trial') return; e.p[tg] = AL.selPred(P, M, s.sel, tg, ai, t, (H.adp || {})[tg], (H.W || {})[tg]).map(r4); e.b0[tg] = AL.selPred(P, M, 'B0', tg, ai, t).map(r4); });
      n++;
    });
  });
  return n;
}
function scoreAll(L, src) {
  const O = open(src), out = { v: AM.VER, ver: L.ver, at: Date.now(), by: {}, err: [] }, done = {};
  for (const f of Object.keys(L.models || {})) {
    try { done[f] = scoreFamily(f, L, O.family(f), out); console.log('scored', f, done[f]); }
    catch (e) { out.err.push(f + ': ' + (e && e.message)); console.log('could not score', f, e && e.message); }
  }
  if (!out.err.length) delete out.err; return out;
}
module.exports = { scoreAll, scoreFamily, STALE_DAYS };
if (require.main === module) {
  // Usage: node score.cjs <ammim.json> <hist store> [shares file]   (rewrites hub.ammimnow.v1 in place)
  const fs = require('fs'), [file, hist, shares] = process.argv.slice(2);
  const J = JSON.parse(fs.readFileSync(file, 'utf8')), L = J.stores['hub.ammim.v1'];
  const N = scoreAll(L, { hist, shares }); if (!Object.keys(N.by).length) { console.error('no forecast could be made; file left as it was'); process.exit(3); }
  J.stores['hub.ammimnow.v1'] = N; J.scoredAt = new Date().toISOString(); fs.writeFileSync(file, JSON.stringify(J));
  console.log('forecasts for', Object.keys(N.by).length, 'instruments');
}
