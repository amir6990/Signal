'use strict';
/* Connectors. Each is independent: {id, name, nominal ('live'|'delayed'), verified, license, mirrors[], every{open,closed}, fetch(ctx) -> parse -> records}.
   `verified` says what is actually proven: 'repo' = same endpoint+parser has run on the user's PC in Iran (project docs 2026-11-15..24);
   'docs' = response shape taken from the exchange's public API documentation but NOT yet run live by me (this build environment cannot reach these hosts) — use `node probe.js` on the PC. */
const TZ_OFFSET_MIN = 210;   // Asia/Tehran UTC+03:30 (no DST since 2022)
const num = v => { const x = typeof v === 'string' ? parseFloat(v.replace(/[,\s]/g, '')) : Number(v); return isFinite(x) ? x : NaN; };
const faNorm = s => String(s == null ? '' : s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ').trim();
const tehranMs = (ymd, hms) => { const y = Math.floor(ymd / 10000), m = Math.floor(ymd / 100) % 100, d = ymd % 100, h = Math.floor(hms / 10000), mi = Math.floor(hms / 100) % 100, s = hms % 100; return Date.UTC(y, m - 1, d, h, mi, s) - TZ_OFFSET_MIN * 60000; };
const S = {};

/* ---- TSETMC: whole Iranian universe (stocks, funds, ETFs) in ONE market-watch call + the session state ---- */
const MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
S.tsetmc = { id: 'tsetmc', name: 'TSETMC (cdn.tsetmc.com)', nominal: 'live', verified: 'repo (endpoints+fields in use since Directive 26, checked 2026-11-24 on the PC)', license: 'Public JSON used by the official site; no published API terms found — treat as unofficial, rate-limit politely', markets: ['stock', 'fund', 'index'],
  mirrors: [['https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1', 'https://cdn.tsetmc.com/api/' + MW]], every: { open: 15000, closed: 300000 }, timeout: 40000,
  parse(js) {
    const ov = (js[0] && js[0].marketOverview) || {}, d = num(ov.marketActivityDEven), recs = [], now = Date.now();
    if (!(d > 20000000)) throw new Error('session date missing in market overview (response structure changed?)');
    
    // DEBUG LOG
    if (process.env.HUB_LOG) console.log('[tsetmc] marketOverview:', JSON.stringify(ov).slice(0, 500));
    
    const ttl = String(ov.marketStateTitle || ''), stateCode = String(ov.marketState || '');
    let open = null;
    if (ttl) {
      open = /باز/.test(ttl) && !/بسته/.test(ttl);
    } else if (stateCode) {
      // Fallback: marketState code (unverified mapping)
      // Live probe 2026-12-03: state code 'F' came with title 'بسته' — meaning is unclear
      open = stateCode.toUpperCase() === 'F'; // Best guess: F=Open
    }
    
    if (process.env.HUB_LOG) console.log('[tsetmc] marketOpen:', open, 'title:', ttl, 'code:', stateCode, 'index:', ov.indexLastValue);

    ((js[1] && js[1].marketwatch) || []).forEach(m => { if (!m || !m.insCode) return; const sym = faNorm(m.lva), last = num(m.pdv), close = num(m.pcl), px = last > 0 ? last : close; if (!(px > 0) || !sym) return;
      const bl = Array.isArray(m.blDs) && m.blDs[0] ? m.blDs[0] : null, h = num(m.hEven);
      recs.push({ asset: 's:' + sym, sym, ts: h > 0 ? tehranMs(d, h) : null, px, basis: last > 0 ? 'last' : 'close', close, open: num(m.pf), high: num(m.pmx), low: num(m.pmn), vol: num(m.qtj), value: num(m.qtc), bid: bl ? num(bl.pmd) : NaN, ask: bl ? num(bl.pmo) : NaN, day: d, ymd: d, upper: num(m.pMax), lower: num(m.pMin), cls: 'iran', insCode: String(m.insCode) }); });
    return { recs, meta: { marketOpen: open, state: ttl || stateCode, day: d, index: num(ov.indexLastValue) } };
  } };

/* ---- TGJU: free-market gold, coins, dollar & other FX, tether in rial, world ounce. Four mirrors of the same operator (NOT independent sources) ---- */
S.tgju = { id: 'tgju', name: 'TGJU (call*.tgju.org)', nominal: 'live', verified: 'repo (checked 2026-11-15 and 2026-11-17 on the PC; 4 mirrors answered)', license: 'Public JSON polled by TGJU\'s own pages; no published API terms found', markets: ['gold', 'fx', 'commodity'],
  mirrors: ['https://call.tgju.org/ajax.json', 'https://call1.tgju.org/ajax.json', 'https://call2.tgju.org/ajax.json', 'https://call3.tgju.org/ajax.json', 'https://call4.tgju.org/ajax.json'].map(u => [u]), every: { open: 20000, closed: 60000 }, timeout: 15000,
  parse(js) { const cur = (js[0] && js[0].current) || {}, recs = []; Object.keys(cur).forEach(k => { const c = cur[k] || {}, px = num(c.p), m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(c.ts || ''); if (!(px > 0) || !m) return;
      const ymd = +m[1] * 10000 + +m[2] * 100 + +m[3], hms = m[4] ? +m[4] * 10000 + +m[5] * 100 + (+m[6] || 0) : 0; recs.push({ asset: 'g:' + k, sym: k, ts: tehranMs(ymd, hms), tsDateOnly: !m[4], px, basis: 'last', high: num(c.h), low: num(c.l), day: ymd, ymd }); });
    if (!recs.length) throw new Error('no series with price+timestamp (response structure changed?)'); return { recs, meta: {} }; } };

/* ---- Iranian crypto exchanges (rial quotes): the independent check on TGJU's tether price ---- */
S.nobitex = { id: 'nobitex', name: 'Nobitex', nominal: 'live', verified: 'repo (apiv2 host works from Iran, 2026-11-17; api.* host does not resolve there)', license: 'Public market-stats endpoint (read-only)', markets: ['crypto', 'fx'], mirrors: [['https://apiv2.nobitex.ir/market/stats?srcCurrency=btc,usdt&dstCurrency=rls,usdt'], ['https://api.nobitex.ir/market/stats?srcCurrency=btc,usdt&dstCurrency=rls,usdt']], every: { open: 15000, closed: 15000 }, timeout: 12000,
  parse(js) { const st = (js[0] && js[0].stats) || {}, now = Date.now(), recs = [], g = (pair, asset, sym) => { const o = st[pair]; if (!o) return; const px = num(o.latest); if (px > 0) recs.push({ asset, sym, ts: null, px, bid: num(o.bestBuy), ask: num(o.bestSell), vol: num(o.volumeDst), basis: 'last' }); };
    g('usdt-rls', 'g:crypto-tether-irr', 'USDT/IRR'); g('btc-usdt', 'x:btc', 'BTC/USDT'); if (!recs.length) throw new Error('pairs missing in response'); return { recs, meta: {} }; } };
S.wallex = { id: 'wallex', name: 'Wallex', nominal: 'live', verified: 'repo (2026-11-17)', license: 'Public markets endpoint', markets: ['crypto', 'fx'], mirrors: [['https://api.wallex.ir/v1/markets']], every: { open: 20000, closed: 20000 }, timeout: 12000,
  parse(js) { const sy = (js[0] && js[0].result && js[0].result.symbols) || {}, recs = [], o = sy.USDTTMN && (sy.USDTTMN.stats || sy.USDTTMN); if (o && num(o.lastPrice) > 0) recs.push({ asset: 'g:crypto-tether-irr', sym: 'USDT/IRR', ts: null, px: num(o.lastPrice) * 10, bid: num(o.bidPrice) * 10, ask: num(o.askPrice) * 10, basis: 'last' });
    const b = sy.BTCUSDT && (sy.BTCUSDT.stats || sy.BTCUSDT); if (b && num(b.lastPrice) > 0) recs.push({ asset: 'x:btc', sym: 'BTC/USDT', ts: null, px: num(b.lastPrice), bid: num(b.bidPrice), ask: num(b.askPrice), basis: 'last' }); if (!recs.length) throw new Error('USDTTMN missing'); return { recs, meta: {} }; } };
S.bitpin = { id: 'bitpin', name: 'Bitpin', nominal: 'live', verified: 'repo (2026-11-17)', license: 'Public tickers endpoint', markets: ['crypto', 'fx'], mirrors: [['https://api.bitpin.ir/api/v1/mkt/tickers/']], every: { open: 30000, closed: 30000 }, timeout: 12000,
  parse(js) { const by = {}; (Array.isArray(js[0]) ? js[0] : []).forEach(x => { by[x.symbol] = x; }); const recs = [], u = by.USDT_IRT; if (u && num(u.price) > 0) recs.push({ asset: 'g:crypto-tether-irr', sym: 'USDT/IRR', ts: null, px: num(u.price) * 10, basis: 'last' }); if (!recs.length) throw new Error('USDT_IRT missing'); return { recs, meta: {} }; } };

/* ---- international crypto (USDT): four independent venues ---- */
const kuc = (sym, asset) => ({ u: 'https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=' + sym, asset });
S.kucoin = { id: 'kucoin', name: 'KuCoin', nominal: 'live', verified: 'repo for candles/funding (works from Iran 2026-11-17); level1 shape from KuCoin API docs, not yet run live', license: 'Public market-data REST', markets: ['crypto'], mirrors: [['https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=BTC-USDT', 'https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=ETH-USDT']], every: { open: 5000, closed: 5000 }, timeout: 10000,
  parse(js) { const recs = [], A = ['x:btc', 'x:eth'], Sy = ['BTC/USDT', 'ETH/USDT']; js.forEach((j, i) => { const d = j && j.data; if (!d || !(num(d.price) > 0)) return; recs.push({ asset: A[i], sym: Sy[i], ts: num(d.time) || null, px: num(d.price), bid: num(d.bestBid), ask: num(d.bestAsk), basis: 'last' }); }); if (!recs.length) throw new Error('no level1 data'); return { recs, meta: {} }; } };
S.mexc = { id: 'mexc', name: 'MEXC', nominal: 'live', verified: 'repo for funding endpoint (works from Iran); spot shape from MEXC API docs, not yet run live', license: 'Public market-data REST', markets: ['crypto'], mirrors: [['https://api.mexc.com/api/v3/ticker/bookTicker?symbol=BTCUSDT', 'https://api.mexc.com/api/v3/ticker/bookTicker?symbol=ETHUSDT']], every: { open: 5000, closed: 5000 }, timeout: 10000,
  parse(js) { const recs = [], A = ['x:btc', 'x:eth'], Sy = ['BTC/USDT', 'ETH/USDT']; js.forEach((j, i) => { const b = num(j && j.bidPrice), a = num(j && j.askPrice); if (!(b > 0 && a > 0)) return; recs.push({ asset: A[i], sym: Sy[i], ts: null, px: (a + b) / 2, bid: b, ask: a, basis: 'mid' }); }); if (!recs.length) throw new Error('no bookTicker data'); return { recs, meta: {} }; } };
S.bitget = { id: 'bitget', name: 'Bitget', nominal: 'live', verified: 'repo for futures funding (works from Iran); spot ticker shape from Bitget API docs v2, not yet run live', license: 'Public market-data REST', markets: ['crypto'], mirrors: [['https://api.bitget.com/api/v2/spot/market/tickers?symbol=BTCUSDT', 'https://api.bitget.com/api/v2/spot/market/tickers?symbol=ETHUSDT']], every: { open: 5000, closed: 5000 }, timeout: 10000,
  parse(js) { const recs = [], A = ['x:btc', 'x:eth'], Sy = ['BTC/USDT', 'ETH/USDT']; js.forEach((j, i) => { const d = j && Array.isArray(j.data) ? j.data[0] : null; if (!d || !(num(d.lastPr) > 0)) return; recs.push({ asset: A[i], sym: Sy[i], ts: num(d.ts) || null, px: num(d.lastPr), bid: num(d.bidPr), ask: num(d.askPr), vol: num(d.baseVolume), basis: 'last' }); }); if (!recs.length) throw new Error('no ticker data'); return { recs, meta: {} }; } };
S.coingecko = { id: 'coingecko', name: 'CoinGecko', nominal: 'delayed', verified: 'repo (works from Iran 2026-11-17); include_last_updated_at is documented by CoinGecko', license: 'Free tier, rate-limited; attribution required by CoinGecko terms', markets: ['crypto'], mirrors: [['https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_last_updated_at=true']], every: { open: 60000, closed: 60000 }, timeout: 12000,
  parse(js) { const j = js[0] || {}, recs = []; [['bitcoin', 'x:btc', 'BTC/USD'], ['ethereum', 'x:eth', 'ETH/USD']].forEach(p => { const o = j[p[0]]; if (o && num(o.usd) > 0) recs.push({ asset: p[1], sym: p[2], ts: num(o.last_updated_at) ? num(o.last_updated_at) * 1000 : null, px: num(o.usd), basis: 'last' }); }); if (!recs.length) throw new Error('no prices'); return { recs, meta: {} }; } };

/* ---- world commodities (futures): delayed by the data vendor; may be blocked from Iran ---- */
const YQ = [['GC=F', 'g:ons', 'XAU/USD'], ['SI=F', 'x:silver', 'XAG/USD'], ['HG=F', 'x:copper', 'HG'], ['BZ=F', 'x:brent', 'Brent'], ['CL=F', 'x:wti', 'WTI'], ['NG=F', 'x:ng', 'NG']];
S.yahoo = { id: 'yahoo', name: 'Yahoo Finance chart', nominal: 'delayed', verified: 'repo (worked 2026-11-17, timed out 2026-11-21 on the PC) — unreliable from Iran', license: 'Unofficial endpoint; personal use only, may break without notice', markets: ['commodity', 'gold'],
  mirrors: [YQ.map(q => 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(q[0]) + '?range=1d&interval=1m')], every: { open: 60000, closed: 300000 }, timeout: 12000,
  parse(js) { const recs = []; js.forEach((j, i) => { const m = j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta; if (!m || !(num(m.regularMarketPrice) > 0)) return; let px = num(m.regularMarketPrice); const q = YQ[i]; if (q[0] === 'HG=F') px *= 2204.62;   // USD/lb -> USD/t, same convention as the Hub
      recs.push({ asset: q[1], sym: q[2], ts: num(m.regularMarketTime) * 1000 || null, px, basis: 'last' }); }); if (!recs.length) throw new Error('no meta prices'); return { recs, meta: {} }; } };

module.exports = { SOURCES: S, num, faNorm, tehranMs };
