'use strict';
/* Hub.modelreg (browser side of the registry) in node with a fake window and store. Run: node hub-lab/fw/test/test-modelreg.js */
const path = require('path'); let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x || ''); } };
const mem = {}; global.window = { location: { protocol: 'file:' }, Hub: { util: { store: { get: (k, d) => k in mem ? mem[k] : d, set: (k, v) => { mem[k] = v; return true; } } } } };
require(path.join(__dirname, '..', '..', '..', 'hub', 'js', 'core', 'modelreg.js')); const R = window.Hub.modelreg;
ok('not ready before any registry is read (module approval stands)', R.ready() === false);
const doc = require(path.join(__dirname, '..', '..', '..', 'hub', 'data', 'model-registry.json'));
ok('adopts the published registry', R.adopt(doc) && R.ready());
ok('approved AMMIM brake allowed (stock h5 T1)', R.allowsAmmim('stock', 5, 'T1'));
ok('suspended AMMIM brake refused (stock h20 T5)', !R.allowsAmmim('stock', 20, 'T5'));
ok('suspended gold error-correction (HECM) brake refused', !R.allowsAmmim('gold', 60, 'hecm'));
ok('suspended Model Lab brake refused (شبریز h5)', !R.allowsModelLab('s:شبریز', 5));
ok('registry copy kept in hub.modelreg.v1', mem['hub.modelreg.v1'] && mem['hub.modelreg.v1'].actionableCells.length === doc.actionableCells.length);
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
