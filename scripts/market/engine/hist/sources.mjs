// Public sources of the engine's price-history store. Each fetcher returns rows for store.put():
//   px rows [date, open, high, low, close] (open/high/low null when the source gives only a close)
//   tse rows [date, open, high, low, close, yclose, vol, val]
// The keys are the series names the AMMIM families use (same names as Finance Hub's stores, so the frozen study applies).
const TSE = 'https://cdn.tsetmc.com/api/';
const TGJU = ['https://api.tgju.org/v1/market/indicator/summary-table-data/', 'https://api.accessban.com/v1/market/indicator/summary-table-data/'];
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json, text/csv, */*' };

async function get(url, { text = false, ms = 40000, headers = {} } = {}) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { headers: Object.assign({}, H, headers), signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return text ? await r.text() : await r.json(); }
  finally { clearTimeout(t); }
}
const strip = (v) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim();
const num = (s) => { const x = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(x) ? x : null; };
const pos = (x) => (Number.isFinite(x) && x > 0 ? x : null);
const gint = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };

// TGJU summary table: [open, low, high, close, change, pct, jalali date, gregorian date]
export function parseTgju(j) {
  const out = [];
  for (const row of (j && j.data) || []) {
    if (!Array.isArray(row) || row.length < 8) continue;
    const m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(strip(row[7])); if (!m || +m[1] < 1900) continue;
    const c = pos(num(strip(row[3]))); if (!c) continue;
    out.push([+m[1] * 10000 + +m[2] * 100 + +m[3], pos(num(strip(row[0]))), pos(num(strip(row[2]))), pos(num(strip(row[1]))), c]);
  }
  return out;
}
// A TGJU host that timed out once is not asked again in the same run (14 keys x 2 hosts x the timeout would outlast the job).
const deadHost = new Set();
async function tgju(key) {
  let err = new Error('TGJU hosts did not answer earlier in this run');
  for (const base of TGJU) {
    if (deadHost.has(base)) continue;
    try { const r = parseTgju(await get(base + encodeURIComponent(key) + '?lang=fa&order_dir=desc&start=0&length=400', { ms: 25000, headers: { referer: 'https://www.tgju.org/' } })); if (r.length) return r; err = new Error('no rows'); }
    catch (e) { err = e; if (e.name === 'AbortError' || /fetch failed|ECONN|ETIMEDOUT|ENOTFOUND/.test(String(e.message) + String(e.cause && e.cause.code))) deadHost.add(base); }
  }
  throw err;
}
// CoinGecko market chart: daily closes in dollars (the last point is the running day and is dropped)
export function parseCg(j) {
  const by = new Map(); for (const [t, c] of (j && j.prices) || []) if (pos(c)) by.set(gint(t), c);
  const today = gint(Date.now()); return [...by.entries()].filter(([d]) => d < today).map(([d, c]) => [d, null, null, null, c]);
}
const cg = (id) => async () => parseCg(await get('https://api.coingecko.com/api/v3/coins/' + id + '/market_chart?vs_currency=usd&days=365&interval=daily'));
// CNBC daily bars of front-month futures ({barData:{priceBars:[{open,high,low,close,tradeTime}]}})
export function parseCnbc(j, mul = 1) {
  const out = [];
  for (const x of (j && j.barData && j.barData.priceBars) || []) {
    const d = +String(x.tradeTime || '').slice(0, 8), c = pos(Number(x.close)); if (!(d > 19000000) || !c) continue;
    const f = (v) => (pos(Number(v)) ? Number(v) * mul : null); out.push([d, f(x.open), f(x.high), f(x.low), c * mul]);
  }
  return out;
}
const cnbc = (sym, mul) => async () => parseCnbc(await get('https://ts-api.cnbc.com/harmony/app/charts/1Y.json?symbol=' + encodeURIComponent(sym)), mul);
// U.S. Treasury daily par yield curve, one column, this year's file (and last year's in January)
export function parseTreasury(t, col) {
  const L = String(t || '').split(/\r?\n/).filter(Boolean); if (L.length < 2) return [];
  const hd = L[0].split(',').map((x) => x.replace(/"/g, '').trim()), ix = hd.indexOf(col); if (ix < 0) throw new Error('no column ' + col);
  const out = []; for (const l of L.slice(1)) { const c = l.split(','), m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(c[0] || ''), v = Number(c[ix]); if (m && Number.isFinite(v)) out.push([+(m[3] + m[1] + m[2]), null, null, null, v]); }
  return out;
}
const treasury = (col) => async () => {
  const y = new Date().getUTCFullYear(), ys = new Date().getUTCMonth() === 0 ? [y - 1, y] : [y], out = [];
  for (const yy of ys) out.push(...parseTreasury(await get('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/' + yy + '/all?type=daily_treasury_yield_curve&field_tdr_date_value=' + yy + '&page&_format=csv', { text: true }), col));
  if (!out.length) throw new Error('no rows'); return out;
};
// TSETMC index history (close, high, low)
export function parseIndex(j) {
  return ((j && j.indexB2) || []).map((r) => [Number(r.dEven), null, pos(Number(r.xNivInuPhMresIbs)), pos(Number(r.xNivInuPbMresIbs)), pos(Number(r.xNivInuClMresIbs))]).filter((r) => r[0] > 19000000 && r[4]);
}
const index = (ins) => async () => parseIndex(await get(TSE + 'Index/GetIndexB2History/' + ins));
// TSETMC daily rows of one instrument (trading days only)
export function parseDaily(j) {
  return ((j && j.closingPriceDaily) || []).filter((r) => r.zTotTran > 0 && r.pClosing > 0)
    .map((r) => [Number(r.dEven), pos(r.priceFirst), pos(r.priceMax), pos(r.priceMin), r.pClosing, pos(r.priceYesterday), r.qTotTran5J || 0, r.qTotCap || 0]);
}
export const daily = async (ins, top = 30) => parseDaily(await get(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + ins + '/' + top, { ms: 20000 }));

// every non-fund series: key → { src, fetch }
export const SERIES = {};
for (const k of ['mesghal', 'geram18', 'geram24', 'sekee', 'sekeb', 'nim', 'rob', 'gerami', 'ons', 'silver_999', 'price_dollar_rl', 'price_eur', 'price_aed', 'crypto-tether-irr'])
  SERIES[k] = { src: 'TGJU ' + k, fetch: () => tgju(k) };
Object.assign(SERIES, {
  btc: { src: 'CoinGecko bitcoin', fetch: cg('bitcoin') },
  eth: { src: 'CoinGecko ethereum', fetch: cg('ethereum') },
  brent: { src: 'TGJU oil_brent', fetch: () => tgju('oil_brent') },
  wti: { src: 'CNBC @CL.1', fetch: cnbc('@CL.1') },
  ng: { src: 'CNBC @NG.1', fetch: cnbc('@NG.1') },
  copper: { src: 'CNBC @HG.1 (×2204.62 $/t)', fetch: cnbc('@HG.1', 2204.62262) },
  alu: { src: 'CNBC @AL.1', fetch: cnbc('@AL.1') },
  ust10: { src: 'U.S. Treasury 10 Yr', fetch: treasury('10 Yr') },
  'i:tot': { src: 'TSETMC IndexB2 32097828799138957', fetch: index('32097828799138957') },
  'i:eqw': { src: 'TSETMC IndexB2 67130298613737946', fetch: index('67130298613737946') },
});
