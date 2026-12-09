'use strict';
/* Alert audit test: urgent and digest alerts reach Telegram with an acknowledgement button, the press is recorded, missed alerts are reported,
   the published status file carries no chat id / symbol / text, and the app's channel judge says clearly when alerts are not configured.
   Telegram is a mock server. Run: node test/test-audit.js */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
process.env.PORTFOLIO_PASSPHRASE = 'unit-test-passphrase';
const feed = require('../hubfeed'), bot = require('../bot'), AU = require('../audit');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : x); } };
const TOKEN = '123456:TESTTOKEN-abcdef', sent = [], calls = [], queue = []; let mid = 100;
const srv = http.createServer((q, r) => { const b = []; q.on('data', c => b.push(c)); q.on('end', () => { const p = b.length ? JSON.parse(Buffer.concat(b)) : {}, m = q.url.split('/').pop(); calls.push({ m, p });
  let res = true; if (m === 'sendMessage') { sent.push(p); res = { message_id: ++mid }; } if (m === 'getUpdates') res = queue.splice(0);
  r.end(JSON.stringify({ ok: true, result: res })); }); });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aubot-'));
(async () => {
  feed.load(path.resolve(__dirname, '../../hub/js/core')); const Hh = globalThis.Hub;
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const cfg = { token: TOKEN, allowedChatIds: [], apiBase: 'http://127.0.0.1:' + srv.address().port, stateFile: path.join(dir, 'state.json'), statusFile: path.join(dir, 'alert-status.json'), defaults: { buy: true, sell: true, alerts: true, model: true, data: true }, intervalMinutes: 10 };
  const st = bot.loadState(cfg); st.owner = 111; st.chats['111'] = { on: Object.assign({}, cfg.defaults), watch: [] };
  const N = Date.now();
  // urgent (P1) and digest events -> both reach Telegram, each with an inline "received" button
  const n = await bot.deliver(cfg, st, [{ id: 'pf:stop:SECRETSYM:1', type: 'pf', pri: 1, chat: '111', text: 'حد ضرر SECRETSYM' }, { id: 'pfdig:2026-12-09', type: 'pf', digest: true, chat: '111', text: 'خلاصهٔ روزانه' }]);
  ok('urgent and digest alerts are both delivered to the owner chat', n === 2 && sent.length === 2, n + '/' + sent.length);
  ok('both carry an inline "received" button', sent.every(p => p.reply_markup && p.reply_markup.inline_keyboard && /^a:\d+$/.test(p.reply_markup.inline_keyboard[0][0].callback_data)), JSON.stringify(sent.map(p => p.reply_markup)));
  ok('the audit has both, as sent and not yet acknowledged, with Telegram message ids', st.audit.length === 2 && st.audit.every(e => !e.ackAt && e.msgId > 100) && st.audit[0].kind === 1 && st.audit[1].kind === 'digest', JSON.stringify(st.audit));
  // a failed send is not recorded as sent
  const before = st.audit.length, bad = Object.assign({}, cfg, { apiBase: 'http://127.0.0.1:1' }); await bot.deliver(bad, st, [{ id: 'pf:x:1', type: 'pf', pri: 1, chat: '111', text: 'x' }]); ok('an alert that failed to send is not counted as sent', st.audit.length === before);
  // non-alert messages (opportunities) are audited but need no button
  sent.length = 0; await bot.deliver(cfg, st, [{ id: 'buy:AAA:1', type: 'buy', text: 'فرصت' }]); ok('an opportunity message has no acknowledgement button', sent.length === 1 && sent[0].reply_markup && !sent[0].reply_markup.inline_keyboard);
  // the owner presses the button of the first alert
  queue.push({ update_id: 5, callback_query: { id: 'cb1', data: 'a:' + st.audit[0].n, message: { chat: { id: 111 }, message_id: st.audit[0].msgId } } });
  await bot.pollOnce(cfg, st, null, 0); ok('pressing the button records the acknowledgement', !!st.audit[0].ackAt && !st.audit[1].ackAt);
  ok('the press is answered and the button removed', calls.some(c => c.m === 'answerCallbackQuery') && calls.some(c => c.m === 'editMessageReplyMarkup'));
  // a stranger cannot acknowledge
  queue.push({ update_id: 6, callback_query: { id: 'cb2', data: 'a:' + st.audit[1].n, message: { chat: { id: 999 }, message_id: 1 } } }); await bot.pollOnce(cfg, st, null, 0); ok('a stranger cannot acknowledge an alert', !st.audit[1].ackAt);
  // missed report: urgent unacknowledged after 3 h; digest never counts as missed
  const s1 = AU.status(st, { token: true, passphrase: true }, N + 4 * 36e5); st.audit[0].ackAt = null;
  const s2 = AU.status(st, { token: true, passphrase: true }, N + 4 * 36e5); ok('an unacknowledged urgent alert is reported missed after 3 h; a digest is not', s2.missed.length === 1 && s2.missed[0].kind === 'P1' && AU.status(st, {}, N + 1000).missed.length === 0, JSON.stringify(s2.missed));
  ok('counts: 24h sent / acknowledged', s1.sent24h === 3 && s1.acked24h === 1, JSON.stringify([s1.sent24h, s1.acked24h]));
  // the published file
  st.last = { cycle: N }; const wrote = bot.publishStatus(cfg, st, N); const txt = fs.readFileSync(cfg.statusFile, 'utf8');
  ok('status file is written and holds no chat id, symbol, message text or message id', wrote && !/111|SECRETSYM|حد ضرر|msgId|"n"/.test(txt) && JSON.parse(txt).schema === 1, txt.slice(0, 200));
  ok('unchanged status is not rewritten (quiet commit history)', bot.publishStatus(cfg, st, N + 60000) === false && bot.publishStatus(cfg, st, N + 7 * 36e5) === true);
  // the app's judge: says plainly what is missing
  const PA = Hh.palerts, J = (f, pos) => PA.judge(f, N, pos);
  ok('no status file -> "not set up"', J(null, true).state === 'none' && /راه‌اندازی نشده/.test(J(null, true).problems[0]));
  const base = { schema: 1, configured: { token: true, owner: true, passphrase: false, portfolioFile: false }, lastCycleAt: N - 1000, missed: [] };
  ok('holdings but no PORTFOLIO_PASSPHRASE -> partial with that exact reason', J(base, true).state === 'partial' && J(base, true).problems.some(x => /PORTFOLIO_PASSPHRASE/.test(x)));
  ok('passphrase set, file not sent -> says send the file', J(Object.assign({}, base, { configured: { token: true, owner: true, passphrase: true, portfolioFile: false } }), true).problems.some(x => /فایل رمزشدهٔ سبد/.test(x)));
  ok('no holdings -> passphrase and file are not demanded', J(base, false).state === 'ready');
  ok('bot silent for 12 h -> stale', J(Object.assign({}, base, { configured: { token: true, owner: true, passphrase: true, portfolioFile: true }, lastCycleAt: N - 13 * 36e5 }), true).state === 'stale');
  ok('everything set and recent -> ready, no problems', J(Object.assign({}, base, { configured: { token: true, owner: true, passphrase: true, portfolioFile: true } }), true).state === 'ready' && J(Object.assign({}, base, { configured: { token: true, owner: true, passphrase: true, portfolioFile: true } }), true).problems.length === 0);
  console.log(pass + ' pass, ' + fail + ' fail'); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
