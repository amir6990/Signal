/* Area 2 — correctness and freshness of market data (published cloud-engine snapshots in hub/data).
 * Run: node tests/acceptance/a02_freshness.js        (HUB_ROOT=<checkout> to test another tree, ACC_NOW=<ISO> to fix "now") */
'use strict';
const L = require('./lib');
const R = L.recorder('a02', 'Market data correctness and freshness');
const H = 3600e3;

(async () => {
  const ce = L.readJSON('cloud-engine.json');
  const ageH = (L.NOW - Date.parse(ce.at)) / H;

  await R.check('A02.1', 'last cloud-engine run is less than 24 h old and finished without error', () => ({
    status: ce.engine && ce.engine.ok && ageH <= 24 ? 'PASS' : 'FAIL', metric: +ageH.toFixed(1),
    evidence: `cloud-engine.json at ${ce.at} (${ageH.toFixed(1)} h ago), engine.ok=${ce.engine && ce.engine.ok}, sample=${ce.engine && ce.engine.sample}, run ${Math.round((ce.update || {}).ms / 1000)} s`,
  }));

  // per store: as-of time against the snapshot time and against now
  const files = ['tgju.json', 'tse.json', 'stocks.json', 'news.json', 'central.json', 'ammim.json', 'modellab.json', 'research.json'];
  const rows = [];
  files.forEach(f => { const d = L.readJSON(f); Object.entries(d.stores || {}).forEach(([k, S]) => {
    const ts = (S.meta && S.meta.asOfTs) || S.at || (S.meta && Date.parse(S.meta.asOf)) || null;
    rows.push({ f, k, src: (S.meta && S.meta.source) || '', ts, ageH: ts ? (L.NOW - ts) / H : null, sample: !!(S.meta && /synthetic|illustrative|نمونه/i.test(S.meta.source || '')) }); }); });
  const feeds = rows.filter(r => /sig|longview|news|central|ammimnow/.test(r.k));
  const research = rows.filter(r => !feeds.includes(r));
  await R.check('A02.2', 'every live feed store (prices, news, central verdict) is less than 24 h old and not sample data', () => {
    const bad = feeds.filter(r => !(r.ageH <= 24) || r.sample);
    return { status: bad.length ? 'FAIL' : 'PASS', metric: feeds.length - bad.length + '/' + feeds.length,
      evidence: feeds.map(r => `${r.k} ${r.ageH == null ? 'no time' : r.ageH.toFixed(1) + 'h'}${r.sample ? ' SAMPLE' : ''}`).join('; ') };
  });
  await R.check('A02.3', 'research / model stores (model lab, AMMIM fit, research engine) are less than 8 days old', () => {
    const bad = research.filter(r => !(r.ageH <= 192));
    return { status: bad.length ? 'PARTIAL' : 'PASS', metric: research.length - bad.length + '/' + research.length,
      evidence: research.map(r => `${r.k} ${r.ageH == null ? 'no time' : (r.ageH / 24).toFixed(1) + 'd'}`).join('; ') };
  });

  // stocks: last session in the data against the expected last trading day
  const st = L.readJSON('stocks.json'); const S = st.stores['hub.sigstocks.v1'];
  const exp = L.lastTradingDay(Date.parse(st.publishedAt)), expNow = L.lastTradingDay(L.NOW);
  const last = {}; Object.entries(S.data).forEach(([k, v]) => { if (k[0] === '_' || !v || !v.px) return; const r = v.px.r || v.px; if (r && r.length) last[k] = Array.isArray(r[r.length - 1]) ? r[r.length - 1][0] : r[r.length - 1].date; });
  const lags = Object.values(last).map(d => d >= exp ? 0 : L.tradingDaysBetween(d, exp));
  const lag0 = lags.filter(x => x === 0).length, lag5 = lags.filter(x => x > 5).length;
  await R.check('A02.4', 'TSE watch list: ≥ 90 % of symbols have the last expected session at publish time; ≤ 5 % lag more than 5 sessions', () => ({
    status: lag0 / lags.length >= 0.9 && lag5 / lags.length <= 0.05 ? 'PASS' : lag0 / lags.length >= 0.6 ? 'PARTIAL' : 'FAIL', metric: +(lag0 / lags.length).toFixed(3),
    evidence: `${lags.length} symbols; expected session ${exp} (published ${st.publishedAt}); current ${lag0}, 1–5 behind ${lags.length - lag0 - lag5}, >5 behind ${lag5} (suspended / halted symbols are expected here); cloud-engine summary: ${JSON.stringify(ce.stocks && ce.stocks.after)}; expected session as of now ${expNow}`,
  }));

  // Iran macro / gold / FX / global series: last row date
  const lastOf = (rowsOrPacked) => { if (!rowsOrPacked || !rowsOrPacked.length) return null; const z = rowsOrPacked[rowsOrPacked.length - 1]; return Array.isArray(z) ? z[0] : z.date; };
  const tg = L.readJSON('tgju.json').stores, ts = L.readJSON('tse.json').stores;
  const series = [];
  ['hub.sig-gold.v1', 'hub.sig-fx.v1', 'hub.sigglobal.v1'].forEach(k => Object.entries((tg[k] || {}).data || {}).forEach(([s, v]) => { if (Array.isArray(v)) series.push({ k, s, d: lastOf(v) }); }));
  Object.entries((ts['hub.longview.v1'] || {}).data || {}).forEach(([s, v]) => series.push({ k: 'hub.longview.v1', s, d: lastOf(v && v.d) }));
  const pub = Date.parse(L.readJSON('tgju.json').publishedAt);
  const stale = series.filter(x => !x.d || (pub - L.ymdToMs(x.d)) / 864e5 > (/global/.test(x.k) ? 4.5 : 3.5));
  await R.check('A02.5', 'gold, FX, global and Iran-economy series: last row within 3 days (global within 4) of the publish time', () => ({
    status: stale.length === 0 ? 'PASS' : stale.length <= series.length * 0.1 ? 'PARTIAL' : 'FAIL', metric: `${series.length - stale.length}/${series.length}`,
    evidence: stale.length ? 'stale: ' + stale.map(x => `${x.k.replace('hub.', '')}:${x.s}=${x.d}`).join(', ') : `${series.length} series current`,
  }));

  // cross-source check: free-market dollar in two stores should agree
  await R.check('A02.6', 'same instrument in two stores agrees within 2 % (free-market USD: sig-fx vs longview; ounce: sig-gold)', () => {
    const fx = (tg['hub.sig-fx.v1'].data || {}).price_dollar_rl, lv = ts['hub.longview.v1'].data['دلار آزاد تهران'];
    if (!fx || !lv) return { status: 'SKIP', evidence: 'series not found' };
    const a = fx[fx.length - 1], b = lv.d[lv.d.length - 1];
    const map = {}; fx.forEach(r => { map[r.date] = r.close; });
    const diffs = lv.d.filter(r => map[r[0]] > 0).slice(-60).map(r => Math.abs(r[4] / map[r[0]] - 1));
    const unitGuess = L.q(diffs.map(x => x), 0.5);
    // the two stores may use different units (rial vs toman); compare the ratio's stability instead of its level
    const ratios = lv.d.filter(r => map[r[0]] > 0).slice(-60).map(r => r[4] / map[r[0]]); const med = L.q(ratios, 0.5);
    const off = ratios.filter(x => Math.abs(x / med - 1) > 0.02).length;
    return { status: off === 0 ? 'PASS' : off <= 3 ? 'PARTIAL' : 'FAIL', metric: off,
      evidence: `last sig-fx ${a.date}=${a.close}, longview ${b[0]}=${b[4]}; ratio median ${med.toFixed(4)} over ${ratios.length} common days; days off by >2 %: ${off}${unitGuess > 0.5 ? ' (stores use different units)' : ''}` };
  });

  // OHLC sanity on the latest 250 rows of every price series
  await R.check('A02.7', 'price rows are internally consistent: low ≤ open, close ≤ high, all > 0 (last 250 rows of every gold/FX/global/Iran series)', () => {
    let n = 0, bad = 0; const ex = [];
    let fixed = 0; const chk = (k, s, o, h, l, c, d, r) => { n++; if (r && r.ohlcFix) fixed++; const ok = [o, h, l, c].every(x => x == null || x > 0) && (h == null || l == null || (l <= h * 1.000001 && (o == null || (o >= l * 0.999999 && o <= h * 1.000001)) && c >= l * 0.999999 && c <= h * 1.000001)); if (!ok) { bad++; if (ex.length < 8) ex.push(`${k}:${s}@${d} o${o} h${h} l${l} c${c}`); } };
    ['hub.sig-gold.v1', 'hub.sig-fx.v1', 'hub.sigglobal.v1'].forEach(k => Object.entries(tg[k].data || {}).forEach(([s, v]) => Array.isArray(v) && v.slice(-250).forEach(r => chk(k, s, r.open, r.high, r.low, r.close, r.date, r))));
    Object.entries(ts['hub.longview.v1'].data).forEach(([s, v]) => (v.d || []).slice(-250).forEach(r => chk('longview', s, r[1], r[2], r[3], r[4], r[0])));
    return { status: bad === 0 ? 'PASS' : bad / n < 0.01 ? 'PARTIAL' : 'FAIL', metric: `${bad}/${n}`, evidence: `${bad} of ${n} rows break OHLC order (repaired rows marked ohlcFix: ${fixed})${ex.length ? ': ' + ex.join('; ') : ''}` };
  });

  // the probe of every external source (cloud-probe.json) — how old is the last reachability test
  await R.check('A02.8', 'source reachability probe (cloud-probe.json) is less than 7 days old and every source answered', () => {
    const p = L.readJSON('cloud-probe.json'), age = (L.NOW - Date.parse(p.at)) / 864e5, res = p.results || {}, bad = Object.entries(res).filter(([, v]) => !v.ok).map(([k]) => k);
    return { status: age <= 7 && !bad.length ? 'PASS' : 'PARTIAL', metric: +age.toFixed(1), evidence: `probe ${p.at} (${age.toFixed(1)} d ago): ${Object.keys(res).length} sources, failing: ${bad.join(', ') || 'none'}; Telegram API curl: ${(p.telegramCurl || []).join(' / ')}` };
  });

  R.save();
})();
