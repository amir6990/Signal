'use strict';
/* Alert audit test: urgent and digest alerts reach Telegram with an acknowledgement button, the press is recorded, missed alerts are reported,
   the published status file carries no chat id / symbol / text, and the app's channel judge says clearly when alerts are not configured.
   Telegram is a mock server. Run: node test/test-audit.js */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const feed = require('../hubfeed'), bot = require('../bot'), AU = require('../audit');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : x); } };
const TOKEN = '123456:TESTTOKEN-abcdef', sent = [], calls = [], queue = []; let mid = 100;
const srv = http.createServer((q, r) => { const b = []; q.on('data', c => b.push(c)); q.on('end', () => { const p = b.length ? JSON.parse(Buffer.concat(b)) : {}, m = q.url.split('/').pop(); calls.push({ m, p });
  let res = true; if (m === 'sendMessage') { sent.push(p); res = { message_id: ++mid }; } if (m === 'getUpdates') res = queue.splice(0);
  r.end(JSON.stringify({ ok: true, result: res })); }); });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aubot-'));
(async () => {
  feed.load(path.resolve(__dirname, '../../hub/js/core')); for (const m of ['portfolio', 'posreview', 'palerts']) require(path.resolve(__dirname, '../../hub/js/core', m + '.js')); const Hh = globalThis.Hub;
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const cfg = { token: TOKEN, allowedChatIds: [], apiBase: 'http://127.0.0.1:' + srv.address().port, stateFile: path.join(dir, 'state.json'), statusFile: path.join(dir, 'alert-status.json'), defaults: { buy: true, sell: true, alerts: true, model: true, data: true }, intervalMinutes: 10 };
  const st = bot.loadState(cfg); st.owner = 111; st.chats['111'] = { on: Object.assign({}, cfg.defaults), watch: [] };
  const N = Date.now(), DAYT = Date.UTC(2026, 11, 9, 7, 0), NIGHT = Date.UTC(2026, 11, 8, 21, 0), AFTER = Date.UTC(2026, 11, 9, 10, 40);   // 10:30 / 00:30 / 14:10 Tehran
  // by day: a stop hit (P1), a new buy signal (P2), a model note (P3). P1 and P2 go out at once with a button; P3 waits for the digest.
  const n = await bot.deliver(cfg, st, [{ id: 'stop:s1', type: 'alerts', sym: 'AAA', text: '🛑 AAA حد ضرر' }, { id: 'buy:s2', type: 'buy', sym: 'BBB', text: '🟢 BBB فرصت خرید' }, { id: 'al:x:1', type: 'model', text: '🧪 یادداشت مدل' }], DAYT);
  ok('by day: stop and new signal are delivered at once, the model note is held for the digest', n === 2 && sent.length === 2 && st.dq.length === 1 && /مدل/.test(st.dq[0].line), n + '/' + sent.length + '/' + JSON.stringify(st.dq));
  ok('both carry an inline "received" button', sent.every(p => p.reply_markup && p.reply_markup.inline_keyboard && /^a:\d+$/.test(p.reply_markup.inline_keyboard[0][0].callback_data)), JSON.stringify(sent.map(p => p.reply_markup)));
  ok('the audit has both as sent and not acknowledged, with kinds P1 and P2 and Telegram message ids', st.audit.length === 2 && st.audit.every(e => !e.ackAt && e.msgId > 100) && st.audit[0].kind === 1 && st.audit[1].kind === 2, JSON.stringify(st.audit));
  // dedupe: the same events again produce nothing
  sent.length = 0; const again = await bot.deliver(cfg, st, [{ id: 'stop:s1', type: 'alerts', sym: 'AAA', text: 'x' }, { id: 'buy:s2', type: 'buy', sym: 'BBB', text: 'x' }, { id: 'al:x:1', type: 'model', text: 'x' }], DAYT); ok('the same events are not sent again (dedupe)', again === 0 && sent.length === 0 && st.dq.length === 1);
  // quiet hours: a stop is still sent, a new signal waits for the digest
  sent.length = 0; const q1 = await bot.deliver(cfg, st, [{ id: 'inv:s3', type: 'alerts', sym: 'CCC', text: '🔻 CCC ابطال' }, { id: 'sell:s4', type: 'sell', sym: 'DDD', text: '🔴 DDD خروج' }], NIGHT);
  ok('quiet hours (00:30 Tehran): the invalidation is sent, the new signal is held', q1 === 1 && /ابطال/.test(sent[0].text) && st.dq.some(x => x.sym === 'DDD'), q1 + '/' + JSON.stringify(st.dq.map(x => x.sym)));
  // the daily digest: once per Tehran day after 13:30, with held items, then the queue is empty
  st.sig = { s9: { sym: 'EEE', kind: 'buy', stop: 90, tp: [130], open: true }, s8: { sym: 'OLD', kind: 'buy', open: false } };
  sent.length = 0; const dg = await bot.deliver(cfg, st, [], AFTER); ok('digest after 13:30 Tehran: sent once, lists open signals and held items, has a button', dg === 1 && /خلاصهٔ روزانهٔ سیگنال/.test(sent[0].text) && /EEE/.test(sent[0].text) && !/OLD/.test(sent[0].text) && /DDD/.test(sent[0].text) && /مدل/.test(sent[0].text) && sent[0].reply_markup.inline_keyboard, sent[0] && sent[0].text);
  ok('the digest empties the queue and is not sent again the same day', st.dq.length === 0 && (await bot.deliver(cfg, st, [], AFTER + 1000)) === 0 && st.audit[st.audit.length - 1].kind === 'digest');
  st.digestDay = null; ok('before 13:30 no digest is sent', (await bot.deliver(cfg, st, [], DAYT)) === 0);
  // a failed send is not recorded as sent
  const before = st.audit.length, bad = Object.assign({}, cfg, { apiBase: 'http://127.0.0.1:1' }); await bot.deliver(bad, st, [{ id: 'stop:fail', type: 'alerts', text: 'x' }], DAYT); ok('an alert that failed to send is not counted as sent', st.audit.length === before);
  // forecasts: the daily digest carries the latest range forecasts, /forecast lists them
  { const SG = require('../signals'), S = { assets: [{ key: 'g:ons', name: 'اونس طلا' }], fcRanges: [{ asset: 'g:ons', h: 20, asOf: 1, px: 3700, range: { p80: [3500, 3900] } }, { asset: 'g:ons', h: 5, asOf: 2, px: 3781.5, range: { p80: [3646.4, 3996.2] } }, { asset: 'i:tedpix', h: 5, asOf: 2, px: 4000000, range: { p80: [3900000, 4100000] } }, { asset: 'bad', h: 5 }] };
    const L = SG.fcLines(S, 10); ok('forecast lines: one per asset, shortest horizon, named, no holdings words', L.length === 2 && /اونس طلا/.test(L[0]) && /5 جلسه/.test(L[0]) && /3,646 تا 3,996/.test(L[0]) && !/موقعیت|سبد/.test(L.join('')), L.join(' | '));
    const st2 = { sig: {}, dq: [], fcLines: L }; ok('daily digest includes the range forecasts', /پیش‌بینی‌های بازه‌ای/.test(SG.digest(st2, AFTER).text) && /اونس طلا/.test(SG.digest(st2, AFTER).text)); }
  // the owner presses the button of the first alert
  queue.push({ update_id: 5, callback_query: { id: 'cb1', data: 'a:' + st.audit[0].n, message: { chat: { id: 111 }, message_id: st.audit[0].msgId } } });
  await bot.pollOnce(cfg, st, null, 0); ok('pressing the button records the acknowledgement', !!st.audit[0].ackAt && !st.audit[1].ackAt);
  ok('the press is answered and the button removed', calls.some(c => c.m === 'answerCallbackQuery') && calls.some(c => c.m === 'editMessageReplyMarkup'));
  // a stranger cannot acknowledge
  queue.push({ update_id: 6, callback_query: { id: 'cb2', data: 'a:' + st.audit[1].n, message: { chat: { id: 999 }, message_id: 1 } } }); await bot.pollOnce(cfg, st, null, 0); ok('a stranger cannot acknowledge an alert', !st.audit[1].ackAt);
  // missed report: urgent unacknowledged after 3 h; digest never counts as missed
  const s1 = AU.status(st, { token: true }, N + 4 * 36e5); st.audit[0].ackAt = null;
  const s2 = AU.status(st, { token: true }, N + 4 * 36e5); ok('an unacknowledged urgent alert is reported missed after 3 h; a digest is not', s2.missed.length === 2 && s2.missed.every(m => m.kind === 'P1') && AU.status(st, {}, N + 1000).missed.length === 0, JSON.stringify(s2.missed));
  ok('counts: 24h sent / acknowledged', s1.sent24h === 4 && s1.acked24h === 1, JSON.stringify([s1.sent24h, s1.acked24h]));
  // the published file
  st.last = { cycle: N }; const wrote = bot.publishStatus(cfg, st, N); const txt = fs.readFileSync(cfg.statusFile, 'utf8');
  ok('status file is written and holds no chat id, symbol, message text or message id', wrote && !/111|AAA|BBB|CCC|DDD|EEE|حد ضرر|msgId|"n"/.test(txt) && JSON.parse(txt).schema === 1, txt.slice(0, 200));
  ok('unchanged status is not rewritten (quiet commit history)', bot.publishStatus(cfg, st, N + 60000) === false && bot.publishStatus(cfg, st, N + 7 * 36e5) === true);
  // the app's judge: says plainly what is missing
  const PA = Hh.palerts, J = f => PA.judge(f, N);
  ok('no status file -> "not set up"', J(null).state === 'none' && /راه‌اندازی نشده/.test(J(null).problems[0]));
  const base = { schema: 1, configured: { token: true, owner: false, ready: false }, lastCycleAt: N - 1000, missed: [] };
  ok('token but no /start -> partial, says send /start', J(base).state === 'partial' && J(base).problems.some(x => /\/start/.test(x)));
  ok('no token -> says the token secret is missing', J({ schema: 1, configured: { token: false, owner: false } }).problems.some(x => /TELEGRAM_BOT_TOKEN/.test(x)));
  const okc = Object.assign({}, base, { configured: { token: true, owner: true, ready: true } });
  ok('token and owner set, bot ran recently -> ready, no problems; no holdings or passphrase are asked for', J(okc).state === 'ready' && J(okc).problems.length === 0);
  ok('bot silent for 12 h -> stale', J(Object.assign({}, okc, { lastCycleAt: N - 13 * 36e5 })).state === 'stale');
  ok('missed alerts are named', J(Object.assign({}, okc, { missed: [{ kind: 'P1' }] })).problems.some(x => /تأیید/.test(x)));
  console.log(pass + ' pass, ' + fail + ' fail'); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
