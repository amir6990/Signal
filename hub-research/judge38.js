// directive 38 — judge every finished experiment in one separate BH family (pre-registered upper bound 375 tests; tests not run stay in the denominator as p = 1).
// Candidate results only: nothing here is wired into central.js. Output: out/results38.json and the `res` list inside hub/data/research.json.
const fs = require('fs'), path = require('path'); const CORE = process.env.CORE || path.join(__dirname, '..', 'hub', 'js', 'core'), OUT = process.env.OUT || path.join(__dirname, 'out'), DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'hub', 'data');
globalThis.Hub = { util: { store: { get: (k, d) => d, set: () => {} } } }; ['cycles', 'modellab', 'ammim', 'ammimlab'].forEach(m => require(path.join(CORE, m + '.js'))); const AL = Hub.ammimlab, AM = Hub.ammim; AL.setExt(true);
// model-family agreement on the latest forecast (T1 net direction = P(up) - P(down)); read-only, from the stored current forecasts
function agreement(fam, h, now) { const GR = { base: ['B0', 'B1'], linear: ['PREV', 'PPREV', 'LIN', 'LAS', 'ENT', 'QR'], tree: ['GBM'] }, cnt = { agree_up: 0, agree_down: 0, split: 0, weak: 0 }, per = {}; let sp = 0, n = 0;
  Object.keys(now).forEach(k => { const p = now[k].p; if (!p) return; const net = c => p[c] && p[c].T1 ? p[c].T1[0] - p[c].T1[1] : null, all = [].concat(...Object.values(GR)).map(net).filter(v => v != null); if (all.length < 3) return;
    const m = all.reduce((a, b) => a + b, 0) / all.length, sd = Math.sqrt(all.reduce((a, b) => a + (b - m) * (b - m), 0) / all.length), gs = Object.values(GR).map(g => { const v = g.map(net).filter(x => x != null); if (!v.length) return 0; const a = v.reduce((x, y) => x + y, 0) / v.length; return Math.abs(a) < 0.05 ? 0 : a > 0 ? 1 : -1; });
    const up = gs.filter(x => x > 0).length, dn = gs.filter(x => x < 0).length, st = up && dn ? 'split' : up === 3 ? 'agree_up' : dn === 3 ? 'agree_down' : 'weak'; cnt[st]++; sp += sd; n++; if (Object.keys(now).length <= 12) per[k] = { net: +m.toFixed(3), sd: +sd.toFixed(3), groups: gs, st }; });
  return { f: fam, h, n, spread: n ? +(sp / n).toFixed(3) : null, states: cnt, per }; }
const AG = [], Es = [], TOTAL = +process.env.TOTAL || 375, files = fs.readdirSync(OUT).filter(f => /^[0-9a-f]{12}\.json$/.test(f)), J = {}; let real = 0; const meta = {};
for (const f of files) { const X = JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); if (X.none || !X.H || !X.H.t) continue; (J[X.fam] = J[X.fam] || {})[X.h] = { t: X.H.t }; meta[X.fam + '|' + X.h] = X.id; if (X.H.now) AG.push(agreement(X.fam, X.h, X.H.now)); if (X.H.E && X.H.E.p != null) Es.push(Object.assign({ fam: X.fam }, X.H.E)); real += Object.keys(X.H.t).length; }
// pad to the pre-registered denominator
const pad = Math.max(0, TOTAL - real); J._pad = { 0: { t: {} } }; for (let i = 0; i < pad; i++) J._pad[0].t['P' + i] = { p: 1, cand: { B0: { h: 0 } }, sel: 'B0', thirds: [], indep: 0 };
const D = AL.decide(J); delete J._pad; const res = [];
Object.keys(J).forEach(f => Object.keys(J[f]).forEach(h => Object.keys(J[f][h].t).forEach(tg => { const x = J[f][h].t[tg], c = x.cand[x.sel] || {}; res.push({ id: meta[f + '|' + h], f, h: +h, tg, sel: x.sel, alt: x.alt || null, st: x.st, skillV: c.v, skillH: c.h, p: x.p, q: x.q, indep: x.indep, nPos: x.nPos, why: x.why,
  ext: ['LAS', 'ENT', 'QR'].includes(x.sel), extH: ['LAS', 'ENT', 'QR'].map(cd => [cd, (x.cand[cd] || {}).h]) }); })));
// test E (adaptive vs fixed): its own BH over the 9 pre-registered tests (unrun = p 1)
const ps = Es.map(e => e.p).sort((a, b) => a - b), EQ = Es.map(e => { const r = ps.filter(v => v <= e.p).length; return Math.min(1, e.p * 9 / r); }); Es.forEach((e, i) => { e.q = EQ[i]; });
const sum = { a: 0, t: 0, r: 0, n: 0 }; res.forEach(r => { sum[r.st[0] === 'a' ? 'a' : r.st[0] === 't' ? 't' : r.st[0] === 'r' ? 'r' : 'n']++; });
fs.writeFileSync(path.join(OUT, 'results38.json'), JSON.stringify({ at: Date.now(), total: TOTAL, run: real, m: D.m - pad, res, E: Es, agree: AG }));
const rf = path.join(DATA, 'research.json'), cur = (() => { try { return JSON.parse(fs.readFileSync(rf, 'utf8')); } catch (e) { return null; } })(), st = cur && cur.stores && cur.stores['hub.research.v1'];
if (st && !process.env.NOPUB) { st.res = res; st.E = Es; st.agree = AG; st.bh = { total: TOTAL, run: real, complete: real >= TOTAL, note: 'provisional until all pre-registered tests (A–E) have run; unrun tests stay at p = 1 in the denominator' }; fs.writeFileSync(rf + '.tmp', JSON.stringify(cur)); fs.renameSync(rf + '.tmp', rf); }
console.log('judged', real, 'tests of', TOTAL, '(' + pad + ' padded at p=1) — approved', sum.a, 'trial', sum.t, 'rejected', sum.r, 'none', sum.n, '— candidates from the new learners selected:', res.filter(r => r.ext).length);
