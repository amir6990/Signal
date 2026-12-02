// directive 38, addendum I — what the live register should be expected to show, derived from the holdout (NOT live evidence).
// For each nominated cell: per-date loss difference (B0 minus selected) on holdout rows; draw n random dates (n = number of independent live outcomes),
// live skill = sum(diff)/sum(B0 loss) over the drawn dates. Reports P(skill>0), quantiles. Variant "nolock": limit-locked stock rows removed.
// usage: OUT=… DATA_DIR=… FAMH=stock:1,stock:5 node proj38.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0]; process.env.EXT = '1';
const B = new Function('require', '__dirname', 'process', src + '; return { family, AL, AM };')(require, __dirname, process), family = B.family, AL = B.AL, AM = B.AM, isF = AM.isF;
const OUT = process.env.OUT || path.join(__dirname, 'out'), FIN = JSON.parse(fs.readFileSync(path.join(OUT, 'final38.json'), 'utf8'));
const cells = FIN.cells.filter(c => c.tier === 'robust'), groups = {}; cells.forEach(c => (groups[c.f + ':' + c.h] = groups[c.f + ':' + c.h] || []).push(c));
const want = process.env.FAMH ? process.env.FAMH.split(',') : Object.keys(groups);
let rng = 12345; const rand = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
function sim(S, n, B = 4000) { const ks = Object.keys(S), N = ks.length; if (N < n) return null; const sk = [];
  for (let b = 0; b < B; b++) { let d = 0, bs = 0; for (let i = 0; i < n; i++) { const s = S[ks[Math.floor(rand() * N)]]; d += s[0]; bs += s[1]; } sk.push(bs > 0 ? d / bs : 0); }
  sk.sort((x, y) => x - y); return { p_pos: +(sk.filter(v => v > 0).length / B).toFixed(3), p10: +q(sk, .1).toFixed(3), p50: +q(sk, .5).toFixed(3), p90: +q(sk, .9).toFixed(3) }; }
const RES = {}; const rf = path.join(OUT, process.env.PF || 'proj38.json'); try { Object.assign(RES, JSON.parse(fs.readFileSync(rf, 'utf8'))); } catch (e) { }
for (const gk of want) { const cs = groups[gk]; if (!cs) continue; const [f, hs] = gk.split(':'), h = +hs, t0 = Date.now(), F = family(f), P = AL.build(f, F.A, F.ext), Rn = AL.run(P, h, {}); if (!Rn) continue; const sp = Rn.split, e = Rn.end, Y = Rn.Y;
  for (const c of cs) { const S = {}, S2 = {}; let rows = 0;
    for (const r of Rn.R) { if (r.c < sp || r.c > e) continue; const a = AM.lossOf(c.tg, AL.getP(r.p, c.sel, c.tg), Y[r.ai], r.t), b = AM.lossOf(c.tg, AL.getP(r.p, 'B0', c.tg), Y[r.ai], r.t); if (!isF(a) || !isF(b)) continue; rows++;
      const s = S[r.c] = S[r.c] || [0, 0, 0]; s[0] += (b - a); s[1] += b; s[2]++;
      const ln = P.A[r.ai].F && P.A[r.ai].F.lockNow ? P.A[r.ai].F.lockNow[r.t] : NaN; if (!(isF(ln) && ln !== 0)) { const s2 = S2[r.c] = S2[r.c] || [0, 0, 0]; s2[0] += (b - a); s2[1] += b; s2[2]++; } }
    // per-date values are means over assets: normalise so that every date weighs one outcome
    const norm = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v[0] / v[2], v[1] / v[2]]]));
    const A = norm(S), Bn = norm(S2), tot = o => { let d = 0, b = 0; Object.values(o).forEach(v => { d += v[0]; b += v[1]; }); return b ? +(d / b).toFixed(4) : null; };
    RES[c.f + '|' + c.h + '|' + c.tg] = { sel: c.sel, dates: Object.keys(A).length, rows, holdSkill: tot(A), n10: sim(A, 10), n20: sim(A, 20), n40: sim(A, 40), nolock: f === 'stock' || f === 'gold' ? { holdSkill: tot(Bn), n10: sim(Bn, 10), n20: sim(Bn, 20) } : null };
    console.log(c.f, 'h' + h, c.tg, c.sel, 'hold', RES[c.f + '|' + c.h + '|' + c.tg].holdSkill, 'n10', JSON.stringify(RES[c.f + '|' + c.h + '|' + c.tg].n10)); }
  fs.writeFileSync(rf, JSON.stringify(RES)); console.log(gk, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
