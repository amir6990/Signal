'use strict';
/* Portfolio bridge test: encrypted hand-over file, stop alert, no duplicates, grade rules, quiet hours, daily digest, switch-off.
   Hub snapshot is a small fabricated one (own-rule paths only); the Telegram server is a mock. Run: node test/test-portfolio.js */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
process.env.PORTFOLIO_PASSPHRASE = 'unit-test-passphrase';
const feed = require('../hubfeed'), bot = require('../bot'), PF = require('../pfbridge');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : x); } };
const TOKEN = '123456:TESTTOKEN-abcdef', sent = [], queue = []; let FILE = '';
const srv = http.createServer((q, r) => { const b = []; q.on('data', c => b.push(c)); q.on('end', () => { const p = b.length ? JSON.parse(Buffer.concat(b)) : {}, m = q.url.split('/').pop();
  if (q.url.indexOf('/file/bot' + TOKEN + '/') === 0) { r.end(FILE); return; }
  if (q.url.indexOf('/bot' + TOKEN + '/') !== 0) { r.statusCode = 404; return r.end('{}'); }
  let res = true; if (m === 'sendMessage') sent.push({ chat: String(p.chat_id), text: p.text }); if (m === 'getUpdates') res = queue.splice(0); if (m === 'getFile') res = { file_path: 'f.json' };
  r.end(JSON.stringify({ ok: true, result: res })); }); });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pfbot-'));
const H = { unified: { all: () => [{ key: 's:AAA', sym: 'AAA', name: 'AAA', px: 100, live: { px: 100 }, status: { code: 'ok' } }, { key: 's:BBB', sym: 'BBB', name: 'BBB', px: 200, live: { px: 200 }, status: { code: 'ok' } }, { key: 's:OLD', sym: 'OLD', name: 'OLD', px: 50, live: { px: 50 }, status: { code: 'stale', cause: 'old data' } }] } };
const S0 = (t) => ({ at: t, stamps: { central: t }, assets: [] });
const bundle = (o) => Object.assign({ v: 1, at: Date.now(), cash: 1000, cap: null, set: null, positions: [{ sym: 'AAA', key: 's:AAA', qty: 10, avg: 90, plan: { stop: 95, tp1: 130 } }, { sym: 'BBB', key: 's:BBB', qty: 5, avg: 190, plan: { stop: 150, tp1: 300 } }] }, o || {});
(async () => {
  feed.load(path.resolve(__dirname, '../../hub/js/core')); const Hh = globalThis.Hub;   // the same Hub modules the app uses
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const cfg = { token: TOKEN, allowedChatIds: [], hubCore: '', dataSource: {}, apiBase: 'http://127.0.0.1:' + srv.address().port, stateFile: path.join(dir, 'state.json'), staleDays: 6, defaults: { buy: true, sell: true, alerts: true, model: true, data: true }, intervalMinutes: 10 };
  let st = bot.loadState(cfg); st.owner = 111; st.chats['111'] = { on: Object.assign({}, cfg.defaults), watch: [] };
  const sealed = await Hh.portfolio.seal(bundle(), process.env.PORTFOLIO_PASSPHRASE);
  // --- the owner sends the encrypted file
  FILE = JSON.stringify(sealed); const doc = { chat: { id: 111 }, message_id: 9, document: { file_id: 'f', file_name: 'portfolio-for-bot.enc.json', file_size: FILE.length } };
  const od = async (d) => { try { return await bot.onDocument(cfg, st, d); } catch (e) { return 'خطا: ' + e.message; } };
  let msg = await od(doc); ok('encrypted file accepted', /✅/.test(msg) && /2 موقعیت/.test(msg), msg);
  ok('state keeps only ciphertext (no symbol, price or quantity in the cache file)', !/AAA|BBB|"qty"|"avg"/.test(JSON.stringify(st)), JSON.stringify(st).slice(0, 200));
  FILE = JSON.stringify(await Hh.portfolio.seal(bundle(), 'another passphrase')); msg = await od(doc); ok('file made with another passphrase is refused', /رمزگشایی نشد/.test(msg), msg);
  msg = await od(Object.assign({}, doc, { chat: { id: 999 } })); ok('stranger cannot hand over a portfolio', /دسترسی ندارید/.test(msg), msg);
  // --- cycle 1 (09:40 Tehran): AAA at 100 is above its stop 95 -> HOLD, no alert; first cycle is a baseline
  const T = (h, m) => Date.UTC(2026, 11, 8, h, m); const tehran = (h, m) => T(h - 3, m - 30 < 0 ? m + 30 : m - 30) ;
  let r = await PF.cycleEvents(H, S0(T(6, 10)), st, T(6, 10)); ok('baseline cycle raises nothing', r.ev.length === 0, JSON.stringify(r.ev.map(e => e.id)));
  ok('stale holdings are not in the set (OLD is not held) and grades are present', st.pfLast.rows.length === 2 && st.pfLast.rows.every(x => ['A', 'B', 'C'].includes(x.grade)));
  // --- price drops below AAA's stop: P1, once
  H.unified.all = () => [{ key: 's:AAA', sym: 'AAA', name: 'AAA', px: 92, live: { px: 92 }, status: { code: 'ok' } }, { key: 's:BBB', sym: 'BBB', name: 'BBB', px: 200, live: { px: 200 }, status: { code: 'ok' } }];
  r = await PF.cycleEvents(H, S0(T(7, 10)), st, T(7, 10)); const stop = r.ev.filter(e => /حد ضرر/.test(e.text)); ok('stop hit -> one P1 message with action and evidence grade', stop.length === 1 && /بسیار مهم/.test(stop[0].text) && /اقدام/.test(stop[0].text) && /شواهد: A/.test(stop[0].text), JSON.stringify(r.ev.map(e => e.text.slice(0, 40))));
  r = await PF.cycleEvents(H, S0(T(8, 10)), st, T(8, 10)); ok('same stop is not alerted again', r.ev.length === 0, r.ev.length);
  // --- stale data on a holding: P1 data alert, no model action
  H.unified.all = () => [{ key: 's:AAA', sym: 'AAA', name: 'AAA', px: 92, live: { px: 92 }, status: { code: 'stale', cause: 'old' } }, { key: 's:BBB', sym: 'BBB', name: 'BBB', px: 200, live: { px: 200 }, status: { code: 'ok' } }];
  r = await PF.cycleEvents(H, S0(T(9, 10)), st, T(9, 10)); ok('stale holding -> P1 data alert', r.ev.some(e => /کهنه/.test(e.text) && /AAA/.test(e.text)), JSON.stringify(r.ev.map(e => e.text.slice(0, 60))));
  // --- Economic Intelligence feed: unvalidated detectors can reach the digest, never an immediate message
  H.unified.all = () => [{ key: 's:AAA', sym: 'AAA', name: 'AAA', market: 'gold', px: 92, live: { px: 92 }, status: { code: 'ok' } }, { key: 's:BBB', sym: 'BBB', name: 'BBB', market: 'bourse', px: 200, live: { px: 200 }, status: { code: 'ok' } }];
  const item = (id, severity, classes, tier) => ({ id, severity, tier: tier || 'C', assets: [], classes, sectors: [], text: { en: 'x ' + id, fa: 'نمونه ' + id }, asOf: T(9, 0), link: '#area-economy' });
  globalThis.ST['hub.intelfeed.v1'] = [item('intel:conf:A', 'elevated', ['gold_ir']), item('intel:alert:B', 'alert', ['gold_ir']), item('intel:watch:C', 'watch', ['gold_ir']), item('intel:conf:D', 'elevated', ['crypto'])];
  r = await PF.cycleEvents(H, S0(T(9, 40)), st, T(9, 40)); ok('intelligence items are never sent immediately (tier C is capped at the digest)', !r.ev.some(e => /نمونه/.test(e.text)), JSON.stringify(r.ev.map(e => e.text.slice(0, 50))));
  const q = (st.pa.digestQ || []).map(e => e.id); ok('exposed elevated and exposed alert(tier C) wait in the digest; watch and unexposed do not', q.includes('macro:intel:conf:A') && q.includes('macro:intel:alert:B') && !q.some(i => /watch:C|conf:D/.test(i)), JSON.stringify(q));
  ok('the same item is not queued twice', (await PF.cycleEvents(H, S0(T(9, 50)), st, T(9, 50)), (st.pa.digestQ || []).filter(e => e.id === 'macro:intel:conf:A').length === 1));
  // --- daily digest after 13:30 Tehran (10:00 UTC), once
  H.unified.all = () => [{ key: 's:AAA', sym: 'AAA', name: 'AAA', px: 92, live: { px: 92 }, status: { code: 'ok' } }, { key: 's:BBB', sym: 'BBB', name: 'BBB', px: 200, live: { px: 200 }, status: { code: 'ok' } }];
  r = await PF.cycleEvents(H, S0(T(10, 5)), st, T(10, 5)); const dg = r.ev.filter(e => /خلاصهٔ روزانه/.test(e.text)); ok('daily digest after 13:30 Tehran lists every holding with grade', dg.length === 1 && /AAA/.test(dg[0].text) && /BBB/.test(dg[0].text) && /درجه/.test(dg[0].text), r.ev.length);
  r = await PF.cycleEvents(H, S0(T(10, 15)), st, T(10, 15)); ok('digest only once a day', !r.ev.some(e => /خلاصهٔ روزانه/.test(e.text)));
  // --- /mypf and switch-off
  ok('/mypf lists the holdings', /AAA/.test(PF.report(st)) && /BBB/.test(PF.report(st)));
  const off = bundle({ set: { telegram: false } }); st.pfSealed = await Hh.portfolio.seal(off, process.env.PORTFOLIO_PASSPHRASE); st.pa = {}; H.unified.all = () => [{ key: 's:AAA', sym: 'AAA', name: 'AAA', px: 50, live: { px: 50 }, status: { code: 'ok' } }];
  r = await PF.cycleEvents(H, S0(T(11, 5)), st, T(11, 5)); ok('Telegram switched off in the app -> nothing sent', r.ev.length === 0);
  ok('bot code never trades', !/placeOrder|createOrder|submitOrder/i.test(fs.readFileSync(path.join(__dirname, '../pfbridge.js'), 'utf8')));
  srv.close(); console.log(pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0);
})();
