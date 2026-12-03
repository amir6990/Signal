// Which data sources answer GitHub's servers? Writes hub/data/cloud-probe.json (no secrets).
import fs from 'node:fs';
const U = {
  tsetmc: 'https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1',
  tsetmc_watch: 'https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&paperTypesNotIn%5B0%5D=2&showTraded=false&withBestLimits=true&hEven=0&RefID=0',
  tgju: 'https://call.tgju.org/ajax.json', tgju2: 'https://call2.tgju.org/ajax.json',
  nobitex: 'https://apiv2.nobitex.ir/market/stats?srcCurrency=btc,usdt&dstCurrency=rls,usdt', wallex: 'https://api.wallex.ir/v1/markets', bitpin: 'https://api.bitpin.ir/api/v1/mkt/tickers/',
  kucoin: 'https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=BTC-USDT', bitget: 'https://api.bitget.com/api/v2/spot/market/tickers?symbol=BTCUSDT', mexc: 'https://api.mexc.com/api/v3/ticker/bookTicker?symbol=BTCUSDT',
  coingecko: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_last_updated_at=true',
  yahoo_ons: 'https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=5d&interval=1d', telegram: 'https://api.telegram.org/',
};
const out = { at: new Date().toISOString(), results: {} };
for (const [k, u] of Object.entries(U)) { const t = Date.now(); try { const r = await fetch(u, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } }); const b = await r.text(); out.results[k] = { ok: r.ok, status: r.status, ms: Date.now() - t, bytes: b.length, head: b.slice(0, 60).replace(/\s+/g, ' ') }; } catch (e) { out.results[k] = { ok: false, ms: Date.now() - t, err: String(e.cause && e.cause.code || e.message).slice(0, 80) }; } }
fs.writeFileSync('hub/data/cloud-probe.json', JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
