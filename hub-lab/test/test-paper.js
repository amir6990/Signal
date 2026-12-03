'use strict';
const fs = require('fs'), os = require('os'), path = require('path'); process.env.LAB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-')); const lab = require('../lab'), P = require('../paper');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x || ''); } };
const mk = (id, v) => { lab.register({ id, type: 'strategy', strategy: 'T/' + id, version: 1, hypothesis: 'h', accept: { A1: 'x' }, assetClass: 'stock', horizon: 'd', symbols: ['a'], params: { family: 'donchian', filter: null }, cost: { base: 0.01 } }); lab.result(id, { verdict: v, netEv: 0.01, oos: { folds: [{ chosen: { n: 20, m: 10 } }], metrics: { tradesPerYear: 10, winRate: 0.5 }, excessDailyMean: 0.0001 } }); };
mk('rej', 'rejected'); mk('trial', 'trial'); mk('acc', 'accepted');
let e1 = null, e2 = null, e3 = null; try { P.register('rej', 20250101); } catch (e) { e1 = e.message; } try { P.register('trial', 20250101); } catch (e) { e2 = e.message; }
ok('1 rejected and trial experiments cannot enter paper trading', /ACCEPTED/.test(e1) && /ACCEPTED/.test(e2), e1 + '|' + e2);
try { P.register('acc', 20250101); } catch (e) { e3 = e.message; } ok('2 accepted without a paper-candidate decision is refused', /paper-candidate/.test(e3), e3);
lab.decide({ strategy: 'T/acc', experiment: 'acc', action: 'paper-candidate', reason: 'test' }); const r = P.register('acc', 20250101); ok('3 accepted + decision registers with frozen params', r.spec.params.n === 20 && P.registered().length === 1);
const reg = P.registered()[0]; const ex = { trades: Array.from({ length: 40 }, (_, i) => ({ ret: i % 2 ? 0.03 : -0.005 })), today: [] }; ok('4 consistent paper results -> awaiting USER approval (system never promotes itself)', P.monitor(reg, ex).status === 'awaiting-user-approval');
const bad = { trades: Array.from({ length: 40 }, (_, i) => ({ ret: i % 2 ? 0.004 : -0.03 })), today: [] }; ok('5 negative paper results -> degraded', P.monitor(reg, bad).status === 'degraded');
ok('6 too few paper trades -> keep-paper', P.monitor(reg, { trades: [{ ret: 0.1 }], today: [] }).status === 'keep-paper');
console.log(pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0);
