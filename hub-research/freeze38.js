// directive 38, addendum H — shadow live register for the nominated cells that the d34 register cannot log (h1, h10, new learners).
// Trainer-side, append-only: each run (1) grades logged forecasts whose outcome is now resolved, (2) logs today's forecast of the selected
// candidate and of B0 with models refit on all resolved data (the same finalNow the d34 freeze uses). Nothing is wired into any decision.
// usage: OUT=… DATA_DIR=… [GROUPS=gold:1,fx:1] node freeze38.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0]; process.env.EXT = '1';
const B = new Function('require', '__dirname', 'process', src + '; return { family, AL, AM };')(require, __dirname, process), family = B.family, AL = B.AL, AM = B.AM, isF = AM.isF;
const OUT = process.env.OUT || path.join(__dirname, 'out'), LOGF = path.join(OUT, 'live38.json'), FIN = JSON.parse(fs.readFileSync(path.join(OUT, 'final38.json'), 'utf8'));
const d34 = (() => { try { const L = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'hub', 'data'), 'ammim.json'), 'utf8')).stores['hub.ammim.v1']; return (c) => { const t = L.fam[c.f] && L.fam[c.f].h[c.h] && L.fam[c.f].h[c.h].t[c.tg]; return !!(t && t.sel === c.sel && t.st === 'approved' && L.models[c.f] && L.models[c.f][c.h]); }; } catch (e) { return () => false; } })();
const cells = FIN.cells.filter(c => c.tier === 'robust' && !d34(c)), groups = {}; cells.forEach(c => (groups[c.f + ':' + c.h] = groups[c.f + ':' + c.h] || []).push(c));
const want = process.env.GRP ? process.env.GRP.split(',') : Object.keys(groups);
let G = { v: 1, rule: 'addendum H', f: [] }; try { G = JSON.parse(fs.readFileSync(LOGF, 'utf8')); } catch (e) { }
const have = {}; G.f.forEach(x => have[x.id] = x);
const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }, samp = (k, f) => f !== 'stock' || hash(k) % 10 === 0;
const r4 = v => isF(v) ? Math.round(v * 1e4) / 1e4 : null;
for (const gk of want) { const cs = groups[gk]; if (!cs) { console.log(gk, 'not a pending group'); continue; } const [f, hs] = gk.split(':'), h = +hs, t0 = Date.now();
  const F = family(f), P = AL.build(f, F.A, F.ext), Y = P.A.map(x => AM.targets(x.a, x.O, h));
  // (1) grade
  let gr = 0; G.f.forEach(x => { if (x.res || x.f !== f || x.h !== h) return; const ai = P.A.findIndex(a => a.a.key === x.k); if (ai < 0) return; const a = P.A[ai], t = a.a.d.indexOf(x.d); if (t < 0 || t + h >= a.n) return;
    const ls = AM.lossOf(x.tg, x.p, Y[ai], t), lb = AM.lossOf(x.tg, x.b0, Y[ai], t); if (isF(ls) && isF(lb)) { x.res = { ls, lb, di: t }; gr++; } });
  // (2) log today
  let W = null; if (cs.some(c => c.sel === 'STK')) { const Rn = AL.run(P, h, {}); W = Rn && Rn.W; }
  const fn = AL.finalNow(P, h); if (!fn) { console.log(gk, 'finalNow failed'); continue; } let added = 0;
  Object.keys(fn.now).forEach(k => { if (!samp(k, f)) return; const n = fn.now[k]; cs.forEach(c => { const id = k + '|' + h + '|' + c.tg + '|' + n.d; if (have[id]) return; let p;
      if (c.sel === 'STK') { const w = (W && W[c.tg]) || [1 / 3, 1 / 3, 1 / 3], A = n.p.LIN[c.tg], Bq = n.p.GBM[c.tg], C0 = n.p.B0[c.tg]; p = A.map((v, i) => w[0] * v + w[1] * Bq[i] + w[2] * C0[i]); } else if (n.p[c.sel]) p = n.p[c.sel][c.tg]; else return;
      const x = { id, k, f, h, tg: c.tg, d: n.d, p: p.map(r4), b0: n.p.B0[c.tg].map(r4), sel: c.sel, at: Date.now(), res: null }; G.f.push(x); have[id] = x; added++; }); });
  G.f = G.f.slice(-30000); console.log(gk, 'graded', gr, 'logged', added, ((Date.now() - t0) / 1000).toFixed(0) + 's'); fs.writeFileSync(LOGF, JSON.stringify(G)); }
// summary per cell: n graded, independent outcomes (dates spaced ≥ h sessions apart per asset-agnostic date index), skill vs B0
const S = {}; G.f.forEach(x => { const k = x.f + '|' + x.h + '|' + x.tg, s = S[k] = S[k] || { n: 0, ls: 0, lb: 0, dates: new Set(), logged: 0 }; s.logged++; if (x.res) { s.n++; s.ls += x.res.ls; s.lb += x.res.lb; s.dates.add(x.d); } });
G.sum = Object.fromEntries(Object.entries(S).map(([k, s]) => { const ds = [...s.dates].sort((a, b) => a - b), h = +k.split('|')[1]; let ind = 0, last = null; ds.forEach((d, i) => { if (last === null || i - last >= h) { ind++; last = i; } }); return [k, { logged: s.logged, graded: s.n, indep: ind, skill: s.lb ? +(1 - s.ls / s.lb).toFixed(4) : null }]; }));
fs.writeFileSync(LOGF, JSON.stringify(G)); console.log(JSON.stringify(G.sum));
