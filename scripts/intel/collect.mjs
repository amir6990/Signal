// Economic Intelligence evidence collector (no AI, no secrets). Runs on GitHub's servers after the cloud engine.
// 1. News archive: append every headline in hub/data/news.json to hub/data/intel/news-YYYY-MM.json (append-only, by publication month),
//    tagged with a source tier, so the news-intensity detector (D6) can be validated after 26 weeks of history.
// 2. Global series from FRED (public CSV, no key): broad dollar, US 10y, 10y breakeven, VIX, high-yield spread, Brent -> hub/data/intel/fred.json.
import fs from 'node:fs';
const DIR = 'hub/data/intel'; fs.mkdirSync(DIR, { recursive: true });
const TIER = s => /Federal Reserve|ECB|بانک مرکزی|ایرنا|IRNA/i.test(s) ? 'A' : /دنیای اقتصاد|سنا|بورس نیوز|تجارت نیوز|مهر|ایسنا|خبرآنلاین/.test(s) ? 'B' : 'C';
// IRNA is the official state agency: tier A for official statements it carries, but most of its items are reporting -> kept at B
const tierOf = s => (/ایرنا|IRNA/.test(s) ? 'B' : TIER(s));
const report = { at: new Date().toISOString(), news: {}, fred: {} };
try {
  const items = JSON.parse(fs.readFileSync('hub/data/news.json', 'utf8')).stores['hub.news.v1'].items || [];
  const byMonth = {};
  for (const x of items) { if (!x.d || !x.l) continue; const m = new Date(x.d).toISOString().slice(0, 7); (byMonth[m] = byMonth[m] || []).push(x); }
  for (const [m, list] of Object.entries(byMonth)) {
    const f = `${DIR}/news-${m}.json`, A = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { version: 1, month: m, items: [] }, seen = new Set(A.items.map(x => x.l));
    let add = 0; for (const x of list) if (!seen.has(x.l)) { A.items.push({ t: x.t, l: x.l, d: x.d, s: x.s, x: x.x, c: x.c, tier: tierOf(x.s), seen: Date.now() }); seen.add(x.l); add++; }
    A.items.sort((a, b) => a.d - b.d); A.updated = report.at; fs.writeFileSync(f, JSON.stringify(A)); report.news[m] = { added: add, total: A.items.length };
  }
} catch (e) { report.news.error = String(e.message).slice(0, 200); }
const FRED = { dxy_broad: 'DTWEXBGS', us10: 'DGS10', breakeven10: 'T10YIE', vix: 'VIXCLS', hy_spread: 'BAMLH0A0HYM2', brent: 'DCOILBRENTEU' };
const F = fs.existsSync(`${DIR}/fred.json`) ? JSON.parse(fs.readFileSync(`${DIR}/fred.json`, 'utf8')) : { version: 1, source: 'FRED, Federal Reserve Bank of St. Louis (fred.stlouisfed.org)', series: {} };
for (const [k, id] of Object.entries(FRED)) {
  try { const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2000-01-01`, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('HTTP ' + r.status); const rows = (await r.text()).trim().split('\n').slice(1).map(l => l.split(',')).filter(a => a[1] && a[1] !== '.' && isFinite(+a[1])).map(a => [a[0], +a[1]]);
    if (rows.length < 100) throw new Error('only ' + rows.length + ' rows');
    F.series[k] = { id, url: `https://fred.stlouisfed.org/series/${id}`, retrieved: report.at, last: rows.at(-1)[0], rows }; report.fred[k] = { ok: true, last: rows.at(-1) };
  } catch (e) { report.fred[k] = { ok: false, err: String(e.cause && e.cause.code || e.message).slice(0, 120), kept: F.series[k] ? F.series[k].last : null }; }
}
F.updated = report.at; fs.writeFileSync(`${DIR}/fred.json`, JSON.stringify(F)); fs.writeFileSync(`${DIR}/collect-log.json`, JSON.stringify(report, null, 1)); console.log(JSON.stringify(report, null, 1));
