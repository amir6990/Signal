// Research only — changes no weight, threshold or strategy. Reads the engine's back-test trades (bt-trades.json, written by
// scripts/cloud/engine.mjs when RESEARCH_OUT is set) and the validation report, and writes a small summary for three questions:
//   C · does pooling assets by sector (or partial pooling) find assets the per-asset gate misses, and does it hold out of sample?
//   D · what does the short horizon add over the medium and long ones, after costs, drawdown and across regimes and years?
//   B · how much history does each horizon need per asset, and does the edge depend on how long an asset's history is?
// Every approval rule below is decided ONLY on trades that entered on or before the decision date and scored ONLY on trades that
// entered after it, so no rule sees the trades it is scored on. Two decision dates are used: the engine's own split and an earlier one.
// usage: node scripts/research/pooling.mjs <bt-trades.json> <val-report.json|-> <out.json>
import fs from 'node:fs';

const [, , IN, VR, OUT] = process.argv;
if (!IN || !OUT) { console.error('usage: pooling.mjs <bt-trades.json> <val-report.json|-> <out.json>'); process.exit(2); }
const D = JSON.parse(fs.readFileSync(IN, 'utf8'));
if (!D || !D.T || !D.T.length) { fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), none: true })); process.exit(0); }
const V = VR && VR !== '-' && fs.existsSync(VR) ? JSON.parse(fs.readFileSync(VR, 'utf8')) : null;

// ---------- helpers ----------
const r4 = v => (Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null);
const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const sdev = a => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); };
const ncdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const tOne = a => { const n = a.length, s = sdev(a); return n >= 2 && s > 0 ? mean(a) / (s / Math.sqrt(n)) : NaN; };
const pOne = a => { const t = tOne(a); return Number.isFinite(t) ? 1 - ncdf(t) : NaN; }; // one-sided, H1: mean > 0 (normal approx.)
const welch = (a, b) => { if (a.length < 2 || b.length < 2) return null; const va = sdev(a) ** 2 / a.length, vb = sdev(b) ** 2 / b.length; const t = (mean(a) - mean(b)) / Math.sqrt(va + vb); return { diff: r4(mean(a) - mean(b)), t: r4(t), p: r4(2 * (1 - ncdf(Math.abs(t)))) }; };
const bh = (pv, q) => { const ks = Object.keys(pv).filter(k => Number.isFinite(pv[k])).sort((a, b) => pv[a] - pv[b]), m = ks.length; let kmax = 0; ks.forEach((k, i) => { if (pv[k] <= q * (i + 1) / m) kmax = i + 1; }); const pass = {}; ks.slice(0, kmax).forEach(k => { pass[k] = true; }); return pass; };
const year = d => Math.floor(d / 1e4);

// net results per trade: r is already net of one round-trip cost; r2 = doubled cost, r3 = tripled cost
const C = D.cols.reduce((o, c, i) => ((o[c] = i), o), {});
const T = D.T.map(x => ({ key: x[C.key], strat: x[C.strat], a: x[C.asset], d: x[C.d], r: x[C.r], cr: x[C.cr] || 0, days: x[C.days], rg: x[C.rg] || '', hk: x[C.hk] || '' }));
T.forEach(t => { t.r2 = t.r - t.cr; t.r3 = t.r - 2 * t.cr; });
const META = D.meta || [], SYM = D.syms || [];
const sector = a => { const m = META[a]; return m && m[1] ? m[1] : 'نامشخص'; };
const histLen = a => { const m = META[a]; return m ? m[3] : 0; };
const firstDate = a => { const m = META[a]; return m ? Number(String(m[4]).replace(/\D/g, '').slice(0, 8)) || 0 : 0; };

function stats(tr) { // tr sorted by date inside
  if (!tr.length) return { n: 0 };
  const s = tr.slice().sort((x, y) => x.d - y.d), r = s.map(t => t.r), r2 = s.map(t => t.r2), w = r.filter(v => v > 0), l = r.filter(v => v <= 0);
  let eq = 0, pk = 0, mdd = 0; s.forEach(t => { eq += t.r; if (eq > pk) pk = eq; if (eq - pk < mdd) mdd = eq - pk; });
  const gw = w.reduce((a, b) => a + b, 0), gl = -l.reduce((a, b) => a + b, 0);
  const rg = {}; s.forEach(t => { (rg[t.rg || '?'] = rg[t.rg || '?'] || []).push(t.r2); });
  const yr = {}; s.forEach(t => { (yr[year(t.d)] = yr[year(t.d)] || []).push(t.r2); });
  return { n: s.length, assets: new Set(s.map(t => t.a)).size, hit: r4(w.length / s.length), avgR: r4(mean(r)), avgR2: r4(mean(r2)), avgR3: r4(mean(s.map(t => t.r3))),
    payoff: r4(w.length && l.length ? mean(w) / -mean(l) : NaN), pf: r4(gl > 0 ? gw / gl : NaN), mddR: r4(mdd), days: r4(mean(s.map(t => t.days))),
    rPer100d: r4(mean(r) / Math.max(1, mean(s.map(t => t.days))) * 100), t2: r4(tOne(r2)), p2: r4(pOne(r2)),
    byRg: Object.fromEntries(Object.keys(rg).map(k => [k, [rg[k].length, r4(mean(rg[k]))]])),
    byYear: Object.fromEntries(Object.keys(yr).map(k => [k, [yr[k].length, r4(mean(yr[k]))]])) };
}
const slim = s => (s && s.n ? { n: s.n, assets: s.assets, hit: s.hit, avgR: s.avgR, avgR2: s.avgR2, pf: s.pf, payoff: s.payoff, mddR: s.mddR, t2: s.t2, p2: s.p2, byRg: s.byRg } : { n: 0 });

const groups = {}; T.forEach(t => { const g = t.key + '|' + t.strat; (groups[g] = groups[g] || []).push(t); });
const selOf = key => (V && V.strat && V.strat[key] ? V.strat[key].sel : null);

// ---------- C · approval rules, decided on [.., dec] and scored on (dec, end] ----------
function approve(trIS, method) {
  const byA = {}; trIS.forEach(t => { (byA[t.a] = byA[t.a] || []).push(t); });
  const byS = {}; trIS.forEach(t => { (byS[sector(t.a)] = byS[sector(t.a)] || []).push(t); });
  if (method === 'all') return () => true;
  if (method === 'asset' || method === 'assetLoose') { // the per-asset gate as the engine runs it today (n ≥ 20, double-cost mean > 0, BH q=10 %), and a loose variant without BH
    const nMin = method === 'asset' ? 20 : 10, pv = {}, ok = {};
    Object.keys(byA).forEach(a => { const r2 = byA[a].map(t => t.r2); if (r2.length >= nMin && mean(r2) > 0) { ok[a] = true; pv[a] = pOne(r2); } });
    if (method === 'assetLoose') return a => !!ok[a];
    const all = {}; Object.keys(byA).forEach(a => { const r2 = byA[a].map(t => t.r2); if (r2.length >= nMin) all[a] = pOne(r2); }); const pass = bh(all, 0.10);
    return a => !!(ok[a] && pass[a]);
  }
  // sector: the whole sector's trades are tested together (n ≥ 30, double-cost mean > 0, BH q=10 % across sectors); every member, also one with no trades yet, inherits it
  const sp = {}, sok = {}; Object.keys(byS).forEach(s => { const r2 = byS[s].map(t => t.r2); if (r2.length >= 30) { sp[s] = pOne(r2); if (mean(r2) > 0) sok[s] = true; } });
  const spass = bh(sp, 0.10), secOk = s => !!(sok[s] && spass[s]);
  if (method === 'sector') return a => secOk(sector(a));
  if (method === 'sectorVeto') return a => { if (!secOk(sector(a))) return false; const tr = byA[a] || []; return tr.length < 5 || mean(tr.map(t => t.r2)) >= 0; };
  // partial pooling (empirical Bayes, normal–normal): each asset's mean is pulled toward its sector's mean in proportion to how few trades it has
  const post = {}; Object.keys(byS).forEach(s => {
    const tr = byS[s], all2 = tr.map(t => t.r2), muS = mean(all2), s2 = sdev(all2) ** 2 || 1;
    const as = {}; tr.forEach(t => { (as[t.a] = as[t.a] || []).push(t.r2); });
    const means = Object.keys(as).filter(a => as[a].length >= 3).map(a => mean(as[a])), noise = mean(Object.keys(as).filter(a => as[a].length >= 3).map(a => s2 / as[a].length));
    const tau2 = Math.max(1e-4, (means.length >= 3 ? sdev(means) ** 2 : 0) - (Number.isFinite(noise) ? noise : 0));
    post[s] = { muS, s2, tau2, as };
  });
  return a => { const P = post[sector(a)]; if (!P || !Number.isFinite(P.muS)) return false; const x = P.as[a] || [], n = x.length, prec = n / P.s2 + 1 / P.tau2;
    const m = (n ? n * mean(x) / P.s2 : 0) / prec + (P.muS / P.tau2) / prec, sd = Math.sqrt(1 / prec);
    return method === 'shrink' ? m > 0 : m - 1.2816 * sd > 0; };
}
const METHODS = ['all', 'asset', 'assetLoose', 'sector', 'sectorVeto', 'shrink', 'shrink90'];
function evalC(tr, dec, end) {
  const IS = tr.filter(t => t.d <= dec), OS = tr.filter(t => t.d > dec && (!end || t.d <= end)); if (IS.length < 100 || OS.length < 50) return null;
  const nIS = {}; IS.forEach(t => { nIS[t.a] = (nIS[t.a] || 0) + 1; });
  const out = { dec, end: end || null, nIS: IS.length, nOOS: OS.length, m: {} };
  METHODS.forEach(m => { const f = approve(IS, m), yes = OS.filter(t => f(t.a)), no = OS.filter(t => !f(t.a)), thinYes = yes.filter(t => (nIS[t.a] || 0) < 20);
    out.m[m] = { kept: slim(stats(yes)), dropped: slim(stats(no)), keptVsDropped: welch(yes.map(t => t.r2), no.map(t => t.r2)), thinKept: slim(stats(thinYes)) }; });
  return out;
}
const dates = T.map(t => t.d).sort((a, b) => a - b), split = D.split, early = dates[Math.floor(dates.length * 0.4)];
const C_ = {};
Object.keys(groups).forEach(g => { const tr = groups[g]; if (tr.length < 300) return; const [cls, h, strat] = g.split('|'), key = cls + '|' + h;
  const a = evalC(tr, split, null), b = early < split ? evalC(tr, early, split) : null; if (!a && !b) return;
  C_[g] = { sel: selOf(key) === strat, engineSplit: a, earlierSplit: b }; });

// ---------- D · horizons side by side (each class, each strategy) ----------
const D_ = {};
Object.keys(groups).forEach(g => { const tr = groups[g], [cls, h, strat] = g.split('|'); if (tr.length < 30) return;
  const all = stats(tr), oos = stats(tr.filter(t => t.d > split)), yrs = Math.max(0.25, (dates[dates.length - 1] - dates[0]) / 1e4);
  const nA = new Set(tr.map(t => t.a)).size;
  D_[g] = { cls, h, strat, sel: selOf(cls + '|' + h) === strat, all: Object.assign(slim(all), { avgR3: all.avgR3, days: all.days, rPer100d: all.rPer100d, byYear: all.byYear }), oos: slim(oos),
    tradesPerAssetYear: r4(tr.length / nA / yrs), yearsPos: Object.values(all.byYear).filter(v => v[0] >= 10 && v[1] > 0).length, yearsTested: Object.values(all.byYear).filter(v => v[0] >= 10).length };
});
// does the short horizon find new opportunities or repeat the medium one? share of short trades whose asset already had a medium trade open (calendar approximation: 1 session ≈ 1.45 days)
const toDays = d => { const y = Math.floor(d / 1e4), m = Math.floor(d / 100) % 100, dd = d % 100; return Date.UTC(y, m - 1, dd) / 864e5; };
const overlap = {};
['stock', 'fund', 'gold', 'fx', 'crypto', 'commodity'].forEach(cls => { const sS = selOf(cls + '|s'), sM = selOf(cls + '|m'); if (!sS || !sM) return;
  const S = groups[cls + '|s|' + sS] || [], M = groups[cls + '|m|' + sM] || [], open = {};
  M.forEach(t => { const a = toDays(t.d); (open[t.a] = open[t.a] || []).push([a, a + t.days * 1.45]); });
  const inM = S.filter(t => (open[t.a] || []).some(([a, b]) => { const x = toDays(t.d); return x >= a && x <= b; }));
  overlap[cls] = { short: S.length, alreadyInMedium: inM.length, share: r4(inM.length / Math.max(1, S.length)), newOnly: slim(stats(S.filter(t => !inM.includes(t)))) }; });

// ---------- B · history per asset ----------
const B_ = {};
Object.keys(groups).forEach(g => { const [cls, h, strat] = g.split('|'); if (selOf(cls + '|' + h) !== strat) return; const tr = groups[g];
  const byA = {}; tr.forEach(t => { (byA[t.a] = byA[t.a] || []).push(t); });
  const rate = Object.keys(byA).map(a => { const yrs = Math.max(0.25, histLen(+a) / 245); return byA[a].length / yrs; }).sort((x, y) => x - y), med = rate[Math.floor(rate.length / 2)];
  const bucket = L => (L < 260 ? '<260' : L < 700 ? '260-699' : L < 1250 ? '700-1249' : '1250+');
  const byLen = {}; tr.filter(t => t.d > split).forEach(t => { (byLen[bucket(histLen(t.a))] = byLen[bucket(histLen(t.a))] || []).push(t); });
  const lens = Object.keys(byA).map(a => histLen(+a)).sort((x, y) => x - y), q = p => lens[Math.floor((lens.length - 1) * p)];
  B_[g] = { assets: lens.length, histSessions: { p10: q(0.1), p25: q(0.25), med: q(0.5), p75: q(0.75), p90: q(0.9), max: q(1) },
    tradesPerAssetYear: { p25: r4(rate[Math.floor(rate.length / 4)]), med: r4(med), p75: r4(rate[Math.floor(rate.length * 3 / 4)]) },
    yearsFor20: r4(20 / med), yearsFor30: r4(30 / med), earliest: Math.min(...Object.keys(byA).map(a => firstDate(+a)).filter(Boolean)),
    oosByHistory: Object.fromEntries(Object.keys(byLen).map(k => [k, slim(stats(byLen[k]))])) };
});

// ---------- E · preview of today's gate: what a class-level rule with an asset veto would let through (nothing is changed) ----------
function posterior(tr) { // partial pooling toward the sector mean, on all trades of one class × horizon × strategy
  const byS = {}; tr.forEach(t => { (byS[sector(t.a)] = byS[sector(t.a)] || []).push(t); }); const P = {};
  Object.keys(byS).forEach(s => { const all2 = byS[s].map(t => t.r2), muS = mean(all2), s2 = sdev(all2) ** 2 || 1, as = {}; byS[s].forEach(t => { (as[t.a] = as[t.a] || []).push(t.r2); });
    const keep = Object.keys(as).filter(a => as[a].length >= 3), means = keep.map(a => mean(as[a])), noise = mean(keep.map(a => s2 / as[a].length));
    const tau2 = Math.max(1e-4, (means.length >= 3 ? sdev(means) ** 2 : 0) - (Number.isFinite(noise) ? noise : 0));
    Object.keys(as).forEach(a => { const x = as[a], n = x.length, prec = n / s2 + 1 / tau2, m = (n * mean(x) / s2 + muS / tau2) / prec, sd = Math.sqrt(1 / prec);
      P[a] = { n, own2: r4(mean(x)), sector: s, sectorN: all2.length, sector2: r4(muS), post: r4(m), lb90: r4(m - 1.2816 * sd) }; });
    P['sector:' + s] = { n: 0, sector: s, sectorN: all2.length, sector2: r4(muS), post: r4(muS), lb90: r4(muS - 1.2816 * Math.sqrt(tau2)) }; });
  return P;
}
const E_ = { rows: 0, byKey: {}, reasons: {}, candidates: [], current: [] };
if (D.G && D.G.length && D.gcols) {
  const GC = D.gcols.reduce((o, c, i) => ((o[c] = i), o), {}), ixSym = {}; SYM.forEach((s, i) => { ixSym[s] = i; });
  const postBy = {}; const postOf = (cls, h, k) => { const g = cls + '|' + h + '|' + k; if (!postBy[g]) postBy[g] = groups[g] ? posterior(groups[g]) : {}; return postBy[g]; };
  D.G.forEach(r => { if (r[0] === 'error') { E_.error = r[1]; return; } E_.rows++;
    const o = Object.fromEntries(D.gcols.map(c => [c, r[GC[c]]])), key = o.cls + '|' + o.h, f = o.failed ? o.failed.split(',') : [];
    const b = (E_.byKey[key] = E_.byKey[key] || { n: 0, up: 0, ok: 0, onlyAsset: 0, onlyAssetVetoPass: 0, assetAndMore: 0, noAssetFail: 0 }); b.n++;
    const rs = o.view !== 'up' ? 'view:' + (o.view || 'none') : f.length ? f.join('+') : 'ok'; E_.reasons[key] = E_.reasons[key] || {}; E_.reasons[key][rs] = (E_.reasons[key][rs] || 0) + 1;
    if (o.view !== 'up') return; b.up++;
    if (o.code === 'ok') { b.ok++; E_.current.push(o); return; }
    if (f.length === 1 && f[0] === 'asset') { b.onlyAsset++; const P = o.strat ? postOf(o.cls, o.h, o.strat) : {}, a = ixSym[o.sym], pa = a != null && P[a] ? P[a] : null;
      const vr = V && V.strat && V.strat[key] && V.strat[key].rows ? V.strat[key].rows[o.strat] : null;
      const c = Object.assign({}, o, { asset: pa, classOOS: vr && vr.oos ? { n: vr.oos.n, avgR: vr.oos.avgR, hit: vr.oos.hit, pf: vr.oos.pf } : null, classC2: vr ? vr.c2 : null, veto: !pa ? 'no own trades: sector/class only' : pa.lb90 > 0 ? 'pass' : pa.post > 0 ? 'weak' : 'fail' });
      if (c.veto === 'pass') b.onlyAssetVetoPass++; E_.candidates.push(c); }
    else if (f.indexOf('asset') >= 0) b.assetAndMore++; else b.noAssetFail++; });
  E_.candidates.sort((x, y) => ((y.asset ? y.asset.post : -9) - (x.asset ? x.asset.post : -9)) || ((y.rrNow || 0) - (x.rrNow || 0)));
}

const out = { at: new Date().toISOString(), note: 'research only; no engine setting changed', split, earlierSplit: early, trades: T.length, assets: SYM.length,
  rules: { asset: 'asset trades on or before the decision date: n>=20, double-cost mean>0, BH q=10% (today\'s gate)', assetLoose: 'asset n>=10, double-cost mean>0, no multiple-testing control',
    sector: 'sector trades n>=30, double-cost mean>0, BH q=10% across sectors; every member inherits', sectorVeto: 'sector approved and the asset itself not negative (when it has 5+ trades)',
    shrink: 'partial pooling toward the sector mean; posterior mean>0', shrink90: 'partial pooling; 90% one-sided lower bound>0', all: 'no asset filter: the class strategy on every asset' },
  C: C_, D: D_, overlap, B: B_, E: E_ };
fs.writeFileSync(OUT, JSON.stringify(out));
console.log('research report', Object.keys(C_).length, 'C groups,', Object.keys(D_).length, 'D groups,', Object.keys(B_).length, 'B groups,', E_.rows, 'gate rows,', E_.candidates.length, 'asset-only candidates');
