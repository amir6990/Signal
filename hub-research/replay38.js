// directive 38, addendum J — historical replay («شبه‌زنده») of the selected candidate of every cell + operational forecast on the latest session.
// usage: OUT=… DATA_DIR=… REP=gold:1,fx:5 node replay38.js   (all grid groups when REP is unset)
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0]; process.env.EXT = '1';
const B = new Function('require', '__dirname', 'process', src + '; return { family, AL, AM };')(require, __dirname, process), family = B.family, AL = B.AL, AM = B.AM, isF = AM.isF;
const OUT = process.env.OUT || path.join(__dirname, 'out'), RES = JSON.parse(fs.readFileSync(path.join(OUT, 'results38.json'), 'utf8')).res, FIN = JSON.parse(fs.readFileSync(path.join(OUT, 'final38.json'), 'utf8')).cells;
const HS = [1, 5, 10], EDGE = 0.05, r4 = v => isF(v) ? Math.round(v * 1e4) / 1e4 : null;
const todo = {}; RES.forEach(x => { if (HS.includes(x.h) && (x.st === 'approved' || x.st === 'trial') && x.sel && x.sel !== 'B0') (todo[x.f + ':' + x.h] = todo[x.f + ':' + x.h] || []).push(x); });
const want = process.env.REP ? process.env.REP.split(',') : Object.keys(todo);
const sgn = v => v > 0 ? 1 : v < 0 ? -1 : 0;
function stats(arr) { const w = arr.filter(v => v > 0), l = arr.filter(v => v < 0), sw = w.reduce((a, b) => a + b, 0), sl = -l.reduce((a, b) => a + b, 0), n = arr.length;
  return n ? { n, mean: r4(arr.reduce((a, b) => a + b, 0) / n), avgWin: w.length ? r4(sw / w.length) : null, avgLoss: l.length ? r4(-sl / l.length) : null, wl: w.length && l.length ? r4((sw / w.length) / (sl / l.length)) : null, pf: sl > 0 ? r4(sw / sl) : null, winRate: r4(w.length / n) } : { n: 0 }; }
function evalRows(rows, tg, h, Y) { const D = {}; let la = 0, lb = 0; rows.forEach(r => { la += r.a; lb += r.b; const s = D[r.c] = D[r.c] || [0, 0]; s[0] += r.b - r.a; s[1]++; });
  const cs = Object.keys(D).map(Number).sort((x, y) => x - y), d = cs.map(c => D[c][0] / D[c][1]); let ind = 0, last = null; cs.forEach(c => { if (last === null || c - last >= h) { ind++; last = c; } });
  const o = { rows: rows.length, dates: cs.length, indep: ind, skill: lb ? r4(1 - la / lb) : null }, blk = Math.max(h, 10);
  if (d.length >= 2 * blk) { const bb = AL.boot(d, blk, 2000, 31), bw = AL.boot(d.map(v => -v), blk, 2000, 37); o.pBetter = bb && r4(bb.p); o.pWorse = bw && r4(bw.p); }
  const sel = (rows.length ? rows : []);
  if (tg === 'T1') { let calls = 0, ok = 0, opp = 0, neu = 0; const rets = []; let bu = 0, bd = 0, nb = 0;
    sel.forEach(r => { const y = Y[r.ai], t = r.t, up = y.up[t], dn = y.dn[t]; if (!isF(up)) return; nb++; bu += up; bd += dn; const eu = r.p[0] - r.q[0], ed = r.p[1] - r.q[1]; let c = 0; if (eu >= EDGE && r.p[0] > r.p[1] && eu >= ed) c = 1; else if (ed >= EDGE && r.p[1] > r.p[0]) c = -1; if (!c) return; calls++;
      if ((c === 1 && up) || (c === -1 && dn)) ok++; else if ((c === 1 && dn) || (c === -1 && up)) opp++; else neu++; rets.push(c * (Math.exp(y.r[t]) - 1)); });
    o.calls = calls; o.ok = ok; o.opp = opp; o.neutral = neu; o.successRate = calls ? r4(ok / calls) : null; o.baseUp = nb ? r4(bu / nb) : null; o.baseDn = nb ? r4(bd / nb) : null; o.ret = stats(rets); }
  else if (tg === 'T5') { const rets = [], all = []; sel.forEach(r => { const y = Y[r.ai], t = r.t, v = y.tpr[t]; if (!isF(v)) return; all.push(v); if (r.p[0] - r.q[0] >= EDGE) rets.push(v); }); o.calls = rets.length; o.ret = stats(rets); o.successRate = o.ret.winRate == null ? null : o.ret.winRate; o.baseMean = all.length ? r4(all.reduce((a, b) => a + b, 0) / all.length) : null; o.baseWin = all.length ? r4(all.filter(v => v > 0).length / all.length) : null; }
  else if (tg === 'T4' || tg === 'T6') { const ks = tg === 'T4' ? ['bot', 'top'] : ['dd']; let calls = 0, ok = 0, nb = 0, bs = 0; sel.forEach(r => { const y = Y[r.ai], t = r.t; ks.forEach((k, i) => { const v = y[k][t]; if (!isF(v)) return; nb++; bs += v; if (r.p[i] - r.q[i] >= EDGE) { calls++; ok += v; } }); }); o.calls = calls; o.ok = ok; o.fail = calls - ok; o.successRate = calls ? r4(ok / calls) : null; o.baseRate = nb ? r4(bs / nb) : null; }
  else if (tg === 'T2') { let n = 0, inn = 0; sel.forEach(r => { const z = Y[r.ai].z[r.t]; if (!isF(z)) return; n++; if (z >= r.p[0] && z <= r.p[2]) inn++; }); o.coverage80 = n ? r4(inn / n) : null; }
  return o; }
function verdict(stock, live) { const need = stock ? 10 : 20, n = live.indep; if (live.skill == null || live.pBetter == null) return 'شواهد ناکافی';
  if (stock) { if (n >= need && live.skill < 0) return 'تنزل'; if (n >= need && live.skill > 0 && live.pBetter < 0.10) return 'مهارت مثبت در بازپخش'; return 'شواهد ناکافی'; }
  if (n >= need && live.skill < 0 && live.pWorse < 0.10) return 'تنزل'; if (n >= need && live.skill > 0 && live.pBetter < 0.10) return 'مهارت مثبت در بازپخش'; return 'شواهد ناکافی'; }
for (const gk of want) { const cs = todo[gk]; if (!cs) { console.log(gk, 'no cells'); continue; } const [f, hs] = gk.split(':'), h = +hs, t0 = Date.now(), F = family(f), P = AL.build(f, F.A, F.ext), Rn = AL.run(P, h, {}); if (!Rn) { console.log(gk, 'no run'); continue; }
  const sp = Rn.split, e = Rn.end, Y = Rn.Y, W = f === 'crypto' ? 150 : 100, hold = Rn.R.filter(r => r.c >= sp && r.c <= e), O = { fam: f, h, at: Date.now(), W, window: [Rn.cal[Math.max(sp, e - W + 1)], Rn.cal[e]], holdout: [Rn.cal[sp], Rn.cal[e]], cells: {}, fc: [] };
  const fn = AL.finalNow(P, h), adp = AL.adpTable(Rn), Wt = Rn.W;
  for (const c of cs) { const tg = c.tg, sel = c.sel, rows = [];
    hold.forEach(r => { const pS = AL.getP(r.p, sel, tg), p0 = AL.getP(r.p, 'B0', tg), a = AM.lossOf(tg, pS, Y[r.ai], r.t), b = AM.lossOf(tg, p0, Y[r.ai], r.t); if (isF(a) && isF(b)) { const ln = P.A[r.ai].F && P.A[r.ai].F.lockNow ? P.A[r.ai].F.lockNow[r.t] : NaN; rows.push({ c: r.c, ai: r.ai, t: r.t, g: r.g, a, b, p: pS, q: p0, lk: isF(ln) && ln !== 0 }); } });
    const live = evalRows(rows.filter(r => r.c > e - W), tg, h, Y), all = evalRows(rows, tg, h, Y), blocks = [];
    for (let k = 0; k < 6; k++) { const hi = e - k * W, lo = hi - W; if (lo < sp - 1) break; const x = evalRows(rows.filter(r => r.c > lo && r.c <= hi), tg, h, Y); blocks.push(Object.assign({ from: Rn.cal[Math.max(lo + 1, sp)], to: Rn.cal[hi] }, x)); }
    const reg = { trend: [0, 1, 2].map(i => { const rr = rows.filter(r => Math.floor(r.g / 3) === i); return rr.length >= 200 ? evalRows(rr, tg, h, Y) : null; }), vol: [0, 1, 2].map(i => { const rr = rows.filter(r => r.g % 3 === i); return rr.length >= 200 ? evalRows(rr, tg, h, Y) : null; }) };
    const fin = FIN.find(x => x.f === f && x.h === h && x.tg === tg);
    const nl = f === 'stock' ? { live: evalRows(rows.filter(r => r.c > e - W && !r.lk), tg, h, Y), hold: evalRows(rows.filter(r => !r.lk), tg, h, Y), lockShare: r4(rows.filter(r => r.lk).length / rows.length) } : null;
    O.cells[tg] = { sel, st: c.st, tier: fin ? fin.tier : null, skillH: c.skillH, live, hold: all, blocks, reg, nolock: nl, verdict: verdict(f === 'stock', live) };
    console.log(gk, tg, sel, c.st, 'live n', live.indep, 'skill', live.skill, 'pB', live.pBetter, 'pW', live.pWorse, O.cells[tg].verdict, 'calls', live.calls); }
  // operational forecast on the latest session
  if (fn) { const q2 = cs.find(c => c.tg === 'T2'), predOf = (n, sel, tg) => { let cd = sel; if (sel === 'ADP') cd = (adp[tg] && adp[tg][n.g]) || 'B0'; if (sel === 'STK') { const w = (Wt && Wt[tg]) || [1 / 3, 1 / 3, 1 / 3], A = n.p.LIN[tg], Bq = n.p.GBM[tg], C0 = n.p.B0[tg]; return A.map((v, i) => w[0] * v + w[1] * Bq[i] + w[2] * C0[i]); } return n.p[cd] ? n.p[cd][tg] : null; };
    P.A.forEach(x => { const n = fn.now[x.a.key]; if (!n) return; const calls = []; cs.forEach(c => { if (c.tg === 'T2' || c.tg === 'T3') return; const p = predOf(n, c.sel, c.tg), p0 = n.p.B0[c.tg]; if (!p || !p0) return;
        if (c.tg === 'T1') { const eu = p[0] - p0[0], ed = p[1] - p0[1]; calls.push({ tg: 'T1', call: eu >= EDGE && p[0] > p[1] && eu >= ed ? 'UP' : ed >= EDGE && p[1] > p[0] ? 'DOWN' : 'NONE', p: [r4(p[0]), r4(p[1])], p0: [r4(p0[0]), r4(p0[1])] }); }
        else p.forEach((v, i) => { const e2 = v - p0[i]; calls.push({ tg: c.tg + (c.tg === 'T4' ? (i ? 'top' : 'bot') : ''), call: e2 >= EDGE ? 'EVENT' : 'NONE', p: [r4(v)], p0: [r4(p0[i])] }); }); });
      const act = calls.filter(k => k.call !== 'NONE').length, rv = q2 ? predOf(n, q2.sel, 'T2') : n.p.B0.T2, rng = rv ? rv.map(z => +(n.px * Math.exp(z * n.s)).toPrecision(6)) : null;
      if (f === 'stock' && !act) return; O.fc.push({ k: x.a.key, sym: x.a.sym, d: n.d, px: n.px, s: r4(n.s), tp: +(n.px * (1 + n.s)).toPrecision(6), sl: +(n.px * (1 - 0.5 * n.s)).toPrecision(6), rng, calls, act }); });
    if (f === 'stock') O.fc = O.fc.sort((a, b) => b.act - a.act).slice(0, 40); }
  fs.writeFileSync(path.join(OUT, 'replay38-' + f + '-h' + h + '.json'), JSON.stringify(O)); console.log(gk, 'done', ((Date.now() - t0) / 1000).toFixed(0) + 's', 'fc', O.fc.length); }
