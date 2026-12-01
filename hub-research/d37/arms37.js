// directive 37: fixed vs adaptive edge — runs the pre-registered arms on the dumped walk-forward record (see PREREGISTRATION.md)
// usage: node arms37.js d37-stock20.json > out
const fs = require('fs'); const D = JSON.parse(fs.readFileSync(process.argv[2])); const COST = 0.022, GT = [0.1, 0.2, 0.3, 0.4, 0.5], GQ = [0.05, 0.10, 0.20, 0.30, 0.50], SG_T = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6], SG_Q = [0.05, 0.10, 0.20, 0.30, 0.40, 0.50];
const TRAIL = 250, LAG = 21, MINTR = 200, BLOCK = 20, B = 2000;
let seed = 37; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// ---- group executable rows by date
const byC = new Map(); for (let i = 0; i < D.n; i++) { if (!D.K[i] || D.RO[i] == null) continue; const c = D.C[i]; let g = byC.get(c); if (!g) byC.set(c, g = { s: [], r: [] }); g.s.push(D.S[i]); g.r.push(D.RO[i] - COST); }
const dates = [...byC.keys()].filter(c => byC.get(c).s.length >= 30).sort((a, b) => a - b); const split = D.split;
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
// per date: for each grid param → {n, sel(net mean of picks), ex(excess)}; shuffled: permute s inside the date
function table(shuffle, grids) { const out = {}; dates.forEach(c => { const g = byC.get(c), N = g.s.length; let s = g.s; if (shuffle) { s = g.s.slice(); for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = s[i]; s[i] = s[j]; s[j] = t; } }
    const idx = Array.from({ length: N }, (_, i) => i).sort((a, b) => s[b] - s[a]); const pre = new Float64Array(N + 1); idx.forEach((i, k) => pre[k + 1] = pre[k] + g.r[i]); const all = pre[N] / N, ss = idx.map(i => s[i]);
    const pick = k => k > 0 ? { n: k, sel: pre[k] / k, ex: pre[k] / k - all } : { n: 0, sel: 0, ex: 0, none: true }; const o = { all, N, t: {}, q: {} };
    grids.t.forEach(th => { let k = 0; while (k < N && ss[k] >= th) k++; o.t[th] = pick(k); }); grids.q.forEach(q => o.q[q] = pick(Math.max(1, Math.floor(N * q)))); out[c] = o; }); return out; }
// ---- adaptive selection at date c from resolved dates in (c-TRAIL .. c-LAG)
function chooseParam(T, c, kind, grid, dflt) { let best = dflt, bv = -Infinity, tot = {}; const ds = dates.filter(d => d <= c - LAG && d >= c - TRAIL); const stat = {}; grid.forEach(p => { let n = 0, v = []; ds.forEach(d => { const x = T[d][kind][p]; if (!x.none) { v.push(x.ex); n += x.n; } }); stat[p] = { n, m: v.length ? mean(v) : NaN }; });
  if (!grid.every(p => stat[p].n >= MINTR)) return dflt; grid.forEach(p => { if (stat[p].m > bv + 1e-12) { bv = stat[p].m; best = p; } }); return best; }
const first = dates[0] + TRAIL + LAG; const EV = dates.filter(c => c >= first);
function arms(T) { const R = { 'F-θ': [], 'F-q': [], 'A-θ': [], 'A-q': [], 'G-q': [], pT: [], pQ: [] }; const ds = dates; EV.forEach(c => { const pT = chooseParam(T, c, 't', GT, 0.4), pQ = chooseParam(T, c, 'q', GQ, 0.2); R.pT.push(pT); R.pQ.push(pQ);
    R['F-θ'].push(T[c].t[0.4]); R['F-q'].push(T[c].q[0.2]); R['A-θ'].push(T[c].t[pT]); R['A-q'].push(T[c].q[pQ]);
    const win = ds.filter(d => d <= c - LAG && d >= c - TRAIL).map(d => T[d].q[0.2].ex); R['G-q'].push(win.length && mean(win) > 0 ? T[c].q[0.2] : { n: 0, sel: 0, ex: 0, none: true }); }); return R; }
// moving-block bootstrap of the mean (centred), one-sided p for mean > 0
function boot(d, block, nb) { const n = d.length, m = mean(d), z = d.map(x => x - m); let ge = 0; const nbk = Math.ceil(n / block); for (let b = 0; b < nb; b++) { let s = 0, k = 0; for (let j = 0; j < nbk; j++) { const st = Math.floor(rnd() * Math.max(1, n - block + 1)); for (let u = 0; u < block && k < n; u++, k++) s += z[st + u]; } if (s / n >= m) ge++; } return { mean: m, p: (1 + ge) / (nb + 1), n }; }
const pc = x => (x * 100).toFixed(2) + '%';
const real = table(false, { t: [...new Set([...GT, ...SG_T])], q: [...new Set([...GQ, ...SG_Q])] }); const R = arms(real); const out = { sel: D.sel, record: [D.cal[D.start], D.cal[D.split], D.cal[D.end]], evalFrom: D.cal[EV[0]], evalDates: EV.length };
console.log('record', out.record.join(' → '), '| eval from', out.evalFrom, '| dates', EV.length, '| rows executable', [...byC.values()].reduce((a, g) => a + g.s.length, 0));
// ---- arm summary
const ex = k => R[k].map(x => x.ex), sel = k => R[k].map(x => x.sel), part = f => EV.map((c, i) => f(c) ? i : -1).filter(i => i >= 0), vi = part(c => c < split), hi = part(c => c >= split);
console.log('\n== arms (excess over all executable entries, per 20-session trade, after 2.2 % cost)');
['F-θ', 'F-q', 'A-θ', 'A-q', 'G-q'].forEach(k => { const e = ex(k), s = sel(k), st = R[k].map(x => x.n); const bt = boot(e, BLOCK, B), bv = boot(vi.map(i => e[i]), BLOCK, B), bh = boot(hi.map(i => e[i]), BLOCK, B);
  console.log(k.padEnd(4), 'excess', pc(bt.mean), 'p', bt.p.toFixed(3), '| val', pc(bv.mean), 'p', bv.p.toFixed(3), '| hold', pc(bh.mean), 'p', bh.p.toFixed(3), '| net', pc(mean(s)), '| mean picks/date', mean(st).toFixed(1), '| dates with picks', st.filter(n => n > 0).length + '/' + st.length); out[k] = { ex: bt.mean, p: bt.p, val: bv.mean, hold: bh.mean, net: mean(s) }; });
console.log('A-θ chosen θ share:', GT.map(t => t + ':' + (R.pT.filter(x => x === t).length / R.pT.length * 100).toFixed(0) + '%').join(' '), '| A-q chosen q share:', GQ.map(t => t + ':' + (R.pQ.filter(x => x === t).length / R.pQ.length * 100).toFixed(0) + '%').join(' '));
// ---- tests D1..D3
const diff = (a, b) => R[a].map((x, i) => x.ex - R[b][i].ex); const Dk = { D1: ['A-q', 'F-q'], D2: ['A-θ', 'F-θ'], D3: ['G-q', 'F-q'] }; const pv = [];
console.log('\n== tests (one-sided block bootstrap)'); Object.keys(Dk).forEach(k => { const d = diff(...Dk[k]), b = boot(d, BLOCK, B), v = mean(vi.map(i => d[i])), h = mean(hi.map(i => d[i])); pv.push([k, b.p]); out[k] = { diff: b.mean, p: b.p, val: v, hold: h }; console.log(k, Dk[k].join(' − '), 'diff', pc(b.mean), 'p', b.p.toFixed(3), '| val', pc(v), '| hold', pc(h)); });
// BH
const srt = pv.slice().sort((a, b) => a[1] - b[1]); let qv = {}, mn = 1; for (let i = srt.length - 1; i >= 0; i--) { mn = Math.min(mn, srt[i][1] * srt.length / (i + 1)); qv[srt[i][0]] = mn; } console.log('BH q-values', JSON.stringify(Object.fromEntries(Object.entries(qv).map(([k, v]) => [k, +v.toFixed(3)])))); out.bh = qv;
// ---- sensitivity grid (whole record, not only the eval window), plateau/spike
console.log('\n== sensitivity of the edge (excess per trade; block bootstrap p; val | hold)');
function grid(kind, params, label) { const rows = params.map(p => { const e = dates.map(c => real[c][kind][p].ex), v = dates.filter(c => c < split).map(c => real[c][kind][p].ex), h = dates.filter(c => c >= split).map(c => real[c][kind][p].ex); const b = boot(e, BLOCK, 1000), bv = boot(v, BLOCK, 1000), bh = boot(h, BLOCK, 1000);
    return { p, ex: b.mean, pv: b.p, val: bv.mean, vp: bv.p, hold: bh.mean, hp: bh.p, n: mean(dates.map(c => real[c][kind][p].n)) }; }); rows.forEach(r => console.log(label, String(r.p).padEnd(5), 'excess', pc(r.ex).padStart(7), 'p', r.pv.toFixed(3), '| val', pc(r.val).padStart(7), 'p', r.vp.toFixed(3), '| hold', pc(r.hold).padStart(7), 'p', r.hp.toFixed(3), '| picks/date', r.n.toFixed(1)));
  const good = rows.map(r => r.val > 0 && r.vp < 0.10 && r.hold > 0 && r.hp < 0.10); let run = 0, mx = 0; good.forEach(g => { run = g ? run + 1 : 0; mx = Math.max(mx, run); }); console.log(label, 'longest run of adjacent points passing in both parts:', mx, mx >= 3 ? '→ PLATEAU' : '→ spike / not robust'); return { rows, plateau: mx >= 3, run: mx }; }
out.sensT = grid('t', SG_T, 'θ'); out.sensQ = grid('q', SG_Q, 'q');
// ---- Monte Carlo 1: random-entry null for the fixed rules on the eval window
console.log('\n== Monte Carlo 1: random entries (same number of picks per date), 2000 draws');
function randNull(kind, p) { const obs = mean(EV.map(c => real[c][kind][p].ex)), nulls = new Float64Array(2000); const ns = EV.map(c => real[c][kind][p].n); for (let b = 0; b < 2000; b++) { let tot = 0; EV.forEach((c, i) => { const g = byC.get(c), N = g.r.length, k = ns[i]; if (!k) return; const idx = Array.from({ length: N }, (_, j) => j); let s = 0; for (let j = 0; j < k; j++) { const u = j + Math.floor(rnd() * (N - j)); const t = idx[j]; idx[j] = idx[u]; idx[u] = t; s += g.r[idx[j]]; } tot += s / k - real[c].all; }); nulls[b] = tot / EV.length; }
  const sd = Array.from(nulls).sort((a, b) => a - b), pp = (1 + sd.filter(x => x >= obs).length) / 2001; return { obs, p: pp, null95: sd[1899], nullMean: mean(sd) }; }
out.mc1 = { 'F-θ': randNull('t', 0.4), 'F-q': randNull('q', 0.2) }; Object.keys(out.mc1).forEach(k => console.log(k, 'observed', pc(out.mc1[k].obs), '| null mean', pc(out.mc1[k].nullMean), '95th pct', pc(out.mc1[k].null95), '| MC p', out.mc1[k].p.toFixed(4)));
// ---- Monte Carlo 2: adaptation null (scores shuffled inside each date → no edge)
console.log('\n== Monte Carlo 2: adaptation null (scores shuffled within date), 200 draws');
const nul = { D1: [], D2: [], D3: [] }; for (let b = 0; b < 200; b++) { const T = table(true, { t: GT, q: GQ }), A = arms(T); const m = k => mean(A[k].map(x => x.ex)); nul.D1.push(m('A-q') - m('F-q')); nul.D2.push(m('A-θ') - m('F-θ')); nul.D3.push(m('G-q') - m('F-q')); }
out.mc2 = {}; Object.keys(nul).forEach(k => { const s = nul[k].slice().sort((a, b) => a - b), obs = out[k].diff, p95 = s[Math.floor(0.95 * s.length) - 1], pp = (1 + s.filter(x => x >= obs).length) / (s.length + 1); out.mc2[k] = { null_mean: mean(s), p95, obs, p: pp }; console.log(k, 'null mean', pc(mean(s)), '95th pct', pc(p95), '| observed', pc(obs), '| p vs null', pp.toFixed(3), obs > p95 ? 'beats null' : 'does NOT beat null'); });
// ---- Monte Carlo 3: sleeve-sequence bootstrap → drawdown, 250-session result, P(loss)
console.log('\n== Monte Carlo 3: equity of each arm, block bootstrap of the date sequence (2000 draws)');
function eqMC(k) { const s = R[k].map(x => x.sel), n = s.length, nbk = Math.ceil(n / BLOCK), dd = [], ret = []; for (let b = 0; b < 2000; b++) { const path = []; for (let j = 0; j < nbk; j++) { const st = Math.floor(rnd() * Math.max(1, n - BLOCK + 1)); for (let u = 0; u < BLOCK && path.length < n; u++) path.push(s[st + u]); }
    let eq = 1, pk = 1, md = 0; path.forEach(x => { eq *= 1 + x / 20; pk = Math.max(pk, eq); md = Math.max(md, 1 - eq / pk); }); dd.push(md); let e2 = 1; path.slice(0, 250).forEach(x => e2 *= 1 + x / 20); ret.push(e2 - 1); }
  const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(p * a.length)]; return { mddMed: q(dd, 0.5), mdd95: q(dd, 0.95), r250Med: q(ret, 0.5), r250p5: q(ret, 0.05), pLoss: ret.filter(x => x < 0).length / ret.length }; }
out.mc3 = {}; ['F-θ', 'F-q', 'A-θ', 'A-q', 'G-q'].forEach(k => { out.mc3[k] = eqMC(k); const o = out.mc3[k]; console.log(k.padEnd(4), 'max drawdown median', pc(o.mddMed), '95th', pc(o.mdd95), '| 250-session return median', pc(o.r250Med), '5th pct', pc(o.r250p5), '| P(loss over 250 sessions)', pc(o.pLoss)); });
fs.writeFileSync(process.argv[2].replace('.json', '-arms.json'), JSON.stringify(out));
