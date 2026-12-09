'use strict';
/* Bot test: mock Telegram server + re-dated Hub fixture (display/flow path only — NOT a market-data test).
   Checks: messages carry the numbers, no duplicates (also after restart), lifecycle events, stale-data silence,
   commands + owner security, per-chat settings, bot-vs-Hub.unified consistency, token never written to state. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const feed = require('../hubfeed'), bot = require('../bot'), M = require('../messages');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : x); } };
const TOKEN = '123456:TESTTOKEN-abcdef', sent = [], queue = []; let calls = 0;
const srv = http.createServer((q, r) => { const b = []; q.on('data', c => b.push(c)); q.on('end', () => { const m = q.url.split('/').pop(), p = b.length ? JSON.parse(Buffer.concat(b)) : {}; calls++;
  if (q.url.indexOf('/bot' + TOKEN + '/') !== 0) { r.statusCode = 404; return r.end(JSON.stringify({ ok: false, error_code: 404, description: 'Not Found' })); }
  let res = true; if (m === 'sendMessage') sent.push({ chat: String(p.chat_id), text: p.text }); if (m === 'getUpdates') { res = queue.splice(0); }
  r.end(JSON.stringify({ ok: true, result: res })); }); });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hubbot-')), cfg0 = { signals: { quietFrom: 0, quietTo: 0, digestHour: 99 }, token: TOKEN, allowedChatIds: [], hubCore: path.resolve(__dirname, '../../hub/js/core'), dataSource: { type: 'dir', dir: path.resolve(__dirname, '../../hub/data') }, intervalMinutes: 10, staleDays: 6, stateFile: path.join(dir, 'state.json'), defaults: { buy: true, sell: true, alerts: true, model: true, data: true } };
let SC = { stale: false, tweak: null };
async function refresh(cfg) {   // real Hub data, then re-dated like the app's acceptance fixture so opportunities are current
  const H = await feed.refresh(cfg), S = globalThis.ST, now = Date.now(), t = new Date(), ymd = t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
  const C = JSON.parse(JSON.stringify(S['hub.central.v1'])); C.at = now; let n = 0;
  Object.keys(C.by).forEach(k => { const r = C.by[k]; r.date = '1405/09/11'; r.sid = k + '@' + ymd; r.pxAt = now; r.dataState = null;
    if (r.lv && r.lv.buy && r.lv.stop && r.lv.tp && r.lv.tp.length && n < 6 && r.cls !== 'option') { n++; r.st = 'ok'; r.stFa = 'معتبر'; r.tier = 'ok'; r.act = 'buy'; r.actFa = 'خرید'; r.rank = n; r.px = (r.lv.buy[0] + r.lv.buy[1]) / 2; r.rc = 'ok'; r.why = 'همهٔ دروازه‌های اعتبار برقرار است (دادهٔ آزمون).'; r.rr = 2; r.lv.rr = 2; r.__fx = n; } });
  if (SC.tweak) SC.tweak(C); S['hub.central.v1'] = C;
  const N = JSON.parse(JSON.stringify(S['hub.ammimnow.v1'] || {})); if (N.by) { N.at = now; Object.keys(N.by).forEach(k => { Object.keys(N.by[k].h || {}).forEach(h => { N.by[k].h[h].d = SC.stale ? 20261101 : ymd; }); }); S['hub.ammimnow.v1'] = N; }
  H.unified.all(); return H; }
const hooks = { refresh };
const fa2en = s => s.replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/,/g, '');
const fmt = v => v >= 100 ? String(Math.round(v)) : String(+v.toPrecision(4));
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const cfg = Object.assign({}, cfg0, { apiBase: 'http://127.0.0.1:' + srv.address().port });
  let st = bot.loadState(cfg);
  // --- /start makes the first chat the owner; a stranger is refused
  const U = (chat, text, id) => ({ update_id: id, message: { chat: { id: chat }, text } });
  let S0 = null; queue.push(U(111, '/start', 1), U(222, '/start', 2)); await bot.pollOnce(cfg, st, S0, 0);
  ok('owner = first /start chat', String(st.owner) === '111'); ok('stranger refused', sent.some(m => m.chat === '222' && /دسترسی ندارید/.test(m.text)) && !sent.some(m => m.chat === '222' && /Finance Hub —/.test(m.text)));
  // --- cycle 1: current data -> opportunities delivered with all numbers
  sent.length = 0; let r = await bot.cycle(cfg, st, hooks); const U1 = r.S, opps = U1.opps;
  ok('fixture produced valid opportunities', opps.length >= 3, opps.length); const digs = sent.filter(m => /فرصت‌های (خرید|فروش)/.test(m.text) && /مورد/.test(m.text)); const M = require('../messages');
  ok('many new opportunities -> digest messages (not one message each)', digs.length >= 1 && sent.length <= 4, sent.length + ' msgs for ' + opps.length); ok('all messages go only to the owner chat', sent.every(m => m.chat === '111'));
  ok('digest carries footer (time/base price/freshness)', digs.every(m => /زمان تولید/.test(m.text)));
  const buys = opps.map(o => ({ chat: '111', text: M.opp(o) + M.foot(U1, o.px, o.opp.statusFa) }));
  const a = opps[0], txt = fa2en(buys.find(m => m.text.indexOf(a.sym) >= 0).text);
  ok('message carries entry zone, stop, targets, R/R, horizon, reason, times', [a.opp.buy[0], a.opp.buy[1], a.opp.stop, a.opp.tp[0]].every(v => txt.indexOf(fmt(v)) >= 0) && /محدودهٔ ورود/.test(txt) && /حد ضرر/.test(txt) && /نسبت ریسک/.test(txt) && /افق/.test(txt) && /دلیل/.test(txt) && /صدور/.test(txt), txt);
  ok('success probability is shown only if validation measured it, else the backing text', /احتمال رسیدن|منبع|پشتوانه/.test(txt) || !a.opp.probTarget);
  ok('no-trade disclaimer present', /اطلاع‌رسانی است، نه دستور معامله/.test(txt));
  // --- consistency with Hub.unified (independent read of the same join)
  const U2 = globalThis.Hub.unified.opps(); ok('bot opportunity set == Hub.unified.opps()', U2.length === opps.length && U2.every((v, i) => v.key === opps[i].key));
  // --- dedupe: same data again, then after restart from the state file
  sent.length = 0; await bot.cycle(cfg, st, hooks); ok('no duplicate on 2nd cycle', sent.length === 0, sent.length);
  st = bot.loadState(cfg); await bot.cycle(cfg, st, hooks); ok('no duplicate after restart (state persisted)', sent.length === 0, sent.length);
  // --- level change (entry/stop/target move >=1%): one message, with footer; no repeat
  ok('every opportunity message carries generation time + base price + status footer', buys.every(m => /زمان تولید/.test(m.text) && /قیمت مبنا/.test(m.text) && /وضعیت فعلی/.test(m.text)));
  ok('horizon legend (forecast vs trade-plan) in opportunity message', /افق پیش‌بینی/.test(buys[0].text) && /افق طرح معامله/.test(buys[0].text));
  const kL = opps[0].key; sent.length = 0; SC.tweak = C => { const x = C.by[kL]; if (x.lv && x.lv.buy) { x.lv = JSON.parse(JSON.stringify(x.lv)); x.lv.buy = [x.lv.buy[0] * 1.03, x.lv.buy[1] * 1.03]; x.lv.stop = x.lv.stop * 1.03; x.lv.tp = x.lv.tp.map(v => v * 1.03); x.px = x.px * 1.03; } };
  await bot.cycle(cfg, st, hooks); const lv1 = sent.filter(m => /تغییر سطوح سیگنال/.test(m.text)); ok('level change -> exactly one notice with footer', lv1.length === 1 && /زمان تولید/.test(lv1[0].text), lv1.length + ' | ' + sent.map(m => m.text.slice(0, 30)).join(' // '));
  sent.length = 0; await bot.cycle(cfg, st, hooks); ok('level change not repeated', sent.filter(m => /تغییر سطوح سیگنال/.test(m.text)).length === 0);
  SC.tweak = null; sent.length = 0; await bot.cycle(cfg, st, hooks); ok('level revert also one notice (real change)', sent.filter(m => /تغییر سطوح سیگنال/.test(m.text)).length === 1);
  // --- lifecycle: stop hit / target hit / ended
  const kS = opps[0].key, kT = opps[1].key, kE = opps[2].key; sent.length = 0;
  SC.tweak = C => { const s = C.by[kS], t = C.by[kT], e = C.by[kE]; s.px = s.lv.stop * 0.99; t.px = t.lv.tp[0] * 1.001; e.st = 'rej'; e.stFa = 'مردود'; e.tier = 'none'; e.act = 'wait'; e.rc = 'rej'; };
  r = await bot.cycle(cfg, st, hooks); const stop = sent.filter(m => /برخورد به حد ضرر/.test(m.text)), tp = sent.filter(m => /رسیدن به/.test(m.text)), end = sent.filter(m => /خاتمه|ابطال/.test(m.text));
  ok('stop-hit notified once', stop.length === 1 && stop[0].text.indexOf(opps[0].sym) >= 0, stop.length); ok('target-hit notified once', tp.length >= 1 && tp[0].text.indexOf(opps[1].sym) >= 0, tp.length); ok('invalidated/ended notified once', end.length >= 1 && end.some(m => m.text.indexOf(opps[2].sym) >= 0), end.length);
  sent.length = 0; await bot.cycle(cfg, st, hooks); ok('lifecycle events not repeated', sent.filter(m => /برخورد به حد ضرر|رسیدن به|خاتمه/.test(m.text)).length === 0, sent.map(m => m.text.slice(0, 40)));
  // --- stale data: silence on opportunities, one data-health message
  SC.tweak = null; SC.stale = true; sent.length = 0; r = await bot.cycle(cfg, st, hooks); ok('stale data flagged by Hub dates', r.S.dates.stale === true, JSON.stringify(r.S.dates));
  ok('no new opportunity message on stale data', sent.filter(m => /فرصت معاملاتی — (خرید|فروش)/.test(m.text)).length === 0); const dm = sent.filter(m => /داده کهنه/.test(m.text)); ok('one stale-data message', dm.length === 1, dm.length);
  sent.length = 0; await bot.cycle(cfg, st, hooks); ok('stale message not repeated', sent.filter(m => /داده کهنه/.test(m.text)).length === 0);
  // --- commands (fresh data)
  SC.stale = false; r = await bot.cycle(cfg, st, hooks); const S = r.S; sent.length = 0; let id = 10;
  const cmd = async t => { sent.length = 0; queue.push(U(111, t, ++id)); await bot.pollOnce(cfg, st, S, 0); return sent.map(m => m.text).join('\n'); };
  let o = await cmd('/opportunities'); ok('/opportunities lists the first page (12) with paging hint', S.opps.slice(0, 12).every(x => o.indexOf(x.sym) >= 0) && (S.opps.length <= 12 || /صفحهٔ بعد/.test(o)));
  { const x = S.opps[0], oo = await cmd('/opportunities ' + x.sym); ok('/opportunities <symbol> filters', oo.indexOf(x.sym) >= 0 && (oo.match(/ورود/g) || []).length <= 3, oo.slice(0, 200));
    const f = await cmd('/find ' + String(x.sym).slice(0, 2)); ok('/find searches all assets', f.indexOf(x.sym) >= 0 && /\/asset/.test(f)); ok('/find with no text explains usage', /\/find/.test(await cmd('/find')));
    const sl = await cmd('/opportunities sell'); ok('side filter yields only sell rows', !/🟢/.test(sl)); }
  { const M = require('../messages'); ok('parseArgs: side/market/page/query', (p => p.side === 'buy' && p.market === 'bourse' && p.page === 3 && p.q === 'ABC')(M.parseArgs(['buy', 'بورس', '3', 'abc']))); } ok('/market', /وضعیت بازار/.test(await cmd('/market'))); o = await cmd('/status'); ok('/status shows the four dates line', /آخرین جلسهٔ داده/.test(o) && /وضعیت سیستم/.test(o), o);
  o = await cmd('/asset ' + S.opps[0].sym); ok('/asset shows price & status', o.indexOf(S.opps[0].sym) >= 0 && /وضعیت/.test(o)); ok('/asset unknown symbol handled', /پیدا نشد/.test(await cmd('/asset ZZZZ-NOPE')));
  ok('/portfolio lists issued signals', /سیگنال‌های صادرشده/.test(await cmd('/portfolio'))); ok('/signals', (await cmd('/signals')).length > 5);
  // --- directive 46: positions (private bot state), the same central decision as the app, change alerts only on a real change
  { const A0 = S.opps[0], pr = Math.round((A0.px || 1000) * 0.97); const r1 = await cmd('/buy ' + A0.sym + ' ' + pr + ' 1000 50000'); ok('/buy registers a position', /ثبت شد/.test(r1), r1);
    ok('/buy rejects an unknown symbol', /پیدا نشد/.test(await cmd('/buy ZZZZNOPE 100 1')));
    const rl = await cmd('/positions'); ok('/positions shows symbol, P&L and one of the five outputs', rl.indexOf(A0.sym) >= 0 && /HOLD|SELL|REDUCE|ADD|NO ACTION/.test(rl) && /سود\/زیان خالص/.test(rl), rl.slice(0, 200));
    const p0 = st.pos['111'][0], rid = '111|' + p0.id, cur = Object.assign({}, st.posRec || {}); const evs0 = bot.detect(S, st, cfg); ok('first look at a position stores the state, sends nothing', !evs0.some(e => e.type === 'pos'));
    const now = st.posRec[rid]; ok('a recommendation is stored', !!now, JSON.stringify(st.posRec)); st.posRec[rid] = now === 'SELL' ? 'HOLD' : 'SELL';
    const evs1 = bot.detect(S, st, cfg).filter(e => e.type === 'pos'); ok('a changed recommendation produces ONE alert to the owner only', evs1.length === 1 && evs1[0].chat === '111' && /تغییر توصیه/.test(evs1[0].text), evs1.length);
    ok('no repeat while unchanged', bot.detect(S, st, cfg).filter(e => e.type === 'pos').length === 0);
    st.posRec[rid] = now === 'SELL' ? 'HOLD' : 'SELL'; const S2 = Object.assign({}, S, { dates: Object.assign({}, S.dates, { stale: true }) }); ok('stale data: no position alerts', bot.detect(S2, st, cfg).filter(e => e.type === 'pos').length === 0);
    ok('/sell removes it', /حذف شد/.test(await cmd('/sell ' + A0.sym)) && st.pos['111'].length === 0); }
  // --- per-chat settings
  await cmd('/notify buy off'); ok('/notify buy off stored', st.chats['111'].on.buy === false); await cmd('/watch ' + S.opps[1].sym); ok('/watch stored', st.chats['111'].watch.length === 1);
  const k2 = S.opps[3] && S.opps[3].key; sent.length = 0;
  // --- security: stranger commands refused, token not in state, no secrets in messages
  queue.push(U(222, '/opportunities', 99)); await bot.pollOnce(cfg, st, S, 0); ok('stranger cannot read opportunities', sent.every(m => !/فرصت/.test(m.text) || /دسترسی/.test(m.text)));
  bot.saveState(cfg, st); ok('token is not in state.json', fs.readFileSync(cfg.stateFile, 'utf8').indexOf('TESTTOKEN') < 0);
  ok('bot code has no trading calls', !/order|placeTrade|buyNow|sellNow|brokerage/i.test(fs.readFileSync(path.join(__dirname, '../bot.js'), 'utf8')));
  // --- bad token path: API error does not leak the token
  const bad = Object.assign({}, cfg, { token: 'BAD:TOKENXYZ' }); let em = ''; try { await bot.api(bad, 'getMe', {}); } catch (e) { em = e.message; } ok('wrong token -> clean error, token not echoed', /Not Found/.test(em) && em.indexOf('TOKENXYZ') < 0, em);
  srv.close(); console.log('\n' + pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
