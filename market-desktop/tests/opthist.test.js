/* opthist.js: past option prices for the historical test. A fake TSETMC (new cdn site and the older site) stands in for the
 * real one; it checks the name reading, the search for expired contracts by both sources, the fallback for daily rows, the
 * comparison of the two sources, the resumable run, and the bundle the cloud test reads. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const H = require('../opthist.js');
const { OPT_K } = require('../relay.js');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

// 1. names, prefixes, the older site's text
const nm = H.parseName('اختيارخ اهرم-18,000-1405/09/26');
ok(nm && nm.t === 'C' && nm.uaName === 'اهرم' && nm.K === 18000 && nm.end === 20261217, 'call name: type, underlying, strike, Jalali expiry → 2026-12-17');
ok(H.parseName('اختیارف شستا-1000-14050801').t === 'P' && H.parseName('اختیارف شستا-1000-14050801').end === 20261023, 'put name with a compact date');
ok(H.parseName('فولاد مبارکه') === null && H.parseName('اختیارخ اهرم-0-1405/09/26') === null, 'not an option, or no strike: no contract');
ok(H.prefixOf('ضهرم1009') === 'ضهرم' && H.prefixOf('1009') === null, 'series prefix: the letters before the digits');
ok(JSON.stringify(H.parseOldHistory('20261210@11@9@9.5@9.6@9@9@100@10@3;20261211@0@0@0@0@0@0@0@0@0;20261209@10@9@9@9.2@9@9@50@5@2')) === '[[20261209,9.2,9,2,5],[20261210,9.6,9.5,3,10]]',
  'older site history: last, close, trades, volume; days without a trade dropped; oldest first');
ok(H.compareRows([[1, 2, 3], [2, 4, 5]], [[2, 4, 5], [3, 1, 1]]).rows === 1 && H.compareRows([[2, 4, 6]], [[2, 4, 5]]).same === 0, 'comparison counts the same days and the same prices');

// 2. a fake market
const UA = '99999';
const row = (o) => OPT_K.map((f) => (o[f] === undefined ? null : o[f]));
const watch = [
  row({ uaInsCode: UA, lval30_UA: 'اهرم', strikePrice: 18000, endDate: 20261217, contractSize: 1000,
    insCode_C: '11001', lVal18AFC_C: 'ضهرم1009', pMeDem_C: 100, pMeOf_C: 110, zTotTran_C: 5,
    insCode_P: '12001', lVal18AFC_P: 'طهرم1009', pMeDem_P: 50, pMeOf_P: 60, zTotTran_P: 2 })
];
const S = (ins, s, name) => ({ insCode: ins, lVal18AFC: s, lVal30: name });
const cdnSearch = {
  'ضهرم': [S('11001', 'ضهرم1009', 'اختيارخ اهرم-18000-1405/09/26'), S('11002', 'ضهرم8008', 'اختيارخ اهرم-16000-1405/08/30'), S('17001', 'ضخود1', 'اختيارخ خودرو-2000-1405/08/30')],
  'طهرم': [S('12001', 'طهرم1009', 'اختيارف اهرم-18000-1405/09/26')],
  'اختیارخ اهرم': [S('11001', 'ضهرم1009', 'اختيارخ اهرم-18000-1405/09/26'), S('11003', 'ضهرم7007', 'اختيارخ اهرم-15000-1405/07/30')],
  'اختیارف اهرم': [S('12002', 'طهرم8008', 'اختيارف اهرم-16000-1405/08/30')]
};
const oldSearch = { 'ضهرم': 'ضهرم6006,اختيارخ اهرم-14000-1405/06/30,11004,1,1,1,0,0,0,0,0;ضهرم8008,اختيارخ اهرم-16000-1405/08/30,11002,1,1,1,0,0,0,0,0' };
const daily = (rows) => ({ closingPriceDaily: rows.map(([d, last, close, tr]) => ({ dEven: d, pDrCotVal: last, pClosing: close, zTotTran: tr, qTotTran5J: tr * 10 })) });
const cdnDaily = {
  '11001': [[20261215, 120, 118, 4], [20261216, 125, 124, 6], [20261214, 0, 0, 0]],
  '12001': [[20261216, 55, 56, 2]],
  '11002': [],                                                   // cdn has nothing: the older site is read
  '11003': [[20261020, 300, 290, 3], [20261021, 310, 305, 1]],
  '12002': [[20261110, 80, 82, 2]],
  '11004': [[20260901, 900, 910, 1]],
  [UA]: [[20261210, 0, 17000, 0], [20261216, 17500, 17400, 9]].map(([d, , c, t]) => [d, c, c, t])
};
const oldHist = {
  '11002': '20261110@1@1@205@200@1@1@1@20@4;20261111@1@1@215@210@1@1@1@10@2',
  '11001': '20261215@1@1@118@120@1@1@1@40@4;20261216@1@1@124@125@1@1@1@60@6',  // same as cdn
  '11003': '20261020@1@1@290@300@1@1@1@30@3;20261021@1@1@306@310@1@1@1@10@1'   // one close differs
};
const asked = [];
let clock = 0;
const get = async (url) => {
  clock += 1000; asked.push(url);
  const u = decodeURIComponent(url);
  let m = /GetInstrumentSearch\/(.+)$/.exec(u); if (m) return { instrumentSearch: cdnSearch[m[1]] || [] };
  m = /GetClosingPriceDailyList\/(\d+)\/(\d+)$/.exec(u); if (m) { if (!(m[1] in cdnDaily)) throw new Error('HTTP 500'); return daily(cdnDaily[m[1]]); }
  throw new Error('HTTP 404');
};
const getText = async (url) => {
  clock += 1000; asked.push(url);
  const u = decodeURIComponent(url);
  let m = /search\.aspx\?skey=(.+)$/.exec(u); if (m) return oldSearch[m[1]] || '';
  m = /InstTradeHistory\.aspx\?i=(\d+)&/.exec(u); if (m) return oldHist[m[1]] || '';
  throw new Error('HTTP 404');
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'opthist-'));

(async () => {
  // 3. a run that stops at its time limit, then goes on
  let h = H.create({ get, getText, dir, now: () => clock, gap: 0, workers: 1, maxMs: 5000 });
  let st = await h.run(watch, OPT_K, 20261216);
  ok(!st.done && fs.existsSync(path.join(dir, 'opthist.json')), 'time limit: the run stops, keeps what it read, and is not done');
  for (let k = 0; k < 10 && !st.done; k++) { h = H.create({ get, getText, dir, now: () => clock, gap: 0, workers: 1, maxMs: 60e3 }); clock = 0; st = await h.run(watch, OPT_K, 20261216); }
  ok(st.done, 'the next runs go on from where it stopped and finish');

  // 4. what was found, and by which source
  const B = h.bundle('1.0.99'), C = new Map(B.c.map((r) => [r[0], Object.fromEntries(B.ck.map((k, i) => [k, r[i]]))]));
  ok(C.has('11002') && C.has('11003') && C.has('12002') && C.has('11004'), 'expired contracts found: by prefix (cdn), by contract name (cdn), by the older site');
  ok(!C.has('17001'), 'a contract of another underlying in the same answer is left out');
  ok(C.get('11003').t === 'C' && C.get('11003').K === 15000 && C.get('11003').end === 20261022 && C.get('11003').ua === UA && C.get('11003').live === 0, 'an expired contract carries type, strike, expiry and the series underlying');
  ok(C.get('11002').src === 'old' && B.h['11002'].length === 2 && B.h['11002'][0][1] === 200, 'cdn empty: daily rows from the older site, source kept');
  ok(C.get('11001').src === 'cdn' && B.h['11001'].length === 2 && B.h['11001'][0][0] === 20261215, 'live contract: cdn rows, days without a trade dropped');
  ok(B.ua[UA] && B.ua[UA].length === 2 && B.sp.length === 2 && B.sp[0][0] === 100, 'underlying rows and today\'s bid/ask sample are in the bundle');
  ok(st.bySource.cdn.expired === 3 && st.bySource.old.expired === 1 && st.rowsFrom.old === 1, 'status counts expired contracts and daily rows by source');
  ok(st.check && st.check.contracts >= 2 && st.check.rows === 4 && st.check.same === 3, 'the two sources compared on the same days: 3 of 4 rows the same');
  ok(asked.every((u) => /^https:\/\/(cdn|old)\.tsetmc\.com\//.test(u)), 'only TSETMC is read');

  ok(H.depthSince(20261216, 20261217, true) === 10 && H.depthSince(20261001, 20261217, true) === 60 && H.depthSince(20261216, 20261217, false) === 0,
    'rows asked: none held → full history; held → the days since and 5 more, 10 to 60');

  // 5. the next day: live contracts read again (last rows only); expired ones are not read again
  asked.length = 0; clock = 0;
  const seen = [];
  h = H.create({ get, getText, dir, now: () => clock, gap: 0, workers: 1, maxMs: 60e3, onProgress: (x) => seen.push(x) });
  st = await h.run(watch, OPT_K, 20261217);
  ok(!asked.some((u) => /GetInstrumentSearch|search\.aspx/.test(u)) && st.searchAsked === 0, 'next session: series searched yesterday without an error are not searched again');
  const rp = seen.filter((x) => x.step === 'rows'), last = rp[rp.length - 1];
  ok(rp.length >= 2 && last.done === last.of && last.of === st.todo && seen[0].held && seen[0].held.rows > 0, 'progress: rows read out of rows to read, and what was already held');
  ok(st.had.rows > 0 && st.added.contracts === 0 && st.left === 0, 'status: what was held before and what this run added');
  const dailyAsked = asked.filter((u) => /GetClosingPriceDailyList|InstTradeHistory/.test(u));
  ok(dailyAsked.some((u) => /\/11001\/10$/.test(u)) && !dailyAsked.some((u) => /\/11003\//.test(u) || /i=11003&/.test(u)), 'next session: live contracts read for their last rows, expired ones not again');

  // 6. without the older site the cdn path still works
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'opthist-'));
  const h2 = H.create({ get, dir: d2, now: () => clock, gap: 0, workers: 2, maxMs: 60e3 });
  const s2 = await h2.run(watch, OPT_K, 20261216);
  ok(s2.done && s2.bySource.old.found === 0 && !h2.bundle().c.some((r) => r[0] === '11004'), 'no older site: cdn only, nothing from the older site');

  // 7. the file sent to the cloud; only the newest two are kept
  for (let k = 0; k < 3; k++) { clock += 61e3; h.write('1.0.99'); }
  const files = fs.readdirSync(dir).filter((f) => /^optback-/.test(f));
  const back = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, files.slice().sort().pop()))));
  ok(files.length === 2 && back.kind === 'optback' && back.c.length === C.size && back.hk[0] === 'date', 'bundle file written gzipped; older ones removed');

  // 8. an empty watch is an error, not an empty bundle
  await assert.rejects(H.create({ get, dir: d2, gap: 0 }).run([], OPT_K, 20261216), /خالی/); n++; console.log('PASS empty option watch: an error');

  console.log('\n' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
