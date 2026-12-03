'use strict';
/* History is fetched ONCE per asset, then only gaps. Budgeted per run so it never starves the live loop or the UI. */
const { num } = require('./sources');
const TSE = 'https://cdn.tsetmc.com/api/';
async function tsetmcDaily(fetchJson, insCode, n) {
  const j = await fetchJson(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + insCode + '/' + n, 40000);
  return ((j && j.closingPriceDaily) || []).map(d => ({ day: num(d.dEven), open: num(d.priceFirst), high: num(d.priceMax), low: num(d.priceMin), close: num(d.pClosing), vol: num(d.qTotTran5J), value: num(d.qTotCap) })).filter(r => r.close > 0 && r.high > 0 && r.day > 20000000);
}
async function tgjuDaily(fetchJson, key, n) {
  const j = await fetchJson('https://api.tgju.org/v1/market/indicator/summary-table-data/' + encodeURIComponent(key) + '?lang=fa&order_dir=desc&start=0&length=' + n, 30000), strip = v => String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim();
  return ((j && j.data) || []).map(row => { const cells = row.map(strip); let date = null; const nums = []; cells.forEach(c => { const m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(c); if (m && +m[1] >= 1900 && !date) date = +m[1] * 10000 + +m[2] * 100 + +m[3]; else { const x = parseFloat(c.replace(/[^0-9.]/g, '')); if (isFinite(x) && x > 0) nums.push(x); } });
    return date && nums.length ? { day: date, open: nums[0], low: nums[1] || nums[0], high: nums[2] || nums[0], close: nums.length > 3 ? nums[3] : nums[0] } : null; }).filter(Boolean);
}
/* one pass: returns {done, fetched, remaining}. gap rule: no daily rows at all -> initial n rows; else rows missing since last stored day -> n = gap (capped) */
async function run(engine, o) {
  o = Object.assign({ budget: 25, initial: 250, pause: 150, today: null }, o || {}); const st = engine.store, fj = engine.fetchJson, today = o.today || engine.iran.day || 0; let used = 0, rows = 0, remaining = 0;
  const assets = (engine.openAll ? Object.keys(engine.latestMap) : [...engine.universe]);
  for (const a of assets) {
    const last = st.lastDay(a), hk = 'hist:' + a, loaded = !!st.getMeta(hk); const isS = /^s:/.test(a), isG = /^g:/.test(a); if (!isS && !isG) continue;
    const gapDays = !loaded ? o.initial : !last ? o.initial : today && last < today ? Math.min(o.initial, Math.max(0, Math.ceil((dayNum(today) - dayNum(last)) * 5 / 7)) + 3) : 0; if (!gapDays) continue;
    if (used >= o.budget) { remaining++; continue; }
    const code = isS && engine.latestMap[a] && engine.latestMap[a].insCode, ins = isS ? (engine.insCodes[a] || code) : null; if (isS && !ins) { remaining++; continue; }
    try { const R = isS ? await tsetmcDaily(fj, ins, gapDays) : await tgjuDaily(fj, a.slice(2), gapDays); R.forEach(r => st.day(a, r.day, 'backfill', r.open, r.high, r.low, r.close, r.vol, r.value, true)); st.setMeta(hk, Date.now()); rows += R.length; used++;
      st.event('backfill', isS ? 'tsetmc' : 'tgju', a, { rows: R.length, from: last || null }); } catch (e) { st.event('backfill_failed', isS ? 'tsetmc' : 'tgju', a, { error: String(e.message).slice(0, 120) }); remaining++; }
    if (o.pause) await new Promise(r => setTimeout(r, o.pause));
  }
  return { fetched: used, rows, remaining, done: remaining === 0 };
}
const dayNum = d => Math.floor(Date.UTC(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100) / 86400000);
module.exports = { run, tsetmcDaily, tgjuDaily };
