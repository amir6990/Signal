'use strict';
const assert = require('assert');
const R = require('../rules.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

ok(R.inside(R.SITE), 'site root');
ok(R.inside('https://amir6990.github.io/Signal/market'), 'site without slash');
ok(R.inside('https://amir6990.github.io/Signal/market/index.html#/sym/فولاد'), 'symbol page');
ok(R.inside('https://amir6990.github.io/Signal/market/data/dash.json'), 'data file');
ok(R.inside('https://amir6990.github.io/Signal/hub/data/codal.json'), 'codal file');
ok(R.inside('file:///C:/x/offline.html'), 'offline page');
ok(!R.inside('https://amir6990.github.io/Signal/hub/desk.html'), 'Finance Hub web pages open elsewhere');
ok(!R.inside('https://amir6990.github.io/Other/market/'), 'other repo');
ok(!R.inside('http://amir6990.github.io/Signal/market/'), 'plain http');
ok(!R.inside('https://amir6990.github.io.evil.example/Signal/market/'), 'look-alike host');
ok(!R.inside('https://user:pw@amir6990.github.io/Signal/market/'), 'credentials in address');
ok(!R.inside('https://codal.ir/Reports/Decision.aspx'), 'codal letter is not inside');
ok(!R.inside('not a url'), 'garbage');
ok(R.inside('https://amir6990.github.io/Signal/ipo-desk/'), 'IPO Desk opens in the window');
ok(R.inside(R.IPO_SITE + 'index.html#ipo/x'), 'IPO Desk record page');
ok(!R.inside('https://amir6990.github.io/Signal/ipo/'), 'other repo pages still open elsewhere');

ok(R.external('https://codal.ir/Reports/Decision.aspx?LetterSerial=x'), 'codal letter to browser');
ok(R.external('http://tsetmc.com/x'), 'http link to browser');
ok(!R.external('javascript:alert(1)'), 'no javascript:');
ok(!R.external('file:///C:/Windows/system32/calc.exe'), 'no file:');
ok(!R.external('ms-settings:'), 'no custom schemes');

ok(R.tseHost('https://cdn.tsetmc.com/api/Instrument/GetInstrumentInfo/1'), 'tsetmc cdn');
ok(!R.tseHost('https://cdn.tsetmc.com.evil.example/api/'), 'tse look-alike');
ok(!R.tseHost('http://cdn.tsetmc.com/api/'), 'tse over http');
ok(R.ipoHost('https://ipo.tse.ir/dossier') && R.ipoHost('https://listing.ifb.ir/'), 'IPO sites');
ok(!R.ipoHost('https://listing.ifb.ir.evil.example/'), 'IPO look-alike');
ok(!R.ipoHost('http://ipo.tse.ir/'), 'IPO site over http');
ok(R.corsHost('https://cdn.tsetmc.com/api/x') && R.corsHost('https://ipo.tse.ir/dossier') && !R.corsHost('https://search.codal.ir/api/'), 'CORS for TSETMC and the IPO sites, not Codal');
ok(R.bridged('https://amir6990.github.io/Signal/ipo-desk/#data') && R.bridged(R.SITE) && !R.bridged('https://amir6990.github.io/Signal/hub/m/') && !R.bridged('https://amir6990.github.io.evil.example/Signal/ipo-desk/'), 'Codal bridge only for the platform and IPO Desk');

const h = R.withCors({ 'access-control-allow-origin': ['https://x'], 'Content-Type': ['application/json'] });
ok(JSON.stringify(h['Access-Control-Allow-Origin']) === '["*"]', 'one CORS value');
ok(!('access-control-allow-origin' in h), 'old CORS value dropped');
ok(h['Content-Type'][0] === 'application/json', 'other headers kept');

console.log('market-desktop rules: ' + n + ' pass');
