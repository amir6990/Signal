'use strict';
/* fw/live — live performance of production models, scored on real outcomes after each forecast was published.
   1 harvest: every published AMMIM snapshot (hub/data/ammim.json → hub.ammimnow.v1; optionally every past version from git
     history) queues each production, live-scored forecast once per cell × asset × date (live-pending.json).
   2 resolve: when h sessions have passed, the outcome is labelled exactly as in hub/js/core/ammim.js (s = σ20·√h logged with the
     forecast): T1 up if r > 0.5s, down if r < −0.5s, else flat; T5 = +s reached before −0.5s within h sessions (intraday high/low).
   3 score: per forecast date, Brier skill of the model against the module's own base rate b0 across that date's assets,
     1 − ΣBS(model)/ΣBS(b0). Dates are thinned to at least h sessions apart, so outcomes do not overlap (independent enough).
   4 drift: fw/drift CUSUM against the backtest holdout skill; a degraded champion is suspended automatically (Amir's rule: demotion
     automatic, promotion never). Targets T3/T4/T6 are not scored live yet and are reported as such. */
const fs = require('fs'), path = require('path'), cp = require('child_process'), C = require('./core'), X = require('./experiments'), R = require('./registry'), D = require('./drift');
const SCORED = { T1: 1, T5: 1 }, ROOT = path.join(__dirname, '..', '..');
const prodCells = () => { const S = R.state(), out = {}; Object.values(S.models).filter(m => m.state === 'production').forEach(m => { out[m.cell] = m; }); return out; };
const cellOf = (fam, h, tg) => fam + '|*|' + h + '|direction:' + tg;

/* pending forecasts wait in live-pending.json (a working queue, rewritten); once a forecast date is resolved its per-date
   aggregate goes to live-scores.jsonl (append-only, tiny). The raw forecasts stay reproducible from git history of hub/data/ammim.json. */
const QUEUE = 'live-pending.json', SCORES = 'live-scores.jsonl', GIVEUP_DAYS = 45;
const loadQ = () => C.readJson(QUEUE, { rows: [] }), saveQ = q => C.writeJson(QUEUE, q);
function harvest(doc, src) {
  const N = doc && doc.stores && doc.stores['hub.ammimnow.v1']; if (!N || !N.by) return 0;
  const P = prodCells(), q = loadQ(), have = new Set(q.rows.map(r => r.id)), done = new Set(C.readLines(SCORES).map(r => r.id)); let n = 0;
  Object.keys(N.by).forEach(key => { const o = N.by[key]; Object.keys(o.h || {}).forEach(h => { const e = o.h[h]; Object.keys(e.p || {}).forEach(tg => {
    const cell = cellOf(o.fam, h, tg); if (!P[cell] || !SCORED[tg] || !e.d || o.ext || e.ext) return; const id = cell + '|' + key + '|' + e.d;
    if (have.has(id) || done.has(cell + '|' + e.d)) return; have.add(id);
    q.rows.push({ id, cell, modelId: P[cell].modelId, asset: key, d: e.d, h: +h, tg, s: e.s, p: e.p[tg], b0: e.b0 && e.b0[tg], src }); n++; }); }); });
  if (n) saveQ(q); return n;
}
const ymd = d => new Date(Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100));
/* label what can be labelled; a forecast date is closed when all its rows are labelled or it is older than GIVEUP_DAYS */
function resolve(P, today) {
  const q = loadQ(), groups = {}, keep = []; today = today || new Date(C.now());
  q.rows.forEach(r => { (groups[r.cell + '|' + r.d] = groups[r.cell + '|' + r.d] || []).push(r); });
  let closed = 0; Object.keys(groups).forEach(id => { const rs = groups[id], ys = rs.map(r => label(r, P)), all = ys.every(Boolean), old = (today - ymd(rs[0].d)) / 864e5 > GIVEUP_DAYS;
    if (!all && !old) { keep.push.apply(keep, rs); return; }
    let bs = 0, bs0 = 0, n = 0; rs.forEach((r, i) => { const y = ys[i]; if (!y || !Array.isArray(r.p) || !Array.isArray(r.b0)) return; bs += brier(r.p, y[r.tg]); bs0 += brier(r.b0, y[r.tg]); n++; });
    C.append(SCORES, { id, cell: rs[0].cell, modelId: rs[0].modelId, d: rs[0].d, h: rs[0].h, bs: +bs.toFixed(6), bs0: +bs0.toFixed(6), n, unlabelled: rs.length - n, at: C.now() }); closed++; });
  q.rows = keep; saveQ(q); return { closed, pending: keep.length };
}
/* every committed version of hub/data/ammim.json since `since` (GitHub API; works on a shallow clone) */
function harvestGit(since) {
  let list = []; for (let pg = 1; pg < 50; pg++) { const b = JSON.parse(cp.execFileSync('gh', ['api', 'repos/amir6990/signal/commits?path=hub/data/ammim.json&per_page=100&page=' + pg + (since ? '&since=' + since : '')], { maxBuffer: 1 << 26 }).toString()); list = list.concat(b); if (b.length < 100) break; }
  let n = 0; list.reverse().forEach(c => { try { const raw = cp.execFileSync('gh', ['api', '-H', 'Accept: application/vnd.github.raw', 'repos/amir6990/signal/contents/hub/data/ammim.json?ref=' + c.sha], { maxBuffer: 1 << 28 }).toString(); n += harvest(JSON.parse(raw), 'git:' + c.sha.slice(0, 10)); } catch (e) { console.error('skip ' + c.sha.slice(0, 10) + ': ' + e.message.split('\n')[0]); } });
  return { commits: list.length, logged: n };
}
function prices() {
  if (!process.env.DATA_DIR) process.env.DATA_DIR = path.join(ROOT, 'hub', 'data');
  const L = require(path.join(ROOT, 'hub-research', 'lib', 'load.js')), by = {};
  L.stocks().concat(L.tgju()).forEach(a => { by[a.key] = L.prep(a.rows); }); return by;
}
/* label one logged forecast; null while h sessions have not passed */
function label(r, P) {
  const X0 = P[r.asset]; if (!X0) return null; const t = X0.d.indexOf(r.d); if (t < 0 || t + r.h >= X0.n || !(r.s > 0)) return null;
  const c0 = X0.c[t], TP = Math.log(1 + r.s), SL = Math.log(1 - 0.5 * r.s); let lab5 = 0, done = false;
  for (let q = t + 1; q <= t + r.h; q++) { const hq = Math.log(Math.max(X0.h[q], X0.c[q]) / c0), lq = Math.log(Math.min(X0.l[q], X0.c[q]) / c0); if (!done) { if (lq <= SL) { done = true; } else if (hq >= TP) { lab5 = 1; done = true; } } }
  const ret = Math.log(X0.c[t + r.h] / c0); return { T1: ret > 0.5 * r.s ? [1, 0, 0] : ret < -0.5 * r.s ? [0, 1, 0] : [0, 0, 1], T5: [lab5], ret, end: X0.d[t + r.h] };
}
const brier = (p, y) => { if (y.length === 3) { const q = [p[0], p[1], Math.max(0, 1 - p[0] - p[1])]; return q.reduce((s, v, i) => s + (v - y[i]) ** 2, 0); } return (p[0] - y[0]) ** 2; };
/* per cell: one skill value per resolved forecast date, dates >= h sessions apart */
function score(P) {
  const cells = {}; C.latest(SCORES).filter(r => r.n > 0).forEach(r => { const c = cells[r.cell] = cells[r.cell] || { h: r.h, modelId: r.modelId, dates: {} }; c.dates[r.d] = r; });
  Object.values(cells).forEach(c => { const ds = Object.keys(c.dates).map(Number).sort((a, b) => a - b), keep = []; let last = null;
    ds.forEach(d => { if (last == null || sessionsBetween(P, last, d) >= c.h) { keep.push(d); last = d; } });
    c.outcomes = keep.map(d => ({ date: d, value: c.dates[d].bs0 > 0 ? 1 - c.dates[d].bs / c.dates[d].bs0 : 0, n: c.dates[d].n })); });
  return cells;
}
let REFX = null; function sessionsBetween(P, a, b) { if (!REFX) REFX = P['g:sekee'] || Object.values(P)[0]; const i = REFX.d.indexOf(a), j = REFX.d.indexOf(b); return i >= 0 && j >= 0 ? j - i : Infinity; }
/* run drift for every production cell that is scored live; returns a summary per cell */
function run(opt) {
  opt = opt || {}; const P = opt.prices || prices(), res = opt.dry ? null : resolve(P), cells = score(P), prod = prodCells(), out = [];
  Object.keys(prod).forEach(cell => { const m = prod[cell], tg = cell.split(':').pop(), e = X.get(m.expId);
    if (!SCORED[tg]) { out.push({ cell, modelId: m.modelId, status: 'not-scored', why: 'target ' + tg + ' is not scored live yet' }); return; }
    const c = cells[cell] || { outcomes: [] }, xs = c.outcomes, mu = e.results.skill ? e.results.skill.hold : 0;
    const sdLive = xs.length > 2 ? C.sd(xs.map(x => x.value)) : null, sd = Math.max(sdLive || 0, 0.05);   // backtest per-date sd is not stored; live sd with a floor
    const r = opt.dry ? D.evaluate({ modelId: m.modelId, expect: { mu, sd }, outcomes: xs }) : D.run({ modelId: m.modelId, expect: { mu, sd }, outcomes: xs });
    out.push(Object.assign({ cell, expectedSkill: mu, sdUsed: sd, liveMean: xs.length ? C.mean(xs.map(x => x.value)) : null }, r)); });
  return out;
}
module.exports = { harvest, harvestGit, prices, label, resolve, score, run, brier, QUEUE, SCORES };
