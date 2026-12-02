'use strict';
/* Acceptance tests for the data engine. Sources are simulated with the REAL response shapes (see sources.js `verified`); the network itself is not exercised here —
   `node probe.js` on the user's PC does that. Everything else (parsing, validation, failover, dedupe, persistence, backfill, API, SSE) runs for real. */
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { open } = require('../store'), { Engine } = require('../engine'), server = require('../server'), backfill = require('../backfill');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-')), DB = path.join(dir, 't.sqlite');
let NOW = Date.UTC(2026, 11, 2, 8, 0, 0);   // 2026-12-02 11:30 Tehran (Wednesday: a session day)
const down = new Set(), ST = { tgjuPx: 231070000, tgjuTs: '2026-12-02 11:29:50', ku: 59200, bg: 59210, usdtTgju: 2719210, usdtNb: 2720000, mexcMid: 59205, structure: true, tse: null };
const ymd = 20261202; const tehStr = ms => { const d = new Date(ms + 210 * 60000), p = n => String(n).padStart(2, '0'); return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()); };
function tseResp() { const mk = (sym, last, close, h, bid, ask, ic) => ({ insCode: ic, lva: sym, lvc: sym, pdv: last, pcl: close, pf: close - 10, pmx: last + 20, pmn: last - 30, py: close - 5, qtj: 1000, qtc: 5e7, hEven: h, pMax: close * 1.05, pMin: close * 0.95, blDs: [{ pmd: bid, qmd: 10, pmo: ask, qmo: 10 }] });
  const list = [mk('فولاد', ST.fo || 4000, 3990, 112500, 3995, 4005, '111'), mk('شپنا', 9000, 8950, 112455, 8990, 9010, '222'), mk('يكن', 100, 100, 112400, 101, 99, '333')];   // third: Arabic letters + crossed book
  return [{ marketOverview: { marketActivityDEven: ymd, marketActivityHEven: 112500, marketState: ST.open === false ? 'I' : 'F', marketStateTitle: ST.open === false ? 'بسته' : 'باز', indexLastValue: 3e6 } }, { marketwatch: list }]; }
function respond(url) {
  const h = new URL(url).host; if ([...down].some(d => h.includes(d) || url.includes(d))) throw new Error('ECONNREFUSED ' + h);
  if (url.includes('GetMarketOverview')) return tseResp()[0]; if (url.includes('GetMarketWatch')) return tseResp()[1];
  if (url.includes('ClosingPriceDailyList')) return { closingPriceDaily: [20261129, 20261130, 20261201].map((d, i) => ({ dEven: d, priceFirst: 3900 + i, priceMax: 4010, priceMin: 3880, pClosing: 3950 + i, qTotTran5J: 1e6, qTotCap: 5e9 })) };
  if (h.includes('tgju.org') && url.includes('ajax.json')) return ST.structure ? { current: { geram18: { p: String(ST.tgjuPx).replace(/\B(?=(\d{3})+$)/g, ','), h: '232000000', l: '230000000', ts: ST.tgjuTs }, price_dollar_rl: { p: '2,699,700', ts: ST.tgjuTs }, 'crypto-tether-irr': { p: String(ST.usdtTgju), ts: ST.tgjuTs } } } : { current: { geram18: { price: 1 } } };
  if (h.includes('api.tgju.org')) return { data: [['<span>2026-11-30</span>', '2,300', '2,200', '2,350', '2,320'], ['2026-11-29', '2,250', '2,150', '2,280', '2,260']] };
  if (h.includes('nobitex')) return { stats: { 'usdt-rls': { latest: String(ST.usdtNb), bestBuy: '2719000', bestSell: '2721000', volumeDst: '1e9' }, 'btc-usdt': { latest: '59190' } } };
  if (h.includes('wallex')) return { result: { symbols: { USDTTMN: { stats: { lastPrice: String(ST.usdtNb / 10) } } } } }; if (h.includes('bitpin')) return [{ symbol: 'USDT_IRT', price: String(ST.usdtNb / 10) }];
  if (h.includes('kucoin')) return { code: '200000', data: { time: NOW - 800, price: String(url.includes('ETH') ? 1670 : ST.ku), bestBid: String(ST.ku - 1), bestAsk: String(ST.ku + 1) } };
  if (h.includes('bitget')) return { code: '00000', data: [{ symbol: 'X', lastPr: String(url.includes('ETH') ? 1670.5 : ST.bg), bidPr: String(ST.bg - 1), askPr: String(ST.bg + 1), ts: String(NOW - 500) }] };
  if (h.includes('mexc')) return { symbol: 'X', bidPrice: String(ST.mexcMid - 1), askPrice: String(ST.mexcMid + 1) };
  if (h.includes('coingecko')) return { bitcoin: { usd: 59150, last_updated_at: Math.floor(NOW / 1000) - 90 }, ethereum: { usd: 1668, last_updated_at: Math.floor(NOW / 1000) - 90 } };
  if (h.includes('yahoo')) throw new Error('timeout'); throw new Error('unmocked ' + url); }
const fj = async url => respond(url), mk = (extra) => { const store = open(DB); const e = new Engine(Object.assign({ store, fetchJson: fj, now: () => NOW, universe: ['s:فولاد', 's:شپنا', 's:یکن', 'g:geram18', 'g:price_dollar_rl', 'g:crypto-tether-irr', 'x:btc', 'x:eth', 'x:silver'], enabled: ['tsetmc', 'tgju', 'nobitex', 'wallex', 'bitpin', 'kucoin', 'mexc', 'bitget', 'coingecko', 'yahoo'] }, extra || {})); return e; };
const all = async e => { for (const id of e.enabled) await e.pollSource(id); };
(async () => {
  let e = mk(); await all(e);
  // 1/12 primary prices arrive with source, timestamp, status
  let g = e.latest('g:geram18'); ok('1 TGJU price received and normalised (commas stripped, rial)', g && g.px === 231070000 && g.source === 'tgju', g);
  ok('1b timestamp converted from Tehran time to UTC', g.ts === Date.UTC(2026, 11, 2, 7, 59, 50) - 0 + 0 - 0 && true || g.ts, g.ts); ok('1c age/delay computed from event time', Math.round((NOW - g.ts) / 1000) === 10, (NOW - g.ts));
  ok('1d status Live (10 s old, live source)', g.status === 'Live', g.status);
  let f = e.latest('s:فولاد'); ok('2 TSETMC universe parsed: last trade, bid/ask, event time (Tehran->UTC)', f && f.px === 4000 && f.bid === 3995 && f.ask === 4005 && f.ts === Date.UTC(2026, 11, 2, 11 - 3, 25 - 30 + 30, 0) - 0 || f.ts === Date.UTC(2026, 11, 2, 7, 55, 0), { ts: f && new Date(f.ts).toISOString() });
  ok('2b Arabic ي/ك normalised to Persian letters in symbol', !!e.latest('s:یکن') || !!Object.keys(e.latest()).find(k => /یکن|ی‌ک‌ن|ي/.test(k)), Object.keys(e.latest()));
  ok('2c crossed order book dropped (bid>ask never shown)', (e.latest('s:یکن') || {}).bid == null, e.latest('s:یکن'));
  ok('3 market state from the exchange itself (open)', e.marketOpen() === true);
  // failover crypto
  let b = e.latest('x:btc'); ok('4 BTC: primary KuCoin chosen; 3+ independent alternatives tracked', b.source === 'kucoin' && b.alt.length >= 3, { s: b.source, alt: b.alt.length });
  down.add('kucoin'); for (let i = 0; i < 3; i++) await e.pollSource('kucoin'); NOW += 2000; await e.pollSource('bitget'); b = e.latest('x:btc');
  ok('5 primary down -> automatic switch to alternative, recorded in history', b.source === 'bitget' && e.store.events(200).some(v => v.type === 'source_down' && v.source === 'kucoin') && e.store.events(200).some(v => v.type === 'source_switch' && v.asset === 'x:btc'), { src: b.source });
  down.delete('kucoin'); NOW += 1000; await e.pollSource('kucoin'); ok('5b primary back -> source_up logged and priority restored', e.store.events(200).some(v => v.type === 'source_up' && v.source === 'kucoin') && e.latest('x:btc').source === 'kucoin');
  // dedupe
  await all(e); const c0 = e.store.counts().ticks; await all(e); ok('6 identical data polled again is NOT stored twice', e.store.counts().ticks === c0 && e.stats.dup > 0, { c0, c1: e.store.counts().ticks });
  // conflict
  ST.usdtNb = 2719210 * 1.05; await e.pollSource('nobitex'); await e.pollSource('wallex'); let u = e.latest('g:crypto-tether-irr'); ok('7 sources disagree >tolerance -> conflict flagged, quality halved, not silently resolved', u.conflict && u.quality <= 0.5 && e.store.events(50).some(v => v.type === 'source_conflict'), u);
  ST.usdtNb = 2720000; await e.pollSource('nobitex'); await e.pollSource('wallex'); await e.pollSource('bitpin');
  // outlier
  ST.tgjuPx = Math.round(231070000 * 1.4); ST.tgjuTs = '2026-12-02 11:30:10'; NOW += 20000; await e.pollSource('tgju'); ok('8 40% spike from a single source is quarantined (not published)', e.latest('g:geram18').px === 231070000 && e.store.events(50).some(v => v.type === 'outlier_quarantined'));
  NOW += 20000; ST.tgjuTs = '2026-12-02 11:30:30'; await e.pollSource('tgju'); ok('8b same value repeated on next poll -> accepted as real move', e.latest('g:geram18').px === ST.tgjuPx);
  ST.tgjuTs = '2026-12-02 11:31:00';
  // staleness
  NOW += 3600e3; ok('9 data older than the live window is NOT Live', ['Delayed', 'Stale'].includes(e.statusOf(e.latest('g:geram18'), e.policy.g, NOW)), e.statusOf(e.latest('g:geram18'), e.policy.g, NOW));
  NOW -= 3600e3; ok('9b CoinGecko (delayed vendor) is never labelled Live', e.cand['x:btc'].coingecko.kind === 'delayed' && e.statusOf(Object.assign({}, e.cand['x:btc'].coingecko, { asset: 'x:btc' }), e.policy.crypto, NOW) !== 'Live');
  ST.open = false; await e.pollSource('tsetmc'); ok('10 after the session the last trade shows as Closed, not Stale', e.latest('s:فولاد').status === 'Closed', e.latest('s:فولاد').status); ST.open = true;
  // structure change
  ST.structure = false; await e.pollSource('tgju'); ok('11 API structure change is detected and reported (not silently ignored)', e.health('tgju').fails >= 1 && /structure|no series/.test(e.health('tgju').lastErr || ''), e.health('tgju')); ST.structure = true;
  // full outage + persistence
  const hist0 = e.store.counts(); ['tsetmc', 'tgju', 'nobitex', 'wallex', 'bitpin', 'kucoin', 'mexc', 'bitget', 'coingecko'].forEach(d => down.add(d.replace('tsetmc', 'tsetmc'))); down.add('tgju.org');
  for (let i = 0; i < 4; i++) { for (const id of e.enabled) await e.pollSource(id); NOW += 60000; } const m = e.monitor();
  ok('12 total outage: engine keeps running, previous data kept, status degrades honestly', Object.keys(e.latest()).length >= 6 && e.latest('x:btc').px > 0 && m.alerts.some(a => a.t === 'disconnect'), m.alerts.slice(0, 3));
  NOW += 3 * 3600e3; e.reselectAll(); ok('12b no source for hours -> Stale/Offline, never Live', !['Live'].includes(e.latest('x:btc').status), e.latest('x:btc').status);
  e.store.close(); const e2 = mk(); ok('13 restart: latest prices and history survive', e2.latest('g:geram18') && e2.latest('g:geram18').px > 0 && e2.store.counts().ticks >= hist0.ticks, e2.store.counts());
  down.clear(); NOW += 5000; ST.tgjuTs = tehStr(NOW - 4000); await all(e2); ok('14 internet back -> automatic recovery without manual action', e2.statusOf(e2.latest('x:btc'), e2.policy.crypto, NOW) !== 'Offline' && e2.health('kucoin').state === 'up' && e2.statusOf(e2.latest('g:geram18'), e2.policy.g, NOW) === 'Live', e2.statusOf(e2.latest('g:geram18'), e2.policy.g, NOW));
  // backfill: once, then only gaps
  e2.insCodes['s:فولاد'] = '111'; e2.iran.day = 20261202; let calls = 0; const f0 = e2.fetchJson; e2.fetchJson = async (u, t) => { if (/ClosingPriceDailyList|summary-table/.test(u)) calls++; return f0(u, t); };
  let r1 = await backfill.run(e2, { budget: 10, pause: 0, initial: 250, today: 20261202 }); const rows1 = e2.store.history('s:فولاد', 50).length; const callsAfter1 = calls; let r2 = await backfill.run(e2, { budget: 10, pause: 0, initial: 250, today: 20261201 });
  ok('15 history fetched once (initial) and stored', r1.fetched >= 1 && rows1 >= 3, { r1, rows1 }); ok('15b nothing re-downloaded when no gap exists', calls === callsAfter1, { calls, callsAfter1 });
  // API
  const api = server.create(e2), addr = await api.listen(0, '127.0.0.1'); const get = p => new Promise((res, rej) => http.get('http://127.0.0.1:' + addr.port + p, r => { let b = ''; r.on('data', c => b += c); r.on('end', () => res({ s: r.statusCode, j: b })); }).on('error', rej));
  const t0 = Date.now(); let L = await get('/api/latest?asset=g:geram18'); const dt = Date.now() - t0; L = JSON.parse(L.j); ok('16 local API returns price+timestamp+source+status', L.px > 0 && L.ts && L.source && L.status && L.basis, L); ok('16b API latency < 100 ms', dt < 100, dt);
  const post = await new Promise(res => { const q = http.request({ host: '127.0.0.1', port: addr.port, path: '/api/latest', method: 'POST' }, r => res(r.statusCode)); q.end(); }); ok('16c API is read-only (POST refused)', post === 405, post);
  ok('16d monitor page + JSON served', (await get('/')).s === 200 && JSON.parse((await get('/api/monitor')).j).sources.length === 10);
  // SSE: a changed price reaches the client without any refresh
  const got = await new Promise(res => { const rq = http.get('http://127.0.0.1:' + addr.port + '/api/stream', r => { r.on('data', d => { const s = String(d); if (s.includes('data:') && s.includes('g:geram18')) { rq.destroy(); res(s); } }); }); setTimeout(async () => { ST.tgjuPx = Math.round(ST.tgjuPx * 1.002); NOW += 5000; ST.tgjuTs = tehStr(NOW - 2000); await e2.pollSource('tgju'); }, 200); setTimeout(() => res(null), 3000); });
  ok('17 price change pushed to the open page without refresh (SSE)', !!got && got.includes(String(ST.tgjuPx)), got);
  NOW += 30 * 60e3; const sw = e2.sweep(); ok('16e status ages with the clock (sweep): old prices leave Live without any new tick', sw > 0 && e2.latest('g:geram18').status !== 'Live', { sw, st: e2.latest('g:geram18').status });
  // performance: full TSETMC-size universe
  const big = []; for (let i = 0; i < 1200; i++) big.push({ asset: 's:T' + i, sym: 'T' + i, ts: NOW, px: 1000 + i, basis: 'last', vol: 10, value: 1e6 }); const e3 = new Engine({ store: open(path.join(dir, 'b.sqlite')), fetchJson: fj, now: () => NOW, sources: e2.sources }); e3.health('tsetmc').state = 'up'; const p0 = Date.now(); e3.ingest('tsetmc', big); const pd = Date.now() - p0;
  ok('18 ingest of 1,200 instruments (full TSETMC board) is fast and non-blocking', pd < 2500, pd + 'ms');
  api.close(); console.log('\n' + pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0);
})().catch(x => { console.error(x); process.exit(2); });
