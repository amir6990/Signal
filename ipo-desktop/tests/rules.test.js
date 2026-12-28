// IPO Desk for Windows: which addresses the window opens, which go to the browser, which hosts get a CORS header
'use strict';
const R = require('../rules.js');
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
ok(R.inside('https://amir6990.github.io/Signal/ipo-desk/'), 'IPO Desk opens in the window');
ok(R.inside('https://amir6990.github.io/Signal/ipo-desk/#ipo/x'), 'a record opens in the window');
ok(R.inside('https://amir6990.github.io/Signal/hub/data/mobile.json'), 'repo files are inside');
ok(!R.inside('https://amir6990.github.io/Signal/market/'), 'Altis is not part of this app');
ok(!R.inside('https://evil.example/Signal/ipo-desk/'), 'other sites stay out');
ok(!R.inside('https://user:pw@amir6990.github.io/Signal/ipo-desk/'), 'no credentials in the address');
ok(R.external('https://codal.ir/Reports/Decision.aspx?LetterSerial=x'), 'Codal letters go to the browser');
ok(!R.external('file:///C:/x'), 'no local files to the browser');
['https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch', 'https://search.codal.ir/api/search/v2/q', 'https://ipo.tse.ir/dossier', 'https://listing.ifb.ir/'].forEach((u) => ok(R.readHost(u), 'reads ' + u));
ok(!R.readHost('http://cdn.tsetmc.com/api/x'), 'https only');
ok(!R.readHost('https://example.com/'), 'no CORS header for other hosts');
ok(R.own('https://amir6990.github.io/Signal/ipo-desk/') && !R.own('https://amir6990.github.io/Signal/market/'), 'only IPO Desk is told it runs in the app');
const h = R.withCors({ 'content-type': ['application/json'], 'access-control-allow-origin': ['https://x'] });
ok(h['Access-Control-Allow-Origin'][0] === '*' && !('access-control-allow-origin' in h) && h['content-type'], 'exactly one allow-origin header');
console.log(bad ? bad + ' of ' + n + ' failed' : 'rules: ' + n + ' passed'); process.exit(bad ? 1 : 0);
