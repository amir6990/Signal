// Directive 40 — M0: win-rate vs coverage / net profit / drawdown for the selected model of every cell.
// usage: DATA_DIR=/tmp/dd OUT=/home/claude/d38out M0OUT=/home/claude/d38out/m0 FAM=gold,fx H=5,10 TG=T5,T1 node m0_40.js
// Protocol: score thresholds are fitted ONLY on the development (validation) rows [start, split-1]; they are then applied unchanged to the
// holdout rows [split, end]. Trades are non-overlapping per asset (every h-th session). Costs are charged per class (see COSTS).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0]; process.env.EXT = '1';
const B = new Function('require', '__dirname', 'process', src + '; return { family, AL, AM };')(require, __dirname, process), family = B.family, AL = B.AL, AM = B.AM, isF = AM.isF;
const OUT = process.env.OUT || '/home/claude/d38out', M0 = process.env.M0OUT || path.join(OUT, 'm0'); fs.mkdirSync(M0, { recursive: true });
const RES = JSON.parse(fs.readFileSync(path.join(OUT, 'results38.json'), 'utf8')).res;
const COSTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'costs40.json'), 'utf8'));
const FLAT = 0.022, TIERS = [0.70, 0.80, 0.90, 0.95, 0.97], MINDEV = +(process.env.MINDEV || 30);
const r4 = v => isF(v) ? Math.round(v * 1e4) / 1e4 : null;
function wilson(k, n, z) { z = z || 1.96; if (!n) return [null, null]; const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [r4((c - s) / d), r4((c + s) / d)]; }
const cost = (cls, sc) => { const c = COSTS.cls[cls] || COSTS.cls.index; return sc === 'flat' ? FLAT : sc === 'zero' ? 0 : c[sc].total; };
function summarize(tr, h, sc) { // tr: [{v (gross), c, ai, g}], net = v - cost
  const n = tr.length; if (!n) return { n: 0 };
  const net = tr.map(t => t.v - sc), w = net.filter(v => v > 0), l = net.filter(v => v < 0), sw = w.reduce((a, b) => a + b, 0), sl = -l.reduce((a, b) => a + b, 0);
  const D = {}; tr.forEach((t, i) => { (D[t.c] = D[t.c] || []).push(net[i]); }); const cs = Object.keys(D).map(Number).sort((a, b) => a - b);
  let eq = 1, pk = 1, mdd = 0, cum = 0; cs.forEach(c => { const m = D[c].reduce((a, b) => a + b, 0) / D[c].length; eq *= 1 + m; cum += m; if (eq > pk) pk = eq; const d = eq / pk - 1; if (d < mdd) mdd = d; });
  return { n, dates: cs.length, win: r4(w.length / n), ci: wilson(w.length, n), mean: r4(net.reduce((a, b) => a + b, 0) / n), pf: sl > 0 ? r4(sw / sl) : null, total: r4(eq - 1), sumAvg: r4(cum), mdd: r4(mdd), worst: r4(Math.min.apply(null, net)) };
}
function run(f, h, tg, P, Rn) {
  const cell = RES.find(x => x.f === f && x.h === h && x.tg === tg); if (!cell) return null;
  const Y = Rn.Y, start = Rn.start, sp = Rn.split, end = Rn.end, cls = f;
  const val = (r) => tg === 'T5' ? Y[r.ai].tpr[r.t] : Math.exp(Y[r.ai].r[r.t]) - 1;
  const exe = (r) => { const lk = Rn.P.A[r.ai].a.lock; return (r.c - start) % h === 0 && !(lk && lk[r.t] > 0) && isF(val(r)); };
  const rows = Rn.R.filter(exe);
  const out = { f, h, tg, st: cell.st, sel: cell.sel, cls, win: [Rn.cal[start], Rn.cal[sp - 1], Rn.cal[sp], Rn.cal[end]], models: {} };
  ['sel', 'B0'].forEach(which => { const cd = which === 'sel' ? cell.sel : 'B0'; if (which === 'B0' && cd === cell.sel) return;
    const sc = r => { const v = AL.getP(r.p, cd, tg); return v ? v[0] : NaN; };
    const dev = rows.filter(r => r.c >= start && r.c < sp).map(r => ({ s: sc(r), v: val(r), c: r.c, ai: r.ai, g: r.g })).filter(x => isF(x.s)), hold = rows.filter(r => r.c >= sp && r.c <= end).map(r => ({ s: sc(r), v: val(r), c: r.c, ai: r.ai, g: r.g })).filter(x => isF(x.s));
    const base = cost(cls, 'base'); dev.sort((a, b) => b.s - a.s);
    // development curve: for each cut k (top-k by score) the development win rate (gross wins = v>0)
    const cum = []; let wn = 0; dev.forEach((x, i) => { if (x.v - base > 0) wn++; cum.push(wn / (i + 1)); });
    const M = { nDev: dev.length, nHold: hold.length, baseWinHold: hold.length ? r4(hold.filter(x => x.v - base > 0).length / hold.length) : null, baseWinDev: dev.length ? r4(dev.filter(x => x.v - base > 0).length / dev.length) : null, tiers: {}, curve: [] };
    const evalAt = (thr, tag) => { const sel = hold.filter(x => x.s >= thr); const o = { thr: r4(thr), coverage: hold.length ? r4(sel.length / hold.length) : null, gross: summarize(sel, h, 0), flat: summarize(sel, h, FLAT) }; ['optimistic', 'base', 'pessimistic'].forEach(k => { o[k] = summarize(sel, h, cost(cls, k)); });
      const reg = { trend: [0, 1, 2].map(i => { const x = sel.filter(t => Math.floor(t.g / 3) === i); return x.length >= 5 ? { n: x.length, win: r4(x.filter(t => t.v - base > 0).length / x.length), mean: r4(x.reduce((a, t) => a + t.v - base, 0) / x.length) } : { n: x.length }; }), vol: [0, 1, 2].map(i => { const x = sel.filter(t => t.g % 3 === i); return x.length >= 5 ? { n: x.length, win: r4(x.filter(t => t.v - base > 0).length / x.length), mean: r4(x.reduce((a, t) => a + t.v - base, 0) / x.length) } : { n: x.length }; }) };
      o.reg = reg; const asset = {}; sel.forEach(t => { asset[t.ai] = 1; }); o.assets = Object.keys(asset).length; return o; };
    // tiers: lowest threshold (max coverage) whose DEV win rate >= tier with >= MINDEV dev trades
    TIERS.forEach(T => { let k = -1; for (let i = dev.length - 1; i >= MINDEV - 1; i--) { if (cum[i] >= T) { k = i; break; } }
      if (k < 0) { M.tiers[T] = { reached: false, bestDev: cum.length > MINDEV ? r4(Math.max.apply(null, cum.slice(MINDEV - 1))) : null }; return; }
      const thr = dev[k].s; M.tiers[T] = Object.assign({ reached: true, nDevSel: k + 1, devWin: r4(cum[k]) }, evalAt(thr)); });
    // curve: sweep target 0.50..0.99 by 0.01 (same dev-fit rule)
    for (let T = 0.50; T <= 0.9901; T += 0.01) { let k = -1; for (let i = dev.length - 1; i >= MINDEV - 1; i--) { if (cum[i] >= T) { k = i; break; } } if (k < 0) continue; const e = evalAt(dev[k].s); M.curve.push({ target: r4(T), devWin: r4(cum[k]), nDevSel: k + 1, cov: e.coverage, n: e.base.n, win: e.base.win, gwin: e.gross.win, gmean: e.gross.mean, gtotal: e.gross.total, mean: e.base.mean, pf: e.base.pf, total: e.base.total, mdd: e.base.mdd, flat: e.flat.mean, opt: e.optimistic.mean, pes: e.pessimistic.mean }); }
    M.all = evalAt(-Infinity); out.models[which] = M; });
  return out;
}
const FAMS = (process.env.FAM || 'gold').split(','), HS = (process.env.H || '5,10').split(',').map(Number), TGS = (process.env.TG || 'T5,T1').split(',');
for (const f of FAMS) { const F = family(f), P = AL.build(f, F.A, F.ext); for (const h of HS) { const t0 = Date.now(); const Rn = AL.run(P, h, {}); if (!Rn) { console.log(f, h, 'no run'); continue; }
  for (const tg of TGS) { let o; try { o = run(f, h, tg, P, Rn); } catch (e) { console.log(f, h, tg, 'ERR', e.message); continue; } if (!o) { console.log(f, h, tg, 'no cell'); continue; }
    fs.writeFileSync(path.join(M0, 'm0-' + f + '-h' + h + '-' + tg + '.json'), JSON.stringify(o)); const S = o.models.sel; console.log(f, 'h' + h, tg, o.sel, o.st, 'dev', S.nDev, 'hold', S.nHold, 'base win', S.baseWinHold, 'tiers', TIERS.map(T => S.tiers[T].reached ? S.tiers[T].base.n + '/' + S.tiers[T].base.win : '-').join(' '), ((Date.now() - t0) / 1000).toFixed(0) + 's'); } } }
