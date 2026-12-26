// The Windows app's quick read (relay.js quick, vendor/phonecore.js), its clock, its notices (listwatch.js) and what the page gets of it (brief).
// TSETMC, TGJU and GitHub are faked; every figure is WRITTEN FOR THIS TEST. Usage: node tests/quick.test.js
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
for (const f of ['jcal', 'bondcore', 'livecore', 'relaycore', 'phonecore', 'chain']) ok(fs.readFileSync(path.join(__dirname, '../vendor', f + '.js'), 'utf8') === fs.readFileSync(path.join(__dirname, '../../market', f + '.js'), 'utf8'), 'vendor/' + f + '.js is the page\'s own copy');
const R = require('../relay.js'), W = require('../listwatch.js');

const D0 = 20261214, D1 = 20261215, at = (h) => Date.parse(h + '+03:30');           // Monday and Tuesday; D1 = 1405/09/24
let NOW = at('2026-12-15T12:50'), TSE = { session: D1, trades: true, down: false }, gh401 = false;
const code = (i) => String(50000 + i), seen = [], put = [], disp = [], notes = [];
const res = (s, b) => ({ ok: s >= 200 && s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b) });
const mw = () => ({ marketwatch: Array.from({ length: 1100 }, (_, i) => ({ insCode: code(i), lva: 'ن' + i, csv: '27', py: 1000 + i, pcl: 1010 + i, pdv: 1010 + i, pf: 1000 + i, pmx: 1020 + i, pmn: 990 + i, qtj: 1000, qtc: 1e10, ztt: TSE.trades ? 50 : 0, pMax: 2000, pMin: 500, ztd: 1e6, hEven: 122959, blDs: [] })) });
async function fetchFn(url, o) {
  const u = new URL(url), p = u.pathname, m = (o && o.method) || 'GET'; seen.push(u.hostname + p);
  if (u.hostname === 'cdn.tsetmc.com') {
    if (TSE.down) throw new Error('net::ERR_CONNECTION_RESET');
    if (/GetMarketOverview/.test(p)) return res(200, { marketOverview: { marketActivityDEven: TSE.session, marketActivityHEven: 123000, marketStateTitle: 'بسته', marketActivityZTotTran: TSE.trades ? 9000 : 0 } });
    if (/GetIndexB1LastAll/.test(p)) return res(200, { indexB1: [{ insCode: '32097828799138957', lVal30: 'شاخص کل', xDrNivJIdx004: 3100000 }] });
    if (/GetMarketWatch/.test(p)) return res(200, mw()); if (/GetClientTypeAll/.test(p)) return res(200, { clientTypeAllDto: [] });
    if (/GetIndexB1LastDay/.test(p)) return res(200, { indexB1: [] }); if (/OptionMarketWatch/.test(p)) return res(200, { instrumentOptMarketWatch: [] });
  }
  if (u.hostname === 'api.tgju.org') return res(200, { data: /geram18/.test(p) ? [['1', '1', '1', '12,500,000', '', '', '1405/09/24', '2026/12/15']] : [] });
  if (u.hostname === 'api.github.com') {
    if (gh401) return res(401, {}); const q = p.replace('/repos/amir6990/Signal/', '');
    if (/^\/repos\/amir6990\/Signal\/?$/.test(p)) return res(200, {});
    if (q === 'contents/codes.json') return res(200, { last: D0, codes: Array.from({ length: 300 }, (_, i) => code(i)) });
    if (m === 'PUT') { put.push({ path: q, body: JSON.parse(o.body) }); return res(201, {}); } if (/dispatches$/.test(q)) { disp.push(q); return res(204, {}); }
    if (q === 'contents/relay') return res(200, []); return res(404, {});
  }
  throw new Error('unexpected ' + url);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-')), safe = { available: () => true, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() };
let lw = null; const mk = () => R.create({ fetch: fetchFn, dir, version: '1.0.99', safe, now: () => NOW, gap: 0, onQuick: (q) => lw && lw.onQuick(q) });
(async () => {
  let r = mk(); ok((await r.quick()) === null && !seen.length, 'without a token the quick read asks nothing');
  await r.setToken('github_pat_' + 'x'.repeat(30)); seen.length = 0;
  // the clock
  NOW = at('2026-12-15T12:50'); ok(r.nextQuick() === 11 * 60e3, 'at 12:50 the next look is at 13:01, not half an hour later');
  NOW = at('2026-12-15T13:02'); ok(r.nextQuick() === 3 * 60e3, 'after the close: every 3 minutes until the session is sent');
  NOW = at('2026-12-15T16:00'); ok(r.nextQuick() === 10 * 60e3, 'after 15:00: every 10 minutes');
  NOW = at('2026-12-17T14:00'); TSE.session = D1; ok(r.nextQuick() === 30 * 60e3, 'Thursday: every half hour');
  // a VPN is on: the third failure is said once, with the reason
  NOW = at('2026-12-15T13:01'); TSE.down = true; lw = W.create({ fetch: fetchFn, brief: () => r.brief(), notify: (x) => notes.push(x), file: path.join(dir, 'notices.json'), now: () => NOW });
  await r.quick(); await r.quick(); ok(!notes.length && r.brief().err, 'two failed reads: no notice yet, the reason is on the page');
  await r.quick(); await r.quick(); ok(notes.length === 1 && /VPN/.test(notes[0].body), 'the third failed read shows one Windows notice with the cause; the fourth does not repeat it');
  // read, sent, the engine asked
  TSE.down = false; seen.length = 0; const q = await r.quick();
  ok(q.code === 'sent' && put.length === 1 && /^contents\/relay\/relayw-20261215-/.test(put[0].path) && disp.length === 1 && /market-engine/.test(disp[0]), 'the closed session goes to the engine in one quick file and the engine is asked to run');
  ok(seen.filter((x) => /tsetmc/.test(x)).length <= 15, 'the quick read is about a dozen requests to TSETMC, not one per name (' + seen.filter((x) => /tsetmc/.test(x)).length + ')');
  const B = JSON.parse(zlib.gunzipSync(Buffer.from(put[0].body.content, 'base64')));
  ok(B.kind === 'watch' && B.session === D1 && B.live.mw.marketwatch.length === 1100 && B.tgju.geram18[0][1] === 12500000, 'the file holds the market watch of the session and the gold series');
  const b = r.brief(); ok(b.quick.session === D1 && b.err === null && !JSON.stringify(b).includes('github_pat_') && !JSON.stringify(b).includes(dir), 'the page is told it was sent; no token and no path in what it gets');
  seen.length = 0; ok((await r.quick()) === null && !seen.length && r.nextQuick() === 30 * 60e3, 'sent once: nothing is read again for that session');
  // a holiday, also one announced late: TSETMC still names Tuesday on Wednesday afternoon
  NOW = at('2026-12-16T13:10'); put.length = 0; await r.quick(); ok(!put.length, 'ten minutes after the close nothing is concluded from an unchanged session date');
  NOW = at('2026-12-16T13:31'); await r.quick();
  ok(put.length === 1 && put[0].path === 'contents/phone/closed.json' && JSON.parse(Buffer.from(put[0].body.content, 'base64')).days[0] === 20261216 && r.brief().closed[0] === 20261216, 'half an hour after it the day is reported as closed, so no list is awaited');
  ok((await r.quick()) === null, 'and it is not asked again that day');
  // a day TSETMC names as its session without any trade
  NOW = at('2026-12-19T13:05'); TSE = { session: 20261219, trades: false, down: false }; put.length = 0; await r.quick();
  ok(put.length === 1 && r.brief().closed.includes(20261219), 'a session without a trade is a closed day too');
  // a refused token
  NOW = at('2026-12-20T13:05'); TSE = { session: 20261220, trades: true, down: false }; gh401 = true; const x = await r.quick();
  ok(x.code === 'github' && r.brief().authErr, 'a token GitHub refuses is reported as that'); gh401 = false;
  // the notice of a late list
  const F = { cal: { s: [D1], q: [] }, src: { desk: { asOf: '2026-12-15' } } }, C = { closed: [20261216, 20261219], due: 20261220, stage: 'refused', why: 'قیمت بخشی از نمادها دریافت نشد' }; notes.length = 0;
  const lf = async (u) => res(200, /chain/.test(u) ? C : F), w2 = W.create({ fetch: lf, brief: () => Object.assign(r.brief(), { authErr: false }), notify: (z) => notes.push(z), file: path.join(dir, 'n2.json'), now: () => NOW });
  NOW = at('2026-12-20T17:50'); await w2.look(); ok(!notes.length, 'before 18:00 no notice'); NOW = at('2026-12-20T18:00'); await w2.look(); await w2.look();
  ok(notes.length === 1 && /دریافت نشد/.test(notes[0].body), 'at 18:00 one notice with the engine\'s own reason');
  NOW = at('2026-12-21T07:40'); await w2.look(); await w2.look(); ok(notes.length === 2, 'and one more from 07:30 before the next open');
  F.src.desk.asOf = '2026-12-20'; NOW = at('2026-12-21T08:10'); fs.unlinkSync(path.join(dir, 'n2.json')); const w3 = W.create({ fetch: lf, brief: () => r.brief(), notify: (z) => notes.push(z), file: path.join(dir, 'n2.json'), now: () => NOW }); await w3.look(); ok(notes.length === 2, 'none when the list is there');
  console.log('\n' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
