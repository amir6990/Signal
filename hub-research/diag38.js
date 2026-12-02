// directive 38, addendum D + regime stability — diagnostics of the SELECTED candidate of every AMMIM cell (holdout only; nothing is wired).
//   TRD  : binary-target cells (T1, T4, T5, T6): selected candidate vs a trailing-250-observation per-asset base rate of the same outcome
//          (only outcomes already resolved at the forecast time: observation s counts when s + h <= t). Paired date-block bootstrap, one-sided.
//   REG  : skill of the selected candidate vs B0 inside each causal regime cell group (trend: bear/flat/bull, volatility: low/mid/high), holdout rows.
// usage: FAM=stock H=5,10,20 node diag38.js   (DATA_DIR, CORE, OUT)
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0];
process.env.EXT = '1';
const B = new Function('require', '__dirname', 'process', src + '; return { family, AL, AM };')(require, __dirname, process), family = B.family, AL = B.AL, AM = B.AM;
const OUT = process.env.OUT || path.join(__dirname, 'out'), FAMS = (process.env.FAM || 'gold').split(','), HS = (process.env.H || '5').split(',').map(Number), isF = AM.isF, COMP = AM.COMP, TRW = 250;
const BIN = ['T1', 'T4', 'T5', 'T6'];
for (const f of FAMS) { const F = family(f), P = AL.build(f, F.A, F.ext), res = {};
  for (const h of HS) { const t0 = Date.now(), Rn = AL.run(P, h, {}); if (!Rn) continue; const J = AL.judge(Rn, { boot: 2000 }), sp = Rn.split, e = Rn.end, Y = Rn.Y, blk = Math.max(h, 10), out = res[h] = {};
    // prefix sums of resolved outcomes per asset and component
    const PS = {}; BIN.forEach(tg => COMP[tg].forEach(cp => { const k = cp[0]; PS[k] = Y.map(y => { const a = y[k], n = a.length, s = new Float64Array(n + 1), c = new Int32Array(n + 1); for (let i = 0; i < n; i++) { s[i + 1] = s[i] + (isF(a[i]) ? a[i] : 0); c[i + 1] = c[i] + (isF(a[i]) ? 1 : 0); } return { s, c }; }); }));
    const trd = (tg, ai, t) => { const v = []; for (const cp of COMP[tg]) { const q = PS[cp[0]][ai], hi = t - h; if (hi < 1) return null; const lo = Math.max(0, hi - TRW + 1), n = q.c[hi + 1] - q.c[lo]; if (n < 30) return null; v.push(Math.min(0.99, Math.max(0.01, (q.s[hi + 1] - q.s[lo]) / n))); } return v; };
    Object.keys(J).forEach(tg => { const j = J[tg], sel = j.sel, o = out[tg] = { sel, st: j.st || null }; if (!sel || sel === 'B0') { o.skip = 'baseline selected'; return; }
      // regime groups (holdout rows): skill of sel vs B0
      const G = { trend: [[0, 0], [0, 0], [0, 0]], vol: [[0, 0], [0, 0], [0, 0]], nT: [0, 0, 0], nV: [0, 0, 0] };
      for (const r of Rn.R) { if (r.c < sp || r.c > e || r.g < 0) continue; const a = AM.lossOf(tg, AL.getP(r.p, sel, tg), Y[r.ai], r.t), b = AM.lossOf(tg, AL.getP(r.p, 'B0', tg), Y[r.ai], r.t); if (!isF(a) || !isF(b)) continue; const ti = Math.floor(r.g / 3), vi = r.g % 3; G.trend[ti][0] += a; G.trend[ti][1] += b; G.nT[ti]++; G.vol[vi][0] += a; G.vol[vi][1] += b; G.nV[vi]++; }
      const sk = (g, n) => g.map((x, i) => n[i] >= 200 ? +(1 - x[0] / x[1]).toFixed(4) : null); o.reg = { trend: sk(G.trend, G.nT), vol: sk(G.vol, G.nV), nTrend: G.nT, nVol: G.nV };
      const pos = a => a.filter(v => v != null && v > 0).length, ok = a => a.filter(v => v != null).length; o.reg.stable = ok(o.reg.trend) >= 2 && ok(o.reg.vol) >= 2 && pos(o.reg.trend) >= Math.ceil(ok(o.reg.trend) * 2 / 3) && pos(o.reg.vol) >= Math.ceil(ok(o.reg.vol) * 2 / 3);
      { const S2 = {}; for (const r of Rn.R) { if (r.c < sp || r.c > e) continue; const ln = P.A[r.ai].F && P.A[r.ai].F.lockNow ? P.A[r.ai].F.lockNow[r.t] : NaN; if (isF(ln) && ln !== 0) continue; const a = AM.lossOf(tg, AL.getP(r.p, sel, tg), Y[r.ai], r.t), b = AM.lossOf(tg, AL.getP(r.p, 'B0', tg), Y[r.ai], r.t); if (!isF(a) || !isF(b)) continue; const s2 = S2[r.c] = S2[r.c] || [0, 0, 0]; s2[0] += b - a; s2[1] += b; s2[2]++; }
        const ks = Object.keys(S2).map(Number).sort((x, y) => x - y), d2 = ks.map(k => S2[k][0] / S2[k][2]), bb = AL.boot(d2, blk, 2000, 29); let sa = 0, sb = 0; ks.forEach(k => { sa += S2[k][0]; sb += S2[k][1]; }); o.nolock = bb ? { n: d2.length, skill: sb ? sa / sb : null, p: bb.p } : { n: d2.length, none: 'too few dates' }; }
      if (BIN.includes(tg)) { const S = {}; for (const r of Rn.R) { if (r.c < sp || r.c > e) continue; const pt = trd(tg, r.ai, r.t); if (!pt) continue; const a = AM.lossOf(tg, AL.getP(r.p, sel, tg), Y[r.ai], r.t), b = AM.lossOf(tg, pt, Y[r.ai], r.t); if (!isF(a) || !isF(b)) continue; const s = S[r.c] = S[r.c] || [0, 0]; s[0] += b - a; s[1]++; }
        const d = Object.keys(S).map(Number).sort((x, y) => x - y).map(k => S[k][0] / S[k][1]), bt = AL.boot(d, blk, 2000, 23); o.trd = bt ? { n: d.length, meanDiff: bt.mean, p: bt.p } : { n: d.length, none: 'too few dates' }; } });
    console.log(f, 'h' + h, Object.keys(out).map(tg => tg + ':' + out[tg].sel + (out[tg].trd ? ' trd p' + (out[tg].trd.p != null ? out[tg].trd.p.toFixed(3) : 'NA') : '') + (out[tg].nolock && out[tg].nolock.p != null ? ' nolock p' + out[tg].nolock.p.toFixed(3) : '') + (out[tg].reg ? (out[tg].reg.stable ? ' stable' : ' unstable') : '')).join(' | '), ((Date.now() - t0) / 1000).toFixed(0) + 's');
    fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'diag-' + f + '-h' + h + '.json'), JSON.stringify({ fam: f, h, at: Date.now(), out })); } }
