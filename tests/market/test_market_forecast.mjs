// «Altis» forecast and bonds sections: scripts/market/forecast.mjs, scripts/market/bonds.mjs, market/jcal.js,
// market/forecast.js and market/bonds.js (pages run in a bare stand-in for the browser, no DOM library). No network.
// Usage: node tests/market/test_market_forecast.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const J = require(path.join(ROOT, 'market', 'jcal.js'));
const F = await import(path.join(ROOT, 'scripts', 'market', 'forecast.mjs'));
const B = await import(path.join(ROOT, 'scripts', 'market', 'bonds.mjs'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return null; } };
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 20));

/* ---------- Jalali calendar ---------- */
ok(J.toJ(J.gd(20261216)) === '1405/09/25' && J.toG(J.jd('۱۴۰۵/۰۹/۲۳')) === 20261214, 'jcal: 2026-12-16 is 1405/09/25; Persian digits read');
ok(J.toJ(J.nextTrading(J.jd('1405/09/23'))) === '1405/09/24' && J.toJ(J.nextTrading(J.gd(20261216))) === '1405/09/28', 'jcal: next trading day skips Thursday and Friday');
ok(J.jd('1404/12/30') === null && J.jd('1403/12/30') !== null && J.jd('1405/13/01') === null, 'jcal: impossible dates are refused');

/* ---------- bonds: treasury bill maturity and yields ---------- */
ok(B.maturity('اسنادخزانه-م5بودجه04-070218') === '1407/02/18' && B.maturity('اسنادخزانه-م۳بودجه۰۱-۰۴۱۰۲۱') === '1404/10/21', 'bonds: maturity read from the long name (Latin or Persian digits)');
ok(B.maturity('مرابحه عام دولت4-ش.خ0411') === null && B.maturity('اسنادخزانه-م1بودجه03-061330') === null, 'bonds: no maturity when the name has no valid YYMMDD');
ok(Math.abs(B.ytm(800000, 365) - 0.25) < 1e-12 && Math.abs(B.simple(800000, 182.5) - 0.5) < 1e-12, 'bonds: yield formulas');
ok(B.ytm(1e6, 100) === null && B.ytm(0, 100) === null && B.ytm(900000, 0) === null, 'bonds: no yield at or above face value, without a price, or at maturity');
const FK = ['ins', 'sym', 'name', 'cs', 'last', 'close', 'yclose', 'vol', 'val', 'trades', 'bp', 'bq', 'ap', 'aq', 'hEven'];
const live = { ov: { 1: { date: 20261216, hEven: 122959, stateFa: 'بسته' } }, fi: { k: FK, r: [
  ['1', 'اخزا702', 'اسنادخزانه-م5بودجه04-070218', '69', 600000, 601000, 600500, 100, 82e6, 5, 600000, 10, 602000, 10, 1],
  ['2', 'اخزا502', 'اسنادخزانه-م5بودجه02-050218', '69', 900000, 900000, 900000, 1, 9e5, 1, 0, 0, 0, 0, 1],
  ['3', 'اخزا999', 'اسنادخزانه-بی‌تاریخ', '69', 700000, 700000, 700000, 1, 7e5, 1, 0, 0, 0, 0, 1],
  ['5', 'اخزا612', 'اسنادخزانه-م6بودجه03-061201', '69', 700000, 700000, 700000, 1, 7e5, 1, 0, 0, 0, 0, 1],
  ['4', 'اراد12', 'مرابحه عام دولت4-ش.خ0411', '69', 950000, 951000, 950000, 10, 9.5e6, 2, 0, 0, 0, 0, 1]] } };
const bo = B.build(live, new Date(0)), b7 = bo.akhza.find((r) => r.sym === 'اخزا702');
ok(bo.akhza.length === 2 && bo.akhza[0].sym === 'اخزا612' && b7 && b7.days === 508, 'bonds: only bills with a readable, future maturity get a yield, nearest first (508 days to 1407/02/18)');
ok(Math.abs(b7.ytm - (Math.pow(1e6 / 601000, 365 / 508) - 1)) < 1e-6 && b7.ytmAsk < b7.ytm && b7.ytmBid > b7.ytm, 'bonds: yield at close, ask (lower) and bid (higher)');
ok(bo.other.length === 1 && bo.other[0].kind === 'مرابحه' && bo.other[0].ytm === undefined, 'bonds: coupon papers carry market figures only, no invented yield');

/* ---------- forecast.json from the published hub files ---------- */
const inputs = { desk: rd('hub/data/actiondesk.json'), deskStatus: rd('hub/data/desk-status.json'), am: rd('hub/data/ammim.json'), fc: rd('hub/data/fc-latest.json'),
  bt: rd('hub/data/fcledger/backtest.json'), all: rd('market/data/all.json'), defs: F.ammimDefs(),
  central: rd('hub/data/central.json'), monitor: rd('hub/data/model-monitor.json'), symta: rd('hub/data/symta.json') };
let out = F.build(Object.assign({ now: Date.now() }, inputs));
const to = out.src.ammim && out.src.ammim.dataTo;
const ymdMs = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100);
const NOW = to ? ymdMs(to) + 864e5 : Date.now();
out = F.build(Object.assign({ now: NOW }, inputs));
const cell = {}; out.cells.forEach((c) => { cell[c.fam + '|' + c.h + '|' + c.t] = c.st; });
const need = { up: 'T1', q: 'T2', hi: 'T3', bot: 'T4', tp: 'T5', dd: 'T6' };
let bad = 0, am = 0;
out.fc.concat(out.index).filter((r) => r.model !== 'FHS').forEach((r) => { am++; Object.keys(need).forEach((k) => { if (r[k] != null && cell[r.fam + '|' + r.h + '|' + need[k]] !== 'approved') bad++; }); if (NOW - ymdMs(r.d) > 7 * 864e5) bad++; });
ok(bad === 0, 'forecast: every AMMIM figure comes from an approved cell and is under a week old (' + am + ' rows)');
const today = Number(new Date(NOW + 3.5 * 36e5).toISOString().slice(0, 10).replace(/-/g, ''));
ok(out.fc.concat(out.index).filter((r) => r.model === 'FHS').every((r) => r.exp >= today && r.cov80 > 0 && r.p80[0] < r.p80[1]), 'forecast: FHS ranges only before they expire, with their tested coverage');
ok(out.fc.filter((r) => r.ev != null).every((r) => r.ev <= r.tp - (1 - r.tp) * 0.5 + 1e-9 && r.tgt > r.px && r.stop < r.px), 'forecast: model value is after cost, target above and stop below the price');
ok(out.orders.filter((o) => o.kind === 'buy').every((o) => o.entry && o.entry.lo <= o.entry.hi && o.exp && o.validation), 'forecast: every buy order carries an entry range, expected return and its validation');

/* ---------- Finance Hub central verdict: only a verdict that passed the hub's own gate becomes an order ---------- */
const HN = Date.UTC(2026, 11, 16, 9);
const cv = (st, tier, extra) => Object.assign({ sym: 'نماد' + st + tier, name: 'n', cls: 'stock', st, stFa: st, tier, act: 'wait', actFa: 'a', why: 'شرط', px: 100, dataState: 'fresh', validUntil: 20270101,
  lv: { buy: [95, 101], stop: 90, tp: [110, 120], rr: 2 }, bt: { hit: 0.55, n: 400, oos: { n: 120, pf: 1.4, avgR: 0.3 } }, conf: 70, xo: { ty: 'limit', ord: 100, fp: 0.7 } }, extra || {});
const cen = (at, by) => ({ stores: { 'hub.central.v1': { at, upd: 'U', by } } });
const hubBy = { 's:a': cv('ok', 'ok', { sym: 'الف' }), 's:b': cv('cond', 'wait', { sym: 'ب' }), 's:c': cv('ok', 'ok', { sym: 'ج', dataState: 'sample' }), 's:d': cv('ok', 'ok', { sym: 'د', validUntil: 20261201 }),
  'g:e': cv('ok', 'ok', { sym: 'طلا', cls: 'gold' }), 's:f': cv('rej', 'wait', { sym: 'و' }), 's:g': cv('ok', 'wait', { sym: 'ز' }), 'o:h': cv('cond', 'none', { sym: 'ح', cls: 'option' }) };
const hb = F.build({ now: HN, central: cen(HN - 36e5, hubBy) }).hub;
ok(hb && hb.ok.map((r) => r.sym).sort().join() === ['الف', 'طلا'].sort().join(), 'hub: only status ok, tier ok, fresh data and inside its validity date becomes an order (any asset class)');
ok(hb.cond.map((r) => r.sym).sort().join() === ['ب', 'ح'].sort().join() && hb.cnt.stock.ok === 4 && hb.cnt.stock.rej === 1 && hb.cnt.option.cond === 1, 'hub: conditional verdicts are listed apart and every status is counted per asset class');
ok(F.build({ now: HN, central: cen(HN - 4 * 864e5, hubBy) }).hub.ok.length === 0, 'hub: a central snapshot older than three days yields no order');
ok(out.hub && out.hub.ok.every((r) => r.st === 'ok' && r.data === 'fresh' && r.lv && r.lv.buy), 'hub: the published central file gives orders only from validated verdicts (' + (out.hub ? out.hub.ok.length + ' now, ' + out.hub.cond.length + ' conditional' : 'none') + ')');
ok(!out.health || (out.health.aucUp && typeof out.health.aucUp.recent === 'number'), 'hub: model health copied from the hub\'s own monitor');

/* ---------- pages in a stand-in browser ---------- */
function page(file, hash, data, api, ls) {
  const listeners = {};
  const w = {
    MK: { fa: (x) => String(x), num: (x) => String(x), pct: (x) => String(x), esc: (x) => String(x == null ? '' : x).replace(/[<>&"]/g, ''), tone: () => '', b: (x, c) => '<b>' + x + '</b>', toman: (x) => String(x), get: () => Promise.resolve(JSON.parse(JSON.stringify(data))) },
    MKJ: J, location: { hash }, addEventListener: () => {}, localStorage: ls || { getItem: () => null, setItem: () => {} }, document: { addEventListener: (t, f) => { listeners[t] = f; }, getElementById: () => null, activeElement: null, hidden: false },
    fetch: () => Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve(null) }),
    Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, setInterval: () => 0, isFinite, encodeURIComponent, decodeURIComponent
  };
  w.window = w; vm.createContext(w);
  if (file === 'bonds.js') vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', 'bondcore.js'), 'utf8'), w);
  if (file === 'forecast.js') vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', 'verdict.js'), 'utf8'), w);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', file), 'utf8'), w);
  return { w, el: { innerHTML: '', contains: () => true }, api, listeners };
}
const desk = out.src.desk || {}, dJ = J.jd(desk.dataThrough || ''), AFTER = J.sessions(out.cal);
if (dJ != null) {
  const buy = out.orders.find((o) => o.kind === 'buy');
  const mkApi = (jdate, open) => ({ asOf: () => ({ jdate, open }), bySym: () => null });
  const eve = (k) => { const g = J.toG(k); return Date.UTC(Math.floor(g / 1e4), Math.floor(g / 100) % 100 - 1, g % 100, 16, 30); };   // 20:00 Tehran of a day: the page's clock in this test
  const P = page('forecast.js', '#/fc', out, mkApi(J.toJ(dJ), true));
  P.w.MarketForecast._s.now = eve(dJ); P.w.MarketForecast.render(['fc'], P.el, P.api); await tick(40);
  ok(!buy || P.el.innerHTML.includes(buy.sym), 'page: on the desk\'s data day its buy orders are shown');
  const Q = page('forecast.js', '#/fc', out, mkApi(J.toJ(AFTER.next(AFTER.next(dJ))), true));
  Q.w.MarketForecast._s.tab = 'ord'; Q.w.MarketForecast.render(['fc'], Q.el, Q.api); await tick(40);
  ok(!buy || !Q.el.innerHTML.includes('>' + buy.sym + '<'), 'page: once the session the orders were for has passed, they are not shown');
  ok(Q.el.innerHTML.includes('گذشته است') && Q.el.innerHTML.includes(desk.dataThrough), 'page: when the orders have expired, one line says why and how far the data reaches');
  ok(!/data-fc="hub"/.test(Q.el.innerHTML) && !/Finance Hub: /.test(Q.el.innerHTML), 'page: no Finance Hub on/off key in the page head');
  const sh = Q.w.MarketForecast._sheets();
  ok(sh.length >= 7 && sh.every((s) => s[2].every((r) => r.length === s[1].length)), 'page: Excel sheets, every row as wide as its header');
  ['sig', 'q', 'fc', 'idx', 'more'].forEach((t) => { Q.w.MarketForecast._s.tab = t; Q.w.MarketForecast.render(['fc'], Q.el, Q.api); });
  await tick(40);
  ok(/بیشتر/.test(Q.el.innerHTML) && /اعتبار مدل‌ها/.test(Q.el.innerHTML), 'page: every tab draws');

  /* the signal tab: every valid signal in one place */
  const SP = page('forecast.js', '#/fc/sig', out, mkApi(J.toJ(dJ), true));
  SP.w.MarketForecast._s.now = eve(dJ); SP.w.MarketForecast.render(['fc', 'sig'], SP.el, SP.api); await tick(40);
  ok(SP.w.MarketForecast._s.tab === 'sig' && SP.el.innerHTML.includes('سیگنال‌ها'), 'signals: #/fc/sig opens the signal tab');
  ok(!buy || (SP.el.innerHTML.includes(buy.sym) && SP.el.innerHTML.includes('>خرید<')), 'signals: on the desk\'s data day its buys are listed as buy signals');
  ok(/چرا بعضی بخش‌ها امروز خالی‌اند/.test(SP.el.innerHTML) && /<details/.test(SP.el.innerHTML), 'signals: why a section is empty sits folded under one line, not as a banner');
}
{
  // a validated central verdict reaches the orders tab; a conditional one stays under «بیشتر»
  const fx = JSON.parse(JSON.stringify(out));
  fx.hub = F.build({ now: Date.now(), central: cen(Date.now() - 6e4, Object.assign({}, hubBy, { 's:d': cv('ok', 'ok', { sym: 'د', validUntil: 99991231 }) })) }).hub;
  fx.ta = { 'الف': { d: 20261215, sup: 96, res: 104, floor: 90, ceil: 120, ich: 1, net5: 5e9 } };
  const HP = page('forecast.js', '#/fc', fx, { asOf: () => null, bySym: () => null });
  HP.w.MarketForecast._s.tab = 'ord'; HP.w.MarketForecast.render(['fc'], HP.el, HP.api); await tick(40);
  ok(HP.el.innerHTML.includes('الف') && HP.el.innerHTML.includes('حکم مرکزی') && !HP.el.innerHTML.includes('>ب<'), 'page: a validated central verdict is an order; a conditional one is not');
  HP.w.MarketForecast._s.tab = 'more'; HP.w.MarketForecast._s.more = 'hub'; HP.w.MarketForecast.render(['fc'], HP.el, HP.api); await tick(40);
  ok(HP.el.innerHTML.includes('شرطی که هنوز برقرار نیست') && HP.el.innerHTML.includes('اختیار معامله') && (!fx.health || HP.el.innerHTML.includes('سلامت مدل')), 'page: «بیشتر» → central verdicts lists counts, conditional verdicts and model health');
  const hs = HP.w.MarketForecast._sheets();
  ok(hs[0][2].some((r) => r[0] === 'الف' && /حکم مرکزی/.test(r[2])) && hs.some((x) => x[0] === 'حکم مرکزی مشروط' && x[2].length === fx.hub.cond.length) && hs.every((x) => x[2].every((r) => r.length === x[1].length)), 'page: Excel carries the central orders and the conditional list');
  // an old choice to switch the central verdicts off (mk.fc.hub = 0) no longer hides them: the switch was removed
  const HQ = page('forecast.js', '#/fc', fx, { asOf: () => null, bySym: () => null }, { getItem: (k) => (k === 'mk.fc.hub' ? '0' : null), setItem: () => {}, removeItem: () => {} });
  HQ.w.MarketForecast._s.tab = 'ord'; HQ.w.MarketForecast.render(['fc'], HQ.el, HQ.api); await tick(40);
  ok(HQ.el.innerHTML.includes('الف') && HQ.el.innerHTML.includes('حکم مرکزی') && !/Finance Hub: /.test(HQ.el.innerHTML), 'page: central verdicts are always used, whatever was saved before');
}
{
  // option orders: only a strategy whose walk-forward record passed, only for the latest recorded session, every step spelled out
  const { update: ledUp } = await import('../../scripts/market/optledger.mjs');
  const mkC = (ins, t, K, bid, ask) => ({ ins, s: 'ضنمو' + ins, ua: 'U1', uaS: 'شستا', S: 1000, K, end: '20270120', days: 30, t, bid, ask, bq: 5, aq: 5, tr: 4, last: (bid + ask) / 2, size: 1000 });
  const OL = [mkC('c9', 'C', 900, 110, 115), mkC('c10', 'C', 1000, 40, 45), mkC('c11', 'C', 1100, 12, 15), mkC('p10', 'P', 1000, 30, 34)];
  OL[1].pair = OL[3]; OL[3].pair = OL[1];
  const led = ledUp(null, 20261216, OL, {});
  const pass = JSON.parse(JSON.stringify(led)); pass.stats.BullCallSpread = { n: 42, expiries: 4, mean: 0.031, hit: 0.62, posExp: 3, status: 'passed' };
  const opage = (L) => { const P = page('forecast.js', '#/fc', out, { asOf: () => null, bySym: () => null }); vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', 'optstrat.js'), 'utf8'), P.w);
    P.w.MK.get = (f) => Promise.resolve(JSON.parse(JSON.stringify(f === 'optledger.json' ? L : out))); P.w.MarketForecast._s.now = Date.UTC(2026, 11, 16, 16, 30); return P; };
  let OP = opage(pass); OP.w.MarketForecast._s.tab = 'ord'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  const h = OP.el.innerHTML, bc = pass.open.find((e) => e.k === 'BullCallSpread');
  ok(h.includes('اسپرد صعودی با اختیار خرید · شستا') && h.includes('بخرید') && h.includes('بفروشید') && h.includes(bc.s[0]) && h.includes(bc.s[1]) && h.includes(String(bc.o[0][2])) && h.includes(String(bc.o[1][2])),
    'option order: the strategy, which contract to buy and which to sell, each at its limit price');
  ok(h.includes('اولین جلسهٔ معاملاتی بعد از') && h.includes('سررسید') && h.includes('بیشترین زیان') && h.includes('۴۲'.replace('۴۲', '42')) && !h.includes('خرید اختیار خرید ·'),
    'option order: when, until when, the maximum loss and its record; strategies still under test give no order');
  const stale = JSON.parse(JSON.stringify(pass)); stale.asOf = 20261217;
  OP = opage(stale); OP.w.MarketForecast._s.tab = 'ord'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  ok(!OP.el.innerHTML.includes('اسپرد صعودی با اختیار خرید ·'), 'option order: an entry from an earlier session is not shown');
  OP = opage(led); OP.w.MarketForecast._s.tab = 'more'; OP.w.MarketForecast._s.more = 'opt'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  ok(OP.el.innerHTML.includes('در حال آزمون') && OP.el.innerHTML.includes('از 30') && OP.el.innerHTML.includes('کانورژن'), '«بیشتر» → options: each strategy\'s record against the 30-position, 3-expiry bar');
  // a beginner reads each order in plain words; rows that differ only in strike are one card with the others listed under it
  const cc = JSON.parse(JSON.stringify(led)); cc.stats.CoveredCall = { n: 2747, expiries: 300, mean: 0.128, hit: 0.67, posExp: 208, status: 'passed' };
  const nCC = cc.open.filter((e) => e.k === 'CoveredCall').length;
  OP = opage(cc); OP.w.MarketForecast._s.tab = 'sig'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  const hc = OP.el.innerHTML;
  ok(nCC > 1 && hc.includes('به زبان ساده') && hc.includes('از شما خریده می‌شود') && hc.includes('اگر کمتر باشد') && hc.includes('یکی را انتخاب کنید') && hc.includes('اختیار معامله را نمی‌شناسید') &&
    (hc.match(/class="fcpanel optord"/g) || []).length === 1, 'option order: covered call in plain words, the two cases at expiry, one card for one underlying and expiry');
  // every leg in one table: side, symbol, how many for one unit, the limit price and the money; then the net per unit and the queue
  ok(hc.includes('قیمت سفارش محدود') && /<b class="good">خرید<\/b>/.test(hc) && /<b class="crit">فروش<\/b>/.test(hc) && hc.includes('قرارداد <span class="dim">') && hc.includes('سهم پایه') &&
    hc.includes('پرداخت') && hc.includes('دریافت') && hc.includes('برای هر واحد، با کارمزد') && hc.includes('واحد بود'), 'option order: a table of the legs with side, count, limit price and money, the net per unit and the queue size');
  // the order is for the first session after the recorded one only
  const opAt = (L, a) => { const P = opage(L); P.api.asOf = () => a; return P; };
  for (const [a, want, why] of [[{ jdate: '1405/09/28', open: true }, true, 'during the next session'], [{ jdate: '1405/09/28', open: false }, false, 'after the next session closed'], [{ jdate: '1405/09/29', open: true }, false, 'a later session'], [{ jdate: '1405/09/25', open: false }, true, 'the evening of the recorded session']]) {
    OP = opAt(cc, a); OP.w.MarketForecast._s.tab = 'sig'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
    ok(OP.el.innerHTML.includes('class="fcpanel optord"') === want, 'option order ' + (want ? 'shown' : 'not shown') + ' ' + why);
  }
  const ending = JSON.parse(JSON.stringify(cc)); ending.open.forEach((e) => { e.end = '20261219'; });
  OP = opAt(ending, { jdate: '1405/09/25', open: false }); OP.w.MarketForecast._s.tab = 'sig'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  ok(!OP.el.innerHTML.includes('class="fcpanel optord"'), 'option order: a contract that expires by the entry session is not an order');
  // a strategy that passed only the historical test on past TSETMC prices (scripts/market/optback.mjs) still gives the day's order
  const { combine, summary } = await import('../../scripts/market/optledger.mjs');
  const hist = JSON.parse(JSON.stringify(led));
  hist.back = { from: 20250601, to: 20261216, spread: 0.06, contracts: 900, expired: 800, rules: { minN: 30, minExp: 6 },
    stats: { BullCallSpread: { n: 55, expiries: 9, mean: 0.024, hit: 0.58, posExp: 7, status: 'passed', verdict: 'passed', stress: { n: 55, mean: 0.008 }, halves: [0.02, 0.03] } } };
  hist.stats = combine(summary(hist.settled), hist.back);
  OP = opage(hist); OP.w.MarketForecast._s.tab = 'ord'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  ok(OP.el.innerHTML.includes('اسپرد صعودی با اختیار خرید · شستا') && OP.el.innerHTML.includes('قیمت‌های گذشتهٔ TSETMC') && OP.el.innerHTML.includes('55'), 'option order from the historical test: its record and source are shown');
  OP = opage(hist); OP.w.MarketForecast._s.tab = 'more'; OP.w.MarketForecast._s.more = 'opt'; OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40); OP.w.MarketForecast.render(['fc'], OP.el, OP.api); await tick(40);
  ok(OP.el.innerHTML.includes('آزمون تاریخی') && OP.el.innerHTML.includes('از 6') && OP.el.innerHTML.includes('قبول؛ دستور می‌دهد'), '«بیشتر» → options: the historical verdict beside the forward record');
}
const BP = page('bonds.js', '#/bond', bo, null);
BP.w.MarketBonds.render(['bond'], BP.el); await tick(40);
ok(BP.el.innerHTML.includes('اخزا702') && BP.el.innerHTML.includes('1407/02/18') && BP.el.innerHTML.includes('<svg'), 'bonds page: the bill, its maturity and the yield curve');
ok(BP.w.MarketBonds._sheets()[0][2][0][6] === bo.akhza[0].ytm, 'bonds page: the Excel sheet carries the yield');

/* ---------- bonds: the page reads TSETMC itself, and the yield history of every bill ---------- */
{
  const BC = (await import('node:module')).createRequire(import.meta.url)(path.join(ROOT, 'market', 'bondcore.js'));
  const dl = { closingPriceDaily: [
    { dEven: 20261216, pClosing: 601000, priceMax: 602000, zTotTran: 5 },
    { dEven: 20261215, pClosing: 600000, priceMax: 0, zTotTran: 0 },          // no trade that day: dropped
    { dEven: 20261116, pClosing: 580000, priceMax: 581000, zTotTran: 3 },
    { dEven: 20280601, pClosing: 990000, priceMax: 990000, zTotTran: 1 }] };   // after maturity: dropped
  const h = BC.history(dl, '1407/02/18');
  ok(h.length === 2 && h[0][0] === 20261116 && h[1][0] === 20261216, 'bond history: only days the bill traded, before maturity, oldest first');
  const d0 = J.jd('1407/02/18') - J.gd(20261116);
  ok(Math.abs(h[0][2] - (Math.pow(1e6 / 580000, 365 / d0) - 1)) < 1e-5, 'bond history: each day\'s yield uses that day\'s close and days left');
  const med = BC.medianSeries({ a: [[20261216, 1, 0.30]], b: [[20261216, 1, 0.32]], c: [[20261216, 1, 0.40], [20261215, 1, 0.5]] }, 3);
  ok(med.length === 1 && med[0][0] === 20261216 && Math.abs(med[0][1] - 0.32) < 1e-9 && med[0][2] === 3, 'bond history: median per day, only days with at least three bills');
  const S = [[20260901, 0.2], [20261110, 0.25], [20261116, 0.26], [20261216, 0.3]];
  ok(BC.ago(S, 30)[0] === 20261116 && BC.ago(S, 7) === null && BC.ago(S, 3650) === null && BC.ago(S, 60) === null && BC.ago(S, 100)[0] === 20260901, 'bond history: the point a given time back, only if one is near enough');
  const ov = { marketOverview: { marketActivityDEven: 20261216, marketActivityHEven: 122959, marketStateTitle: 'بسته' } };
  const mw = { marketwatch: [{ insCode: '1', lva: 'اخزا702', lvc: 'اسنادخزانه-م5بودجه04-070218', csv: '69', pdv: 600000, pcl: 601000, py: 600500, qtj: 100, qtc: 82e6, ztt: 5, blDs: [{ pmd: 600000, qmd: 10, pmo: 602000, qmo: 10 }], hEven: 1 }] };
  const live2 = BC.fromTse(ov, mw, new Date(0));
  ok(live2.session.date === 20261216 && /همین دستگاه/.test(live2.src) && live2.akhza.length === 1 && live2.akhza[0].sym === 'اخزا702' && live2.akhza[0].ins === '1', 'bonds: the page builds the table from TSETMC\'s own answer');
  const tse = (p) => /GetClosingPriceDailyList\/1\//.test(p) ? Promise.resolve(dl) : /GetMarketOverview/.test(p) ? Promise.resolve(ov) : /GetMarketWatch/.test(p) ? Promise.resolve(mw) : Promise.reject(new Error('x'));
  const HP2 = page('bonds.js', '#/bond', bo, { tse });
  HP2.w.MarketBonds._s.tab = 'hist';
  HP2.w.MarketBonds.render(['bond', 'hist'], HP2.el, HP2.api); await tick(60);
  HP2.w.MarketBonds.render(['bond', 'hist'], HP2.el, HP2.api); await tick(400);
  ok(/روند بازده/.test(HP2.el.innerHTML) && /همین دستگاه/.test(HP2.el.innerHTML) && /data-bh="1"/.test(HP2.el.innerHTML), 'bonds page: TSETMC read on the device wins, and «روند بازده» lists each bill\'s history');
  HP2.listeners.click({ target: { closest: (sel) => (sel === '[data-bh]' ? { getAttribute: () => '1' } : null) } });
  ok(/<svg/.test(HP2.el.innerHTML) && /بازده تا سررسید در هر روز معامله/.test(HP2.el.innerHTML), 'bonds page: pressing «نمودار» draws that bill\'s own yield line');
  const hsh = HP2.w.MarketBonds._sheets();
  ok(hsh.some((x) => x[0] === 'روند بازده (هر ورقه)' && x[2].length === 2) && hsh.every((x) => x[2].every((r) => r.length === x[1].length)), 'bonds page: the Excel file carries every bill\'s daily yield');
  const NP = page('bonds.js', '#/bond', null, { tse: () => Promise.reject(new Error('HTTP 403')) });
  NP.w.MK.get = () => Promise.reject(new Error('404'));
  NP.w.MarketBonds.render(['bond'], NP.el, NP.api); await tick(60);
  ok(/TSETMC/.test(NP.el.innerHTML) && /VPN/.test(NP.el.innerHTML) && /دوباره بخوان/.test(NP.el.innerHTML), 'bonds page: with neither TSETMC nor the file, it says why and offers to read again');
}

/* ---------- options: yield locked by a conversion, next to the nearest treasury bill ---------- */
{
  const OP = page('options.js', '#/opt/conv', bo, null);
  const put = { t: 'P', ins: 'p1', s: 'طهرم1', ask: 400, aq: 5 };
  const call = { t: 'C', ins: 'c1', s: 'ضهرم1', uaS: 'اهرم', bid: 500, bq: 3, S: 10000, K: 10000, days: 100, pair: put };
  const nobid = { t: 'C', ins: 'c2', s: 'ضهرم2', bid: 0, bq: 0, S: 10000, K: 11000, days: 100, pair: { t: 'P', ask: 900, aq: 1 } };
  OP.w.MarketOptions._t.setO({ L: [call, put, nobid], U: { u1: {} }, at: new Date(), rImp: { n: 0 } }, bo.akhza);
  const R = OP.w.MarketOptions._t.convRows();
  const yr = Math.pow(10000 / 9900, 365 / 100) - 1, bill = bo.akhza.filter((r) => r.ytmAsk != null).sort((a, b) => Math.abs(a.days - 100) - Math.abs(b.days - 100))[0];
  ok(R.length === 1 && Math.abs(R[0].cost - 9900) < 1e-9 && Math.abs(R[0].ret - (10000 / 9900 - 1)) < 1e-12 && Math.abs(R[0].yr - yr) < 1e-12, 'conversion: cost, return to expiry and compound annual yield; a pair without a buyer is left out');
  ok(R[0].q === 3 && R[0].bill && R[0].bill.sym === bill.sym && Math.abs(R[0].gap - (yr - bill.ytmAsk)) < 1e-12, 'conversion: tradable size and the gap to the nearest bill that has a seller');
  OP.w.MarketOptions.render(['opt', 'conv'], OP.el, { tse: () => new Promise(() => {}) }); await tick(40);
  ok(OP.el.innerHTML.includes('بازده قفل‌شده با کانورژن') && OP.el.innerHTML.includes('ضهرم1') && OP.el.innerHTML.includes(bill.sym), 'conversion page: the pair and its bill are drawn');
}

/* ---------- a tap on an asset opens its chart and plain explanation (market/forecast.js, scripts/market/fchist.mjs) ---------- */
{
  const FH = await import(path.join(ROOT, 'scripts', 'market', 'fchist.mjs'));
  // a fund with a 2:1 split on its third row: the history is back-adjusted like the models read it
  const store = { series: { geram18: { rows: [[20261213, 0, 0, 0, 100], [20261214, 0, 0, 0, 102], [20261215, 0, 0, 0, 104]] },
    'f:صندوق': { rows: [[20261213, 200, 200, 200, 200, 200, 1, 1], [20261214, 210, 210, 210, 210, 200, 1, 1], [20261215, 106, 106, 106, 106, 105, 1, 1]] } }, funds: { 'صندوق': { ins: '111' } } };
  const fcIn = { fc: [{ key: 'g:geram18', fam: 'gold', sym: 'طلای ۱۸ عیار', h: 5, d: 20261215, px: 104, s: 0.03, q: [100, 105, 110], tgt: 107, stop: 102, tp: 0.6, tp0: 0.4, ev: 0.2 },
    { key: 's:صندوق', fam: 'eqfund', sym: 'صندوق', h: 5, d: 20261215, px: 106, s: 0.02, hi: 110, lo: 103 }], orders: [{ kind: 'buy', sym: 'نبود', ins: '9' }], index: [{ key: 'i:tedpix', model: 'FHS' }] };
  const fh = FH.build(fcIn, store, null, Date.UTC(2026, 11, 17));
  ok(fh.s['g:geram18'].c.join() === '100,102,104' && fh.s['s:صندوق'].ins === '111', 'chart history: TGJU series as stored, a fund with its TSETMC code');
  ok(fh.s['s:صندوق'].c.join() === '100,105,106', 'chart history: a fund\'s rows are split-adjusted as the models read them');
  ok(fh.miss.includes('s:نبود') && fh.miss.includes('i:tot') && !fh.s['s:نبود'], 'chart history: an asset with no stored history is listed as missing, not made up');
  const data = { 'forecast.json': Object.assign(JSON.parse(JSON.stringify(out)), { fc: fcIn.fc, ta: { 'صندوق': { d: 20261215, sup: 101, res: 111 } } }), 'fchist.json': fh };
  const CP = page('forecast.js', '#/fc', data['forecast.json'], { asOf: () => null, bySym: () => null });
  CP.w.MK.get = (f) => (data[f] ? Promise.resolve(JSON.parse(JSON.stringify(data[f]))) : Promise.reject(new Error('404')));   // like the page's own reader: a missing file is a refusal
  const asked = [];
  CP.w.fetch = (u) => { asked.push(u); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ closingPriceDaily: [{ dEven: 20261213, pClosing: 200, priceYesterday: 200 }, { dEven: 20261214, pClosing: 210, priceYesterday: 200 }, { dEven: 20261215, pClosing: 106, priceYesterday: 105 }, { dEven: 20261216, pClosing: 108, priceYesterday: 106 }] }) }); };
  const FS = CP.w.MarketForecast._s; FS.tab = 'fc'; FS.fam = 'gold'; FS.h = 5;
  CP.w.MarketForecast.render(['fc'], CP.el, CP.api); await tick(40);
  ok(/class="clk" data-fc="open"/.test(CP.el.innerHTML) && CP.el.innerHTML.includes('نمودار و توضیح'), 'chart: every asset row opens with a tap');
  FS.open['fg:geram18|5|'] = true; CP.w.MarketForecast.render(['fc'], CP.el, CP.api); await tick(60);
  let h = CP.el.innerHTML;
  ok(/<svg class="fcchart"/.test(h) && /class="hist"/.test(h) && /class="fan /.test(h) && /class="ln tg"/.test(h) && /class="ln sl"/.test(h), 'chart: history line, forecast band, target and stop drawn');
  ok(h.includes('با احتمال ۸۰٪ بین <b>100</b> و <b>110</b>') && h.includes('احتمال رسیدن به هدف <b>107</b> پیش از حد ضرر <b>102</b>'), 'chart: the forecast is explained in plain sentences with the row\'s own numbers');
  FS.fam = 'eqfund'; FS.open['fs:صندوق|5|'] = true; CP.w.MarketForecast.render(['fc'], CP.el, CP.api); await tick(60);
  CP.w.MarketForecast.render(['fc'], CP.el, CP.api); h = CP.el.innerHTML;
  ok(asked.some((u) => u === 'https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList/111/0'), 'chart: a fund\'s newest rows are read from TSETMC by its code');
  ok(/class="real"/.test(h) && h.includes('همین حالا از TSETMC') && h.includes('href="#/sym/111"') && /class="ln ta"/.test(h), 'chart: the sessions after the forecast\'s base date are drawn as what really happened, with a link to the symbol page and the technical levels');
}

/* ---------- the Excel file itself (market/xlsx.js with the bundled ExcelJS) ---------- */
const X = require(path.join(ROOT, 'market', 'vendor', 'exceljs.min.js'));
const xw = { document: {}, Promise, JSON, Math, Object, Array, String, Number, Date, setTimeout }; xw.window = xw; vm.createContext(xw);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', 'xlsx.js'), 'utf8'), xw);
// arrays made inside the stand-in are copied out first: ExcelJS tells a row by `instanceof Array`, which is per realm
const buf = await xw.MKX.book(X, JSON.parse(JSON.stringify(BP.w.MarketBonds._sheets())), [['منبع', 'TSETMC']]).xlsx.writeBuffer();
const wb2 = new X.Workbook(); await wb2.xlsx.load(buf);
const ws = wb2.getWorksheet('اخزا');
ok(ws && ws.getCell('A2').value === 'اخزا612' && ws.views[0].rightToLeft === true && wb2.getWorksheet('منبع'), 'excel: a right-to-left workbook that opens again with its rows');
// the top bar: a file built mid-session says open; it is open only on that day inside the session hours (Tehran)
{
  const src = fs.readFileSync(path.join(ROOT, 'market', 'app.js'), 'utf8'), m = /function openNow\(a, t\) \{[\s\S]*?\n  \}/.exec(src);
  const openNow = new Function(m[0] + '; return openNow;')();
  const A = { open: true, date: 20261216 }, at = (iso) => Date.parse(iso);
  ok(openNow(A, at('2026-12-16T07:00:00Z')) === true, 'top bar: Wednesday 10:30 Tehran, file of the day → open');
  ok(openNow(A, at('2026-12-17T15:30:00Z')) === false, 'top bar: Thursday 19:00 Tehran with Wednesday\'s file → closed');
  ok(openNow(A, at('2026-12-16T10:00:00Z')) === false, 'top bar: Wednesday 13:30 Tehran → closed');
  ok(openNow({ open: false, date: 20261216 }, at('2026-12-16T07:00:00Z')) === false, 'top bar: TSETMC said closed → closed');
}

/* ---------- signal tab: the time exits of earlier buy lists ---------- */
{
  const now = new Date(Date.now() + 3.5 * 36e5), tg = now.getUTCFullYear() * 1e4 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate(), T = J.gd(tg);
  // a list dated so its entry session is three sessions before today → still held (10-session rule); one 40 days back → already sold
  let D = T; for (let k = 0; k < 4; k++) { D -= 1; while (!J.trading(D)) D -= 1; }
  const data = { v: 1, src: {}, orders: [], queue: { bq: [], sq: [] }, fc: [], index: [], cells: [], models: [], noSig: [], log: [], fam: {},
    opens: [{ date: J.toJ(D), sym: 'نگه', horizon: 10, exp: 0.04 }, { date: J.toJ(T - 40), sym: 'قدیمی', horizon: 10, exp: 0.04 }] };
  const X = page('forecast.js', '#/fc/sig', data, { asOf: () => null, bySym: () => null });
  X.w.MarketForecast.render(['fc', 'sig'], X.el, X.api); await tick(40);
  ok(X.el.innerHTML.includes('نگه') && X.el.innerHTML.includes('>فروش<'), 'signals: a position an earlier buy list opened is listed with its sell session');
  ok(!X.el.innerHTML.includes('قدیمی'), 'signals: a position whose sell session has passed is not listed');
  let E = J.nextTrading(D); for (let k = 0; k < 10; k++) E = J.nextTrading(E);
  ok(X.el.innerHTML.includes(J.toJ(E)), 'signals: the sell session is the tenth session after the entry session');
  const sh = X.w.MarketForecast._sheets().filter(Boolean), xs = sh.find((q) => q[0] === 'فروش (موعد خروج)');
  ok(xs && xs[2].length === 1 && xs[2][0][0] === 'نگه' && xs[2][0][3] === J.toJ(E), 'signals: the Excel file carries the sell sheet');
}
console.log(n + ' checks passed');
