// One-off, read-only probe (2026-12-08, thread "Repair historical data pipeline integrity"): run on a GitHub runner because TGJU and CNBC
// do not answer from the Claude sandbox. Measures (1) how far back TGJU serves daily history for the gold / FX series that were cut at
// 3,000 rows, (2) whether CNBC serves keyless daily bars for WTI, natural gas and aluminium, (3) the raw TGJU cells of rows where
// low > high. Writes docs/data-integrity/probe-result.json only; touches no hub/data file.
import fs from 'node:fs';
const KEYS = ['ons', 'price_dollar_rl', 'geram18', 'geram24', 'mesghal', 'sekee', 'sekeb', 'nim', 'rob', 'gerami', 'silver_999', 'price_eur', 'price_aed', 'crypto-tether-irr', 'oil_brent'];
const T = 'https://api.tgju.org/v1/market/indicator/summary-table-data/';
const get = async (u, ms = 30000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(u, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json,text/plain,*/*' } }); const tx = await r.text(); return { status: r.status, text: tx }; } catch (e) { return { status: 0, text: String(e.message || e) }; } finally { clearTimeout(t); } };
const strip = v => String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim();
const parse = row => { const cells = row.map(strip); let date = null; const nums = []; cells.forEach(c => { const m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(c); if (m && +m[1] >= 1900 && !date) date = +m[1] * 1e4 + +m[2] * 100 + +m[3]; else { const x = parseFloat(c.replace(/[^0-9.]/g, '')); if (isFinite(x) && x > 0) nums.push(x); } }); return { date, nums, cells }; };
const out = { at: new Date().toISOString(), tgju: {}, tgjuFull: {}, cnbc: {}, ohlcRaw: {} };
for (const k of KEYS) {
  const asc = await get(T + k + '?lang=fa&order_dir=asc&start=0&length=5'), desc = await get(T + k + '?lang=fa&order_dir=desc&start=0&length=5');
  const o = { status: asc.status };
  try { const j = JSON.parse(asc.text), jd = JSON.parse(desc.text); o.recordsTotal = j.recordsTotal ?? null; o.recordsFiltered = j.recordsFiltered ?? null;
    o.oldest = (j.data || []).map(parse).map(r => ({ date: r.date, nums: r.nums })); o.newest = (jd.data || []).map(parse).map(r => ({ date: r.date, nums: r.nums })); o.rawOldest = (j.data || [])[0] || null;
  } catch (e) { o.err = asc.text.slice(0, 200); }
  out.tgju[k] = o; console.log(k, JSON.stringify({ s: o.status, n: o.recordsTotal, first: o.oldest && o.oldest[0], last: o.newest && o.newest[0] }));
}
// the page size the app would use for a deep backfill: does TGJU honour length=8000 (one request), and is the series complete and sorted?
for (const k of ['mesghal', 'ons', 'price_dollar_rl']) {
  const r = await get(T + k + '?lang=fa&order_dir=desc&start=0&length=8000', 60000); const o = { status: r.status, bytes: r.text.length };
  try { const j = JSON.parse(r.text), rows = (j.data || []).map(parse).filter(x => x.date); const d = rows.map(x => x.date).sort((a, b) => a - b);
    o.rows = rows.length; o.first = d[0]; o.last = d[d.length - 1]; o.dupDates = d.length - new Set(d).size;
    const bad = rows.filter(x => x.nums.length >= 4 && x.nums[2] < x.nums[1]); o.lowAboveHigh = bad.length; o.cellCount = rows[0] && rows[0].cells.length;
    out.ohlcRaw[k] = bad.slice(0, 6).map(x => ({ date: x.date, cells: x.cells }));
    // a sample of old rows (first 3) and of the 3,000-row boundary, to compare with the stored series
    const byD = {}; rows.forEach(x => { byD[x.date] = x.nums; }); o.sampleOld = d.slice(0, 3).map(x => [x, byD[x]]); o.sampleAt3000 = d.slice(Math.max(0, d.length - 3002), d.length - 2998).map(x => [x, byD[x]]);
  } catch (e) { o.err = r.text.slice(0, 200); }
  out.tgjuFull[k] = o; console.log('full', k, JSON.stringify(o).slice(0, 300));
}
for (const s of ['@CL.1', '@NG.1', '@AL.1']) {
  for (const rng of ['1Y', '5Y']) {
    const r = await get('https://ts-api.cnbc.com/harmony/app/charts/' + rng + '.json?symbol=' + encodeURIComponent(s)); const o = { status: r.status };
    try { const j = JSON.parse(r.text), b = (j.barData && j.barData.priceBars) || []; o.bars = b.length; o.first = b[0] && b[0].tradeTime; o.last = b.length ? b[b.length - 1].tradeTime : null; o.lastBar = b[b.length - 1] || null; o.tail = (rng === '1Y' && b.length > 50 ? b : b.slice(-12)).map(x => [String(x.tradeTime).slice(0, 8), +x.close]); } catch (e) { o.err = r.text.slice(0, 160); }
    out.cnbc[s + ' ' + rng] = o; console.log('cnbc', s, rng, JSON.stringify(o).slice(0, 240));
  }
}
// tse.ir chart page (named by Amir 2026-12-08 as an extra source): what does it serve, and which data URLs does its page call?
out.tse = {};
for (const u of ['https://www.tse.ir/tsedb/chart', 'https://tse.ir/tsedb/chart', 'https://www.tse.ir/robots.txt']) {
  const r = await get(u); const urls = [...new Set((r.text.match(/(?:src|href)=["'][^"']+["']|https?:\/\/[^"'\s<>]+|\/[a-zA-Z0-9_\-\/\.]*(?:api|json|chart|data|Handler|ashx|svc)[a-zA-Z0-9_\-\/\.?=&]*/g) || []))].slice(0, 120);
  out.tse[u] = { status: r.status, bytes: r.text.length, head: r.text.slice(0, 1500), urls };
  // follow the page's own scripts once, looking for data endpoints
  if (r.status === 200 && /chart/.test(u)) { const js = urls.map(x => x.replace(/^(?:src|href)=["']/, '').replace(/["']$/, '')).filter(x => /\.js(\?|$)/.test(x)).slice(0, 12);
    out.tse[u].scripts = {}; for (const j of js) { const full = /^https?:/.test(j) ? j : new URL(j, u).href, s = await get(full); out.tse[u].scripts[full] = { status: s.status, bytes: s.text.length, endpoints: [...new Set(s.text.match(/["'`][^"'`]*(?:api|Api|API|json|ashx|svc|tsedb|chart|Chart|history|History)[^"'`]{0,120}["'`]/g) || [])].slice(0, 60) }; } }
  console.log('tse', u, r.status, r.text.length);
}
fs.mkdirSync('docs/data-integrity', { recursive: true }); fs.writeFileSync('docs/data-integrity/probe-result.json', JSON.stringify(out, null, 1));
