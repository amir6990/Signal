/* Area 3 — historical data integrity: published history (stocks base + tail shards, gold, FX, global, Iran-economy series)
 * and the history guard (hub/js/core/histmerge.js) that merges every update into stored history.
 * Run: node tests/acceptance/a03_history.js   (loads ≈ 170 MB of JSON; ~30 s) */
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./lib');
const R = L.recorder('a03', 'Historical data integrity');

const unpackRows = o => (o && o.__p === 1) ? o.r.map(a => { const r = {}; o.k.forEach((k, i) => { if (a[i] !== null) r[k] = a[i]; }); return r; }) : o;
const dk = r => Array.isArray(r) ? r[0] : r.date;
const ck = r => Array.isArray(r) ? r[4] : r.close;

function seriesStats(rows) {
  let dup = 0, unord = 0, gap10 = 0, maxGap = 0, nonpos = 0;
  for (let i = 0; i < rows.length; i++) { const c = ck(rows[i]); if (!(c > 0)) nonpos++;
    if (i) { const a = dk(rows[i - 1]), b = dk(rows[i]); if (a === b) dup++; else if (b < a) unord++; else { const g = L.tradingDaysBetween(a, b); if (g > 20) gap10++; if (g > maxGap) maxGap = g; } } }
  return { n: rows.length, from: rows.length ? dk(rows[0]) : null, to: rows.length ? dk(rows[rows.length - 1]) : null, dup, unord, gap10, maxGap, nonpos };
}

(async () => {
  const HM = L.sandbox(['js/core/histmerge.js']).Hub.histMerge;

  /* ---------- 1. history guard: unit behaviour ---------- */
  const mk = (from, n, px, step) => { const out = []; let t = L.ymdToMs(from); while (out.length < n) { const wd = new Date(t).getUTCDay(); if (wd !== 4 && wd !== 5) { const d = new Date(t); out.push({ date: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), close: px + out.length * (step || 1) }); } t += 864e5; } return out; };
  await R.check('A03.1', 'history guard: an update never shortens a stored series (fresh tail of 40 rows into 1,000 stored)', () => {
    const old = mk(20200101, 1000, 100), fresh = old.slice(-40).map(r => ({ ...r })).concat(mk(20240101, 0, 0));
    const tail = mk(old[old.length - 1].date, 41, old[old.length - 1].close).slice(1); const m = HM.mergeSeries(old, old.slice(-10).concat(tail), []);
    return { status: m.length === 1040 && dk(m[0]) === dk(old[0]) ? 'PASS' : 'FAIL', metric: m.length, evidence: `stored 1000 + 40 new sessions → ${m.length} rows, first date kept: ${dk(m[0]) === dk(old[0])}` };
  });
  await R.check('A03.2', 'history guard: a fresh series in another unit (×10, rial vs toman) is not mixed into the stored one and is reported', () => {
    const old = mk(20200101, 500, 100), fresh = old.slice(-100).map(r => ({ date: r.date, close: r.close * 10 })), rep = [];
    const m = HM.mergeSeries(old, fresh, rep, 'x');
    const mixed = m.some(r => r.close > 5000) && m.some(r => r.close < 1000);
    return { status: !mixed && rep.some(x => x.kind === 'unit') ? 'PASS' : 'FAIL', evidence: `result ${m.length} rows, mixed units: ${mixed}, report: ${JSON.stringify(rep)}` };
  });
  await R.check('A03.3', 'history guard: stored official rows after the fresh range are kept; a provisional (live) row is replaced', () => {
    const old = mk(20230101, 300, 100); old[old.length - 1].live = true; const fresh = old.slice(-60, -20).map(r => ({ date: r.date, close: r.close }));
    const m = HM.mergeSeries(old, fresh, []);
    return { status: m.length === 299 && !m.some(r => r.live) ? 'PASS' : 'PARTIAL', metric: m.length, evidence: `300 stored (last provisional), fresh covers the middle → ${m.length} rows, provisional kept: ${m.some(r => r.live)}` };
  });
  await R.check('A03.4', 'history guard: rows arriving out of order or duplicated are normalised (sorted, one row per date)', () => {
    const old = mk(20230101, 200, 100), fresh = old.slice(-5).reverse().concat(old.slice(-2)).map(r => ({ ...r }));
    const m = HM.mergeSeries(old, fresh, []); const s = seriesStats(m);
    return { status: s.dup === 0 && s.unord === 0 ? 'PASS' : 'FAIL', metric: s, evidence: `fresh rows reversed + 2 duplicates → duplicates ${s.dup}, out-of-order ${s.unord}` };
  });
  await R.check('A03.5', `history guard: at the row cap (${HM.CAP}) the oldest rows are dropped only with a report`, () => {
    const old = mk(2000_01_01, HM.CAP, 100), tail = mk(dk(old[HM.CAP - 1]), 11, 4000).slice(1), rep = [];
    const m = HM.mergeSeries(old, tail, rep, 's');
    const dropped = dk(m[0]) !== dk(old[0]), reported = rep.some(x => /cap|drop|trim/.test(JSON.stringify(x)));
    return { status: !dropped || reported ? 'PASS' : 'PARTIAL', metric: { cap: HM.CAP, after: m.length }, evidence: `${HM.CAP} stored + 10 new → ${m.length} rows; oldest date ${dk(old[0])} → ${dk(m[0])}; dropped rows reported: ${reported}` };
  });

  /* ---------- 2. published history ---------- */
  const st = L.readJSON('stocks.json'), nb = (st.base && st.base.shards) || 0, nt = st.shards || 1;
  const loadSet = (pre, n) => { const D = {}; const meta = []; for (let i = 0; i < n; i++) { const f = i ? `${pre}-${i}.json` : `${pre}.json`; const p = path.join(L.DATA, f); if (!fs.existsSync(p)) { meta.push({ f, missing: true }); continue; } const j = JSON.parse(fs.readFileSync(p, 'utf8')); meta.push({ f, publishedAt: j.publishedAt, by: j.by, shards: j.shards });
    const s = j.stores['hub.sigstocks.v1']; Object.entries(s.data || {}).forEach(([k, v]) => { if (k[0] === '_' || !v || !v.px) return; D[k] = unpackRows(v.px); }); } return { D, meta }; };
  const base = loadSet('stocks-base', nb), tail = loadSet('stocks', nt);
  await R.check('A03.6', 'stock history base set is complete and is the one stocks.json names (same publish time, same shard count)', () => {
    const missing = base.meta.filter(m => m.missing).map(m => m.f), b0 = base.meta[0] || {};
    // PR #8: stocks.json names the base's last session (base.last); the tail must reach back to it, so no session falls between them
    const t0 = Math.max(...Object.values(tail.D).filter(r => r && r.length).map(r => r[0].date)), lastOK = st.base && st.base.last ? t0 <= st.base.last : null;
    const same = (b0.publishedAt === (st.base && st.base.publishedAt) || lastOK === true) && b0.shards === nb;
    const age = (L.NOW - Date.parse(b0.publishedAt)) / 864e5;
    return { status: missing.length || b0.shards !== nb ? 'FAIL' : same && age <= 8 ? 'PASS' : 'PARTIAL', metric: { named: st.base, found: { publishedAt: b0.publishedAt, shards: b0.shards, by: b0.by } },
      evidence: `stocks.json names base ${JSON.stringify(st.base)}; stocks-base.json says publishedAt ${b0.publishedAt}, shards ${b0.shards}, by ${b0.by}; base.last ${st.base && st.base.last}, latest tail start ${t0} (every symbol covers the join: ${lastOK}); missing files: ${missing.join(', ') || 'none'}; base age ${age.toFixed(1)} d (design: weekly)` };
  });
  const merged = {}; const keys = new Set([...Object.keys(base.D), ...Object.keys(tail.D)]); let disagree = 0, overlap = 0; const disEx = [];
  keys.forEach(k => { const b = base.D[k] || [], t = tail.D[k] || []; const bm = {}; b.forEach(r => { bm[r.date] = r.close; });
    t.forEach(r => { if (bm[r.date] > 0 && r.close > 0) { overlap++; if (Math.abs(r.close / bm[r.date] - 1) > 0.001) { disagree++; if (disEx.length < 5) disEx.push(`${k}@${r.date}: base ${bm[r.date]} tail ${r.close}`); } } });
    merged[k] = HM.mergeSeries(b, t, []); });
  await R.check('A03.7', 'stock tail and base agree on the overlapping sessions (close within 0.1 %; revisions after capital increases excepted)', () => ({
    status: disagree === 0 ? 'PASS' : disagree / overlap < 0.005 ? 'PARTIAL' : 'FAIL', metric: `${disagree}/${overlap}`, evidence: `${disagree} of ${overlap} overlapping rows differ${disEx.length ? ': ' + disEx.join('; ') : ''}` }));
  const stats = Object.entries(merged).map(([k, rows]) => ({ k, ...seriesStats(rows) }));
  const sum = f => stats.reduce((s, x) => s + x[f], 0), ns = stats.map(s => s.n);
  await R.check('A03.8', 'stock history after base + tail merge: no duplicate dates, no out-of-order rows, no non-positive closes', () => ({
    status: sum('dup') + sum('unord') + sum('nonpos') === 0 ? 'PASS' : 'FAIL', metric: { dup: sum('dup'), unord: sum('unord'), nonpos: sum('nonpos') },
    evidence: `${stats.length} symbols; duplicates ${sum('dup')}, out-of-order ${sum('unord')}, non-positive ${sum('nonpos')}` }));
  await R.check('A03.9', 'stock history depth: median ≥ 1,250 sessions (engine validation need); share below 260 (short/medium need) reported', () => {
    const lt260 = ns.filter(n => n < 260).length, ge1250 = ns.filter(n => n >= 1250).length, cap = ns.filter(n => n >= HM.CAP).length;
    return { status: L.q(ns, 0.5) >= 1250 ? 'PASS' : 'PARTIAL', metric: { min: L.q(ns, 0), p10: L.q(ns, 0.1), med: L.q(ns, 0.5), max: L.q(ns, 1) },
      evidence: `rows per symbol min ${L.q(ns, 0)} / p10 ${L.q(ns, 0.1)} / median ${L.q(ns, 0.5)} / max ${L.q(ns, 1)}; ≥1250: ${ge1250}; <260: ${lt260}; at the 3,000 cap: ${cap}` };
  });
  await R.check('A03.10', 'stock history gaps: gaps longer than 20 sessions (beyond Nowruz closures, which the Sat–Wed calendar here does not model) are rare (< 5 % of symbols)', () => {
    const g = stats.filter(s => s.gap10 > 0); return { status: g.length / stats.length < 0.05 ? 'PASS' : 'PARTIAL', metric: g.length,
      evidence: `${g.length} of ${stats.length} symbols have at least one gap > 20 sessions; largest: ${stats.sort((a, b) => b.maxGap - a.maxGap).slice(0, 5).map(s => `${s.k} ${s.maxGap}`).join(', ')}` };
  });

  // gold, FX, global, Iran-economy
  const tg = L.readJSON('tgju.json').stores, ts = L.readJSON('tse.json').stores, other = [];
  ['hub.sig-gold.v1', 'hub.sig-fx.v1', 'hub.sigglobal.v1'].forEach(k => Object.entries(tg[k].data || {}).forEach(([s, v]) => { if (Array.isArray(v)) other.push({ k: k.replace('hub.', '').replace('.v1', '') + ':' + s, ...seriesStats(v) }); }));
  Object.entries(ts['hub.longview.v1'].data).forEach(([s, v]) => other.push({ k: 'longview:' + s, ...seriesStats(v.d || []) }));
  await R.check('A03.11', 'gold / FX / global / Iran-economy series: no duplicates, no out-of-order rows, no non-positive closes', () => {
    const bad = other.filter(s => s.dup || s.unord || s.nonpos); return { status: bad.length ? 'FAIL' : 'PASS', metric: bad.length,
      evidence: bad.length ? bad.map(s => `${s.k} dup ${s.dup} unord ${s.unord} nonpos ${s.nonpos}`).join('; ') : `${other.length} series clean` };
  });
  await R.check('A03.12', 'no series sits at the row cap (its oldest history may already be lost)', () => {
    // a series that was backfilled (PR #8: meta.backfill / meta.deep[key].total) counts as complete at ≥ 98 % of the source depth
    const metaOf = k => { const [st, s] = k.split(':'); const S = (tg['hub.' + st + '.v1'] || {}).meta || {}; return { deep: ((S.deep || {})[s] || {}).total, bf: (S.backfill || {})[s] }; };
    const complete = s => { const m = metaOf(s.k); return m.deep > 0 && s.n >= 0.98 * Math.min(m.deep, HM.CAP); };
    const cap = other.filter(s => s.n >= HM.CAP && !complete(s)), legacy = other.filter(s => s.n === 3000 && HM.CAP > 3000 && !complete(s));
    return { status: cap.length ? 'FAIL' : legacy.length ? 'PARTIAL' : 'PASS', metric: { atCap: cap.length, legacy3000: legacy.length },
      evidence: cap.length ? 'at cap: ' + cap.map(s => `${s.k} (${s.n} rows from ${s.from})`).join(', ') : legacy.length ? `none at the current cap (${HM.CAP}), but ${legacy.length} series still hold exactly 3,000 rows from the old cap — their earlier history must be re-fetched: ` + legacy.map(s => `${s.k} from ${s.from}`).join(', ') : 'none at cap' };
  });
  await R.check('A03.13', 'gold / FX / global series depth (rows, first date) — reported for the data-source section', () => ({
    status: 'PASS', metric: other.map(s => [s.k, s.n, s.from, s.to, s.maxGap]), evidence: other.map(s => `${s.k} ${s.n} (${s.from}→${s.to}, max gap ${s.maxGap})`).join('; ') }));

  R.save();
})();
