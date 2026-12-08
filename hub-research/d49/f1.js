// F1: time windows vs chance, app's own method (Hub.longView: cycles/autoPivots/timeWindows/turns/hitAt/winClass), per-window records for clustered tests.
const LV = require('../../hub/js/core/longview.js'), D = require('./data.js'), fs = require('fs');
function jdn(g) { const s = String(g), y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8), a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045; }
const recs = [];
for (const A of D.daily()) {
  const x = A.d.map((d, i) => ({ date: d, close: A.c[i] })), n = x.length, start = 300, c = A.c, jd = A.d.map(jdn), T = LV.turns(c), seen = {};
  let b = { any: 0, lo: 0, hi: 0 }, m = 0, mv = 0, mvN = 0;
  for (let i = start; i <= T.last; i++) { m++; if (T.lo[i] || T.hi[i]) b.any++; if (T.lo[i]) b.lo++; if (T.hi[i]) b.hi++; if (i + 10 < n) { mv += Math.abs(c[i + 10] / c[i] - 1); mvN++; } }
  if (!m) continue; b.any /= m; b.lo /= m; b.hi /= m; mv /= mvN;
  for (let t = start; t < T.last; t += 10) {
    const sub = x.slice(Math.max(0, t - 599), t + 1), cy = LV.cycles(sub, { bars: 400, stepP: 2 }), piv = LV.autoPivots(sub, 300), W = LV.timeWindows(sub, cy, piv, { ahead: 30 });
    for (const w of W) { if (w.days < 1) continue; if ((w.type === 'trough' || w.type === 'peak') && !(w.strength >= 0.4)) continue;
      const tg = jd[t] + w.days, cl = LV.winClass(w), key = cl + '|' + (w.type === 'trough' || w.type === 'peak' ? Math.round(tg / 7) : tg); if (seen[key]) continue;
      let k2 = t + 1; while (k2 < n && jd[k2] < tg) k2++; if (k2 > T.last || jd[k2] - tg > 4) continue; seen[key] = 1;
      const bb = w.type === 'trough' ? b.lo : w.type === 'peak' ? b.hi : b.any;
      recs.push({ a: A.key, cls: A.cls, wc: cl, ym: Math.floor(A.d[k2] / 100), d: A.d[k2], hit: LV.hitAt(T, w, k2) ? 1 : 0, bb, mvr: k2 + 10 < n && mv > 0 && isFinite(c[k2 + 10] / c[k2]) ? Math.abs(c[k2 + 10] / c[k2] - 1) / mv : null }); }
  }
}
const classes = [...new Set(recs.map(r => r.wc))].sort(), dates = recs.map(r => r.d).sort((a, b) => a - b), med = dates[dates.length >> 1];
const lift = rs => { let h = 0, e = 0; for (const r of rs) { h += r.hit; e += r.bb; } return e ? h / e - 1 : 0; };      // excess turn rate (0 = chance)
const mvx = rs => { const q = rs.filter(r => r.mvr != null); return q.length ? D.mean(q.map(r => r.mvr)) - 1 : 0; };       // excess |10-bar move| vs unconditional
const res = [];
for (const wc of classes.concat(['ALL'])) { const rs = wc === 'ALL' ? recs : recs.filter(r => r.wc === wc);
  for (const [met, f] of [['turn', lift], ['move', mvx]]) { const bt = D.clusterBoot(rs, r => r.ym, f, 600);
    const h1 = rs.filter(r => r.d < med), h2 = rs.filter(r => r.d >= med);
    res.push({ wc, met, n: rs.length, hits: rs.reduce((s, r) => s + r.hit, 0), exp: +rs.reduce((s, r) => s + r.bb, 0).toFixed(1), est: +bt.est.toFixed(4), lo: +bt.lo.toFixed(4), hi: +bt.hi.toFixed(4), p: bt.p, h1: +f(h1).toFixed(4), h2: +f(h2).toFixed(4) }); } }
const tested = res.filter(r => r.wc !== 'ALL'), pass = D.bh(tested.map(r => r.p));
tested.forEach((r, i) => { r.bh = pass[i]; r.promote = r.bh && r.met === 'turn' && r.est >= 0.15 && r.h1 > 0 && r.h2 > 0; });
// per class of asset (pooled over windows)
const byCls = {}; for (const k of ['stock', 'fund', 'gold', 'fx', 'index']) { const rs = recs.filter(r => r.cls === k); if (rs.length) byCls[k] = { n: rs.length, turn: +lift(rs).toFixed(4), move: +mvx(rs).toFixed(4) }; }
const out = { assets: new Set(recs.map(r => r.a)).size, windows: recs.length, medianDate: med, byAssetClass: byCls, results: res };
fs.writeFileSync(__dirname + '/f1-results.json', JSON.stringify(out, null, 1));
console.log(out.assets, out.windows, JSON.stringify(byCls)); res.forEach(r => console.log(r.wc.padEnd(14), r.met, r.n, r.est, '[' + r.lo + ',' + r.hi + ']', 'p=' + r.p.toFixed(3), 'h1', r.h1, 'h2', r.h2, r.bh ? 'BH' : '', r.promote ? 'PROMOTE' : ''));
