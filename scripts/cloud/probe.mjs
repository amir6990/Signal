// Which Iranian market sources answer GitHub's servers now (2026-12-22, after TSETMC stopped answering them on 2026-12-16)?
// Prints the result only. Each URL is tried over the default route, then curl -4 and -6 to see whether only one family is blocked.
import { execFileSync } from 'node:child_process';
const U = {
  tsetmc_cdn: 'https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1',
  tsetmc_cdn_watch: 'https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&paperTypes%5B0%5D=1&showTraded=false&withBestLimits=false&hEven=0&RefID=0',
  tsetmc_www: 'https://www.tsetmc.com/',
  tsetmc_old: 'https://old.tsetmc.com/tsev2/data/MarketWatchInit.aspx?h=0&r=0',
  tsetmc_members: 'https://members.tsetmc.com/',
  tsetmc_cdn2: 'https://cdn2.tsetmc.com/api/MarketData/GetMarketOverview/1',
  tse_ir: 'https://www.tse.ir/',
  ifb: 'https://www.ifb.ir/',
  fipiran: 'https://www.fipiran.com/',
  brsapi: 'https://Api.BrsApi.ir/Tsetmc/Index.php?type=1',
  rahavard: 'https://rahavard365.com/api/v2/market/indices',
  sahamyab: 'https://www.sahamyab.com/',
  tablokhani: 'https://tablokhani.com/',
  tgju: 'https://api.tgju.org/v1/market/indicator/summary-table-data/geram18?lang=fa&order_dir=desc&start=0&length=5',
  codal: 'https://search.codal.ir/api/search/v2/q?PageNumber=1',
};
const out = {};
for (const [k, u] of Object.entries(U)) {
  const t = Date.now();
  try { const r = await fetch(u, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json,text/html' } }); const b = await r.text(); out[k] = { status: r.status, ms: Date.now() - t, bytes: b.length, head: b.slice(0, 80).replace(/\s+/g, ' ') }; }
  catch (e) { out[k] = { err: String(e.cause && e.cause.code || e.message).slice(0, 80), ms: Date.now() - t }; }
  for (const f of ['-4', '-6']) { try { out[k]['curl' + f] = execFileSync('curl', ['-s', f, '-m', '15', '-o', '/dev/null', '-w', '%{http_code} %{remote_ip} %{time_total}', u], { encoding: 'utf8' }); } catch (e) { out[k]['curl' + f] = 'fail ' + String(e.status); } }
}
console.log(JSON.stringify(out, null, 1));
