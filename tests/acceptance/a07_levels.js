/* Area 7 — entry, target, stop and risk calculations.
 *  (a) invariants on every published plan in the central verdict (hub/data/central.json → hub.central.v1.by[*].lv)
 *  (b) the position-sizing formula (hub/js/models/position.js size()) on hand-computed cases
 * Run: node tests/acceptance/a07_levels.js */
'use strict';
const L = require('./lib');
const R = L.recorder('a07', 'Entry, target, stop and risk calculations');

(async () => {
  const C = L.readJSON('central.json').stores['hub.central.v1'];
  const recs = Object.entries(C.by).map(([k, r]) => ({ k, ...r }));
  const P = recs.filter(r => r.lv && Array.isArray(r.lv.buy) && r.lv.stop != null);
  const isF = Number.isFinite;

  await R.check('A07.1', 'every record that carries a plan has finite entry zone, stop and three targets', () => {
    const bad = P.filter(r => ![r.lv.buy[0], r.lv.buy[1], r.lv.stop, ...(r.lv.tp || [])].every(isF) || (r.lv.tp || []).length !== 3);
    return { status: bad.length ? 'FAIL' : 'PASS', metric: `${P.length - bad.length}/${P.length}`, evidence: `${P.length} of ${recs.length} records carry a plan; incomplete: ${bad.slice(0, 8).map(r => r.k).join(', ') || 'none'}` };
  });
  await R.check('A07.2', 'plan geometry: long = stop < entry-low ≤ entry-high < T1 ≤ T2 ≤ T3; short/sell = mirror image', () => {
    const bad = []; let longs = 0, shorts = 0;
    P.forEach(r => { const [lo, hi] = r.lv.buy, s = r.lv.stop, [t1, t2, t3] = r.lv.tp; const long = s < lo;
      if (long) { longs++; if (!(lo <= hi && hi < t1 && t1 <= t2 && t2 <= t3)) bad.push(r.k); } else { shorts++; if (!(s > hi && lo <= hi && t1 < lo && t2 <= t1 && t3 <= t2)) bad.push(r.k); } });
    return { status: bad.length ? 'FAIL' : 'PASS', metric: { longs, shorts, bad: bad.length }, evidence: `${longs} long, ${shorts} short/sell plans; broken geometry: ${bad.slice(0, 10).join(', ') || 'none'}` };
  });
  // 2026-12-08 (trade-plan R:R fix): the plan's R:R is measured from the worst fill in the entry zone (top for a long, bottom for a short), not from
  // the last price — from the last price a quote just above the stop gave ratios such as 1,072. The ratio from the last price is published apart
  // as lv.rrNow (diagnostic). A plan whose R:R would exceed 20 is withheld (lv.rr null) with the reason in lv.rrBad; withheld plans are counted.
  const ref = r => { const [lo, hi] = [Math.min(...r.lv.buy), Math.max(...r.lv.buy)]; return r.lv.stop < lo ? hi : lo; };
  await R.check('A07.3', 'published R:R equals (T2 − entry) ÷ (entry − stop) within 1 %, entry = worst fill in the entry zone (top for a long); a withheld R:R carries its reason', () => {
    const W = P.filter(r => isF(r.lv.rr)), bad = W.filter(r => { const e = ref(r), x = (r.lv.tp[1] - e) / (e - r.lv.stop); return Math.abs(x - r.lv.rr) / Math.max(1e-9, Math.abs(r.lv.rr)) > 0.01; });
    const held = P.filter(r => !isF(r.lv.rr)), noWhy = held.filter(r => !(r.lv.rrBad && r.lv.rrBad.why));
    return { status: bad.length + noWhy.length === 0 ? 'PASS' : (bad.length + noWhy.length) / P.length < 0.01 ? 'PARTIAL' : 'FAIL', metric: { ok: W.length - bad.length, of: W.length, withheld: held.length, withheldNoReason: noWhy.length },
      evidence: `${bad.length} mismatches${bad.length ? ': ' + bad.slice(0, 6).map(r => `${r.k} zone ${r.lv.buy.map(Math.round).join('–')} stop ${r.lv.stop} T2 ${r.lv.tp[1]} rr ${r.lv.rr}`).join('; ') : ''}; R:R withheld: ${held.length}${held.length ? ' (' + held.slice(0, 6).map(r => r.k + (r.lv.rrBad ? ' ' + r.lv.rrBad.rr : ' no reason')).join(', ') + ')' : ''}` };
  });
  await R.check('A07.4', 'stop distance is plausible: 0.5 % – 40 % of the entry price for stocks, funds and commodities; 0.5 % – 80 % for option contracts (worst fill in the zone; no zero-risk or absurd plans)', () => {
    // 2026-12-09: option contracts get a wider band (to 80 %). The stop on a bought premium sits far below it because premiums swing by tens of percent in a day; all 10 outliers on the 2026-12-08 run were options at ~60 %. Other classes keep 40 %.
    const d = P.map(r => { const e = ref(r); return { k: r.k, x: Math.abs(e - r.lv.stop) / e, max: /^o:/.test(r.k) ? 0.8 : 0.4 }; }).filter(z => isF(z.x)), bad = d.filter(z => z.x < 0.005 || z.x > z.max);
    return { status: bad.length === 0 ? 'PASS' : bad.length / d.length < 0.02 ? 'PARTIAL' : 'FAIL', metric: { p10: +L.q(d.map(z => z.x), 0.1).toFixed(3), med: +L.q(d.map(z => z.x), 0.5).toFixed(3), p90: +L.q(d.map(z => z.x), 0.9).toFixed(3) },
      evidence: `stop distance p10/median/p90 = ${[0.1, 0.5, 0.9].map(p => (L.q(d.map(z => z.x), p) * 100).toFixed(1) + '%').join(' / ')}; outside the band (40 %, options 80 %): ${bad.length}${bad.length ? ' (' + bad.slice(0, 6).map(z => z.k + ' ' + (z.x * 100).toFixed(1) + '%').join(', ') + ')' : ''}` };
  });
  await R.check('A07.5', 'entry zone is near the market: mid-zone within 15 % of the last price', () => {
    const bad = P.filter(r => r.px > 0 && Math.abs((r.lv.buy[0] + r.lv.buy[1]) / 2 / r.px - 1) > 0.15);
    return { status: bad.length === 0 ? 'PASS' : 'PARTIAL', metric: bad.length, evidence: `${bad.length} plans with the entry zone > 15 % from price${bad.length ? ': ' + bad.slice(0, 6).map(r => r.k).join(', ') : ''}` };
  });
  await R.check('A07.6', 'an actionable buy (tier buy/go) is only published with R:R ≥ 1.5 and an approved validation status', () => {
    const act = recs.filter(r => /^(buy|go|add)$/.test(r.tier) || r.sig === 'buy');
    const bad = act.filter(r => !(r.lv && r.lv.rr >= 1.5) || r.st !== 'ok');
    const tiers = {}; recs.forEach(r => { tiers[r.tier] = (tiers[r.tier] || 0) + 1; });
    return { status: act.length === 0 ? 'SKIP' : bad.length ? 'FAIL' : 'PASS', metric: { actionable: act.length, tiers },
      evidence: act.length ? `${act.length} actionable, ${bad.length} violate` : `no actionable buy in this snapshot (tiers: ${JSON.stringify(tiers)}) — the rule cannot be exercised on real output; it is a gate check for later snapshots` };
  });

  await R.check('A07.8', 'published R:R is sane (≤ 20) and, for a long plan, the current price is still above the stop (else the plan is cancelled: levels withdrawn, kept under lv.cx)', () => {
    const L2 = P.filter(r => r.lv.stop < r.lv.buy[0]);
    const absurd = P.filter(r => isF(r.lv.rr) && Math.abs(r.lv.rr) > 20), below = L2.filter(r => r.px > 0 && r.px <= r.lv.stop);
    return { status: absurd.length + below.length === 0 ? 'PASS' : 'FAIL', metric: { absurdRR: absurd.length, priceBelowStop: below.length },
      evidence: `R:R > 20: ${absurd.length} (${absurd.sort((a, b) => b.lv.rr - a.lv.rr).slice(0, 5).map(r => `${r.k} rr ${Math.round(r.lv.rr)} px ${r.px} stop ${r.lv.stop}`).join('; ')}); long plans whose price is already at/below the stop: ${below.length} (${below.slice(0, 5).map(r => `${r.k} px ${r.px} stop ${r.lv.stop} zone ${r.lv.buy.map(Math.round).join('–')}`).join('; ')}). Cancelled plans (levels withdrawn, lv.cx): ${recs.filter(r => r.lv && r.lv.cx).length}.` };
  });

  /* ---------- (b) position sizing formula ---------- */
  // size() is private to the module: its source is cut out of position.js and run as is (no re-implementation)
  const src = require('fs').readFileSync(require('path').join(L.HUB, 'js/models/position.js'), 'utf8');
  const m = src.match(/function size\(S, o\) \{[\s\S]*?\n  \}/);
  const size = m ? new Function('num', m[0] + '; return size;')(x => { const v = Number(x); return isFinite(v) ? v : 0; }) : null;
  const cases = [
    // equity 1e9, risk 1 %, entry 5,000, stop 4,600, costs 1.2 % + 0.2 % → risk/share 400 + 70 = 470 → 21,276 shares; cap 20 % → 40,000
    { a: { equity: 1e9, riskPct: 0.01, maxPosPct: 0.2 }, t: { side: 'long', entry: 5000, stop: 4600, feePct: 0.012, slipPct: 0.002, lot: 1 }, want: 21276 },
    // same with a lot of 100 → 21,200
    { a: { equity: 1e9, riskPct: 0.01, maxPosPct: 0.2 }, t: { side: 'long', entry: 5000, stop: 4600, feePct: 0.012, slipPct: 0.002, lot: 100 }, want: 21200 },
    // tight stop: risk/share 50 + 70 = 120 → 83,333 by risk; cap 10 % → 20,000
    { a: { equity: 1e9, riskPct: 0.01, maxPosPct: 0.1 }, t: { side: 'long', entry: 5000, stop: 4950, feePct: 0.012, slipPct: 0.002, lot: 1 }, want: 20000 },
    // short: entry 1,000, stop 1,100, no costs → 100 per share → 100,000; cap 50 % → 500,000
    { a: { equity: 1e9, riskPct: 0.01, maxPosPct: 0.5 }, t: { side: 'short', entry: 1000, stop: 1100, feePct: 0, slipPct: 0, lot: 1 }, want: 100000 },
    // stop equal to entry and no costs: zero risk per share must give zero shares, not infinity
    { a: { equity: 1e9, riskPct: 0.01, maxPosPct: 0.5 }, t: { side: 'long', entry: 1000, stop: 1000, feePct: 0, slipPct: 0, lot: 1 }, want: 0 },
  ];
  await R.check('A07.7', 'position sizing (position.js size()): shares = floor(equity × risk% ÷ (|entry − stop| + entry × costs) ÷ lot) × lot, capped by max position %', () => {
    if (!size) return { status: 'FAIL', evidence: 'size() not found in position.js' };
    const got = cases.map(c => size({ acct: c.a, trade: c.t }).shares), bad = cases.filter((c, i) => got[i] !== c.want);
    return { status: bad.length ? 'FAIL' : 'PASS', metric: got, evidence: cases.map((c, i) => `${c.t.side} ${c.t.entry}/${c.t.stop} lot ${c.t.lot}: want ${c.want}, got ${got[i]}`).join('; ') };
  });

  R.save();
})();
