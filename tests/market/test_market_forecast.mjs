// «دیده‌بان بازار» forecast and bonds sections: scripts/market/forecast.mjs, scripts/market/bonds.mjs, market/jcal.js,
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
    MKJ: J, location: { hash }, addEventListener: () => {}, localStorage: ls || { getItem: () => null, setItem: () => {} }, document: { addEventListener: (t, f) => { listeners[t] = f; }, activeElement: null, hidden: false },
    fetch: () => Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve(null) }),
    Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, setInterval: () => 0, isFinite, encodeURIComponent, decodeURIComponent
  };
  w.window = w; vm.createContext(w); vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', file), 'utf8'), w);
  return { w, el: { innerHTML: '', contains: () => true }, api, listeners };
}
const desk = out.src.desk || {}, dJ = J.jd(desk.dataThrough || '');
if (dJ != null) {
  const buy = out.orders.find((o) => o.kind === 'buy');
  const mkApi = (jdate, open) => ({ asOf: () => ({ jdate, open }), bySym: () => null });
  const P = page('forecast.js', '#/fc', out, mkApi(J.toJ(dJ), true));
  P.w.MarketForecast.render(['fc'], P.el, P.api); await tick(40);
  ok(!buy || P.el.innerHTML.includes(buy.sym), 'page: on the desk\'s data day its buy orders are shown');
  const Q = page('forecast.js', '#/fc', out, mkApi(J.toJ(J.nextTrading(J.nextTrading(dJ))), true));
  Q.w.MarketForecast.render(['fc'], Q.el, Q.api); await tick(40);
  ok(!buy || !Q.el.innerHTML.includes('>' + buy.sym + '<'), 'page: once the session the orders were for has passed, they are not shown');
  const sh = Q.w.MarketForecast._sheets();
  ok(sh.length >= 7 && sh.every((s) => s[2].every((r) => r.length === s[1].length)), 'page: Excel sheets, every row as wide as its header');
  ['q', 'fc', 'idx', 'more'].forEach((t) => { Q.w.MarketForecast._s.tab = t; Q.w.MarketForecast.render(['fc'], Q.el, Q.api); });
  await tick(40);
  ok(/بیشتر/.test(Q.el.innerHTML) && /اعتبار مدل‌ها/.test(Q.el.innerHTML), 'page: every tab draws');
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
  ok(HP.el.innerHTML.includes('شرطی که هنوز برقرار نیست') && HP.el.innerHTML.includes('اختیار معامله') && (!fx.health || HP.el.innerHTML.includes('سلامت مدل')), 'page: «بیشتر» → Finance Hub lists counts, conditional verdicts and model health');
  const hs = HP.w.MarketForecast._sheets();
  ok(hs[0][2].some((r) => r[0] === 'الف' && /Finance Hub/.test(r[2])) && hs.some((x) => x[0] === 'Finance Hub مشروط' && x[2].length === fx.hub.cond.length) && hs.every((x) => x[2].every((r) => r.length === x[1].length)), 'page: Excel carries the hub orders and the conditional list');
  // the Finance Hub link can be switched off from the page head, and the choice is kept on the device
  const saved = {};
  HP.w.localStorage = { getItem: (k) => (k in saved ? saved[k] : null), setItem: (k, v) => { saved[k] = String(v); } };
  HP.w.MarketForecast._s.tab = 'ord'; HP.w.MarketForecast.render(['fc'], HP.el, HP.api); await tick(40);
  ok(/data-fc="hub"[^>]*aria-pressed="true"/.test(HP.el.innerHTML) && HP.w.MarketForecast._hub() === true, 'page: the Finance Hub key is on by default');
  HP.listeners.click({ target: { closest: (sel) => (sel === '[data-fc="hub"]' ? {} : null) } });
  ok(HP.w.MarketForecast._hub() === false && saved['mk.fc.hub'] === '0', 'page: pressing the key switches Finance Hub off and keeps the choice');
  ok(!HP.el.innerHTML.includes('حکم مرکزی') && !HP.el.innerHTML.includes('سطوح تکنیکال') && /Finance Hub: خاموش/.test(HP.el.innerHTML), 'page: with Finance Hub off, no central verdict is an order');
  HP.w.MarketForecast._s.tab = 'more'; HP.w.MarketForecast._s.more = 'hub'; HP.w.MarketForecast.render(['fc'], HP.el, HP.api); await tick(40);
  ok(HP.el.innerHTML.includes('خاموش است') && !HP.el.innerHTML.includes('شرطی که هنوز برقرار نیست') && !HP.el.innerHTML.includes('سلامت مدل'), 'page: with Finance Hub off, «بیشتر» shows none of its data');
  const hs0 = HP.w.MarketForecast._sheets();
  ok(!hs0.some((x) => x[0] === 'Finance Hub مشروط') && !hs0[0][2].some((r) => /Finance Hub/.test(r[2])) && hs0.every((x) => x[2].every((r) => r.length === x[1].length)), 'page: with Finance Hub off, the Excel file has no hub order or sheet');
  const HQ = page('forecast.js', '#/fc', fx, { asOf: () => null, bySym: () => null }, { getItem: (k) => (k === 'mk.fc.hub' ? '0' : null), setItem: () => {} });
  HQ.w.MarketForecast._s.tab = 'ord'; HQ.w.MarketForecast.render(['fc'], HQ.el, HQ.api); await tick(40);
  ok(HQ.w.MarketForecast._hub() === false && !HQ.el.innerHTML.includes('حکم مرکزی'), 'page: a page opened later keeps Finance Hub off');
}
const BP = page('bonds.js', '#/bond', bo, null);
BP.w.MarketBonds.render(['bond'], BP.el); await tick(40);
ok(BP.el.innerHTML.includes('اخزا702') && BP.el.innerHTML.includes('1407/02/18') && BP.el.innerHTML.includes('<svg'), 'bonds page: the bill, its maturity and the yield curve');
ok(BP.w.MarketBonds._sheets()[0][2][0][6] === bo.akhza[0].ytm, 'bonds page: the Excel sheet carries the yield');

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

/* ---------- the Excel file itself (market/xlsx.js with the bundled ExcelJS) ---------- */
const X = require(path.join(ROOT, 'market', 'vendor', 'exceljs.min.js'));
const xw = { document: {}, Promise, JSON, Math, Object, Array, String, Number, Date, setTimeout }; xw.window = xw; vm.createContext(xw);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'market', 'xlsx.js'), 'utf8'), xw);
// arrays made inside the stand-in are copied out first: ExcelJS tells a row by `instanceof Array`, which is per realm
const buf = await xw.MKX.book(X, JSON.parse(JSON.stringify(BP.w.MarketBonds._sheets())), [['منبع', 'TSETMC']]).xlsx.writeBuffer();
const wb2 = new X.Workbook(); await wb2.xlsx.load(buf);
const ws = wb2.getWorksheet('اخزا');
ok(ws && ws.getCell('A2').value === 'اخزا612' && ws.views[0].rightToLeft === true && wb2.getWorksheet('منبع'), 'excel: a right-to-left workbook that opens again with its rows');
console.log(n + ' checks passed');
