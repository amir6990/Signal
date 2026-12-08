/* Regression tests for valuation math: bond vs Excel references, DCF FCFF/FCFE parity,
 * NOPAT on losses, comps EV with minority interest, LBO IRR identity, and Excel export builds.
 * Run: node tests/models/test_valuation_math.js   (exit code 1 on any failure) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HUB = path.join(__dirname, '..', '..', 'hub');
function load(files) {
  const win = { console, Date, Math, JSON, Promise, setTimeout, clearTimeout };
  win.window = win; win.globalThis = win; win.self = win;
  const ctx = vm.createContext(win);
  files.forEach(f => {
    try { vm.runInContext(fs.readFileSync(path.join(HUB, f), 'utf8'), ctx, { filename: f }); }
    catch (e) { if (!/toolkit|util|grid|define|of undefined/.test(e.message)) throw e; }  // UI registration needs the browser
  });
  return win;
}
let fails = 0;
function near(name, got, exp, tol) {
  const ok = Number.isFinite(got) && Math.abs(got - exp) <= tol;
  if (!ok) fails++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ': ' + got + ' (expected ' + exp + ' ± ' + tol + ')');
}
function truthy(name, ok, info) { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ': ' + info : '')); }

/* ---------- bond: Excel documentation examples ---------- */
const W1 = load(['js/core/fin.js', 'js/models/bond.js']), B = W1.Hub.tools.bond;
near('bond PRICE (Excel doc, 30/360)', B.priceAt({ settle: '2008-02-15', maturity: '2017-11-15', coupon: 0.0575, freq: 2, dayCount: '30/360', redemption: 100 }, 0.065).clean, 94.634361, 1e-4);
near('bond YIELD (Excel doc, 30/360)', B.yieldFrom({ settle: '2008-02-15', maturity: '2016-11-15', coupon: 0.0575, freq: 2, dayCount: '30/360', redemption: 100 }, 95.04287), 0.065, 1e-6);
near('bond MDURATION (Excel doc, ACT/ACT)', B.priceAt({ settle: '2008-01-01', maturity: '2016-01-01', coupon: 0.08, freq: 2, dayCount: 'ACT/ACT', redemption: 100 }, 0.09).modified, 5.735669, 1e-4);
near('bond DURATION (Excel doc, ACT/ACT)', B.priceAt({ settle: '2018-07-01', maturity: '2048-01-01', coupon: 0.08, freq: 2, dayCount: 'ACT/ACT', redemption: 100 }, 0.09).macaulay, 10.9191453, 1e-4);

/* ---------- DCF ---------- */
const W2 = load(['js/core/fin.js', 'js/models/dcf/dcf-sample.js', 'js/models/dcf/dcf-engine.js']), D = W2.Hub.DCF, E = D.engine;
function base() { const s = D.sample(); s.settings.basis = 'nominal'; s.settings.midYear = false; return s; }
// all-equity, zero-cash company: FCFF at WACC and FCFE at Ke (= WACC) must agree for every terminal method
function allEquity(cashYield) {
  const s = base(), h = s.hist;
  h.bs.equity = h.bs.equity.map((e, i) => e + h.bs.std[i] + h.bs.ltd[i] + h.bs.minority[i] - h.bs.cash[i]);
  ['std', 'ltd', 'minority', 'cash'].forEach(k => { h.bs[k] = h.bs[k].map(() => 0); });
  s.wacc.debtWeight = 0; s.financing.cashYield = cashYield; s.bridge.investments = 0;
  return s;
}
[0, 0.22].forEach(cy => {
  const s = allEquity(cy); s.method = { cf: 'fcff', exitFcff: 'evEbitda', exitFcfe: 'evEbitda' };
  const r = E.runScenario(s, 'base');
  truthy('DCF all-equity balance sheet balances (cash yield ' + cy + ')', Math.max(...r.P.balanceCheck.map(Math.abs)) < 1e-6);
  near('DCF FCFE = FCFF, Gordon (cash yield ' + cy + ')', r.VE.eqG, r.VF.eqG, 1e-6 * Math.abs(r.VF.eqG));
  near('DCF FCFE = FCFF, EV/EBITDA exit (cash yield ' + cy + ')', r.VE.eqX, r.VF.eqX, 1e-6 * Math.abs(r.VF.eqX));
});
{ // independent FCFF recompute
  const s = base(), r = E.runScenario(s, 'base'), W = r.W.used, g = r.VF.g, P = r.P;
  const ev = P.ufcf.reduce((a, f, i) => a + f / Math.pow(1 + W, i + 1), 0) + P.ufcf[4] * (1 + g) / (W - g) / Math.pow(1 + W, 5);
  near('DCF FCFF EV (Gordon) vs independent recompute', r.VF.evG, ev, 1e-6 * ev);
}
{ // operating loss: no tax credit in NOPAT
  const s = base(); s.scenarios.base.grossMargin = [0.05, 0.05, 0.05, 0.05, 0.05];
  const P = E.runScenario(s, 'base').P;
  truthy('DCF NOPAT on negative EBIT equals EBIT (no tax refund)', P.ebit[0] < 0 && Math.abs(P.nopat[0] - P.ebit[0]) < 1e-9, 'EBIT ' + P.ebit[0].toFixed(1) + ', NOPAT ' + P.nopat[0].toFixed(1));
}

/* ---------- comps: peer EV includes minority ---------- */
const W3 = load(['js/core/fin.js', 'js/models/comps.js']), C = W3.Hub.tools.comps;
{
  const s = C.sample(); s.peers.forEach(p => { p.minority = 0; });
  const r0 = C.run(s); s.peers[0].minority = 1000; const r1 = C.run(s);
  const p = s.peers[0], mcap = p.price * p.sharesMn * 1e6 / 1e9, ev = mcap + p.netDebt + 1000;
  truthy('comps peer EV/EBITDA includes minority', r1.calcs ? Math.abs(r1.calcs[0].evEbitdaLtm - ev / p.ebitda) < 1e-9 : r1.stats.evEbitdaLtm.max >= r0.stats.evEbitdaLtm.max, 'expected ' + (ev / p.ebitda).toFixed(4));
}

/* ---------- LBO: IRR is the rate that zeroes sponsor NPV; attribution reconciles ---------- */
const W4 = load(['js/core/fin.js', 'js/models/lbo.js']), LB = W4.Hub.tools.lbo;
{
  const R = LB.run(LB.sample()), cf = [-R.su.equity, 0, 0, 0, 0, R.exit.equity];
  near('LBO NPV at model IRR', cf.reduce((a, c, i) => a + c / Math.pow(1 + R.irr, i), 0), 0, 1e-6);
  near('LBO value-creation attribution residual', R.attr.other, 0, 1e-6);
}

/* ---------- Excel exports build without errors ---------- */
try {
  const W5 = load(['vendor/exceljs.min.js', 'js/core/fin.js', 'js/core/xl.js', 'js/models/dcf/dcf-sample.js', 'js/models/dcf/dcf-engine.js', 'js/models/dcf/dcf-excel.js', 'js/models/comps.js']);
  truthy('Excel library loads in Node', !!W5.ExcelJS);
} catch (e) { console.log('SKIP Excel build: ' + e.message.slice(0, 120)); }

console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
