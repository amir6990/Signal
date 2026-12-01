// directive 38 — judge every finished experiment in one separate BH family (pre-registered upper bound 375 tests; tests not run stay in the denominator as p = 1).
// Candidate results only: nothing here is wired into central.js. Output: out/results38.json and the `res` list inside hub/data/research.json.
const fs = require('fs'), path = require('path'); const CORE = process.env.CORE || path.join(__dirname, '..', 'hub', 'js', 'core'), OUT = process.env.OUT || path.join(__dirname, 'out'), DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'hub', 'data');
globalThis.Hub = { util: { store: { get: (k, d) => d, set: () => {} } } }; ['cycles', 'modellab', 'ammim', 'ammimlab'].forEach(m => require(path.join(CORE, m + '.js'))); const AL = Hub.ammimlab, AM = Hub.ammim; AL.setExt(true);
const Es = [], TOTAL = 375, files = fs.readdirSync(OUT).filter(f => /^[0-9a-f]{12}\.json$/.test(f)), J = {}; let real = 0; const meta = {};
for (const f of files) { const X = JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); if (X.none || !X.H || !X.H.t) continue; (J[X.fam] = J[X.fam] || {})[X.h] = { t: X.H.t }; meta[X.fam + '|' + X.h] = X.id; if (X.H.E && X.H.E.p != null) Es.push(Object.assign({ fam: X.fam }, X.H.E)); real += Object.keys(X.H.t).length; }
// pad to the pre-registered denominator
const pad = Math.max(0, TOTAL - real); J._pad = { 0: { t: {} } }; for (let i = 0; i < pad; i++) J._pad[0].t['P' + i] = { p: 1, cand: { B0: { h: 0 } }, sel: 'B0', thirds: [], indep: 0 };
const D = AL.decide(J); delete J._pad; const res = [];
Object.keys(J).forEach(f => Object.keys(J[f]).forEach(h => Object.keys(J[f][h].t).forEach(tg => { const x = J[f][h].t[tg], c = x.cand[x.sel] || {}; res.push({ id: meta[f + '|' + h], f, h: +h, tg, sel: x.sel, alt: x.alt || null, st: x.st, skillV: c.v, skillH: c.h, p: x.p, q: x.q, indep: x.indep, nPos: x.nPos, why: x.why,
  ext: ['LAS', 'ENT', 'QR'].includes(x.sel), extH: ['LAS', 'ENT', 'QR'].map(cd => [cd, (x.cand[cd] || {}).h]) }); })));
// test E (adaptive vs fixed): its own BH over the 9 pre-registered tests (unrun = p 1)
const ps = Es.map(e => e.p).sort((a, b) => a - b), EQ = Es.map(e => { const r = ps.filter(v => v <= e.p).length; return Math.min(1, e.p * 9 / r); }); Es.forEach((e, i) => { e.q = EQ[i]; });
const sum = { a: 0, t: 0, r: 0, n: 0 }; res.forEach(r => { sum[r.st[0] === 'a' ? 'a' : r.st[0] === 't' ? 't' : r.st[0] === 'r' ? 'r' : 'n']++; });
fs.writeFileSync(path.join(OUT, 'results38.json'), JSON.stringify({ at: Date.now(), total: TOTAL, run: real, m: D.m - pad, res, E: Es }));
const rf = path.join(DATA, 'research.json'), cur = (() => { try { return JSON.parse(fs.readFileSync(rf, 'utf8')); } catch (e) { return null; } })(), st = cur && cur.stores && cur.stores['hub.research.v1'];
if (st) { st.res = res; st.E = Es; st.bh = { total: TOTAL, run: real, complete: real >= TOTAL, note: 'provisional until all pre-registered tests (A–E) have run; unrun tests stay at p = 1 in the denominator' }; fs.writeFileSync(rf + '.tmp', JSON.stringify(cur)); fs.renameSync(rf + '.tmp', rf); }
console.log('judged', real, 'tests of', TOTAL, '(' + pad + ' padded at p=1) — approved', sum.a, 'trial', sum.t, 'rejected', sum.r, 'none', sum.n, '— candidates from the new learners selected:', res.filter(r => r.ext).length);
