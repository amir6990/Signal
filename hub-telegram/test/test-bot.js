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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hubbot-')), cfg0 = { signals: { quietFrom: 0, quietTo: 0, digestHour: 99 }, token: TOKEN, allowedChatIds: [], hubCore: path.resolve(__dirname, '../../hub/js/core'), dataSource: { type: 'dir', dir: path.resolve(__dirname, '../../hub/data'), noRaw: true }, intervalMinutes: 10, staleDays: 6, stateFile: path.join(dir, 'state.json'), defaults: { buy: true, sell: true, alerts: true, model: true, data: true } };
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
  { const dk = sent.filter(m => /میز اقدام به‌روز شد/.test(m.text)); ok('new action desk announced once, with its top ranked items', dk.length === 1 && U1.desk.strict.slice(0, 3).every(x => dk[0].text.indexOf(x.sym) >= 0) && !/عدم اقدام/.test(dk[0].text), dk.length); }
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
  sent.length = 0; await bot.cycle(cfg, st, hooks); ok('stale message not repeated', sent.filter(m => /داده کهنه/.test(m.text)).length === 0); ok('desk announcement not repeated', !sent.some(m => /میز اقدام به‌روز شد/.test(m.text)));
  // --- commands (fresh data)
  SC.stale = false; r = await bot.cycle(cfg, st, hooks); const S = r.S; sent.length = 0; let id = 10;
  const cmd = async t => { sent.length = 0; queue.push(U(111, t, ++id)); await bot.pollOnce(cfg, st, S, 0); return sent.map(m => m.text).join('\n'); };
  // /opportunities shows the published action desk (the app's «میز اقدام»), ranked, never the old engine's labels
  ok('desk loaded from actiondesk.json', !!(S.desk && S.desk.strict.length && S.desk.buy.length), S.desk && S.desk.kinds);
  ok('desk lists keep the app ranking', ['strict', 'buy'].every(k => S.desk[k].every((x, i, a) => !i || a[i - 1].rank <= x.rank)));
  let o = await cmd('/opportunities'); ok('/opportunities lists the first desk page (8) with paging hint', S.desk.strict.slice(0, 8).every(x => o.indexOf(x.sym) >= 0) && (S.desk.strict.length <= 8 || /صفحهٔ بعد/.test(o)) && /میز اقدام/.test(o), o.slice(0, 300));
  ok('/opportunities never lists a «عدم اقدام» item', !/عدم اقدام/.test(o));
  { const y = S.desk.strict.find(x => x.kind !== 'alloc') || S.desk.strict[0], oo = await cmd('/opportunities ' + y.sym); ok('/opportunities <symbol> filters the desk', oo.indexOf(y.sym) >= 0 && (oo.match(/^\s*\d|^[۰-۹]+\./gm) || []).length <= 3, oo.slice(0, 200)); }
  { const t = await cmd('/trades'); ok('/trades lists queue-buy trades with time exit and no invented stop/target', S.desk.buy.slice(0, 8).every(x => t.indexOf(x.sym) >= 0) && /خروج: زمانی پس از/.test(t) && /آزموده نشده، تعیین نمی‌شود/.test(t), t.slice(0, 300));
    const b = S.desk.buy[0], d = await cmd('/desk ' + b.sym); ok('/desk <symbol> shows why, validation and data date', d.indexOf(b.sym) >= 0 && /اعتبارسنجی/.test(d) && /داده تا/.test(d), d.slice(0, 300));
    ok('/desk unknown symbol handled', /در میز اقدام نیست/.test(await cmd('/desk ZZZZ-NOPE')));
    const sq = await cmd('/opportunities sell'); ok('desk side filter: sell shows only sell-queue warnings', !/🟢|🔷/.test(sq) && (!S.desk.kinds.sq || /🔴/.test(sq)), sq.slice(0, 200)); }
  { const M = require('../messages'), noDesk = Object.assign({}, S, { desk: null }); ok('without a desk file the desk list says it is unavailable (the bot then uses the engine list)', M.deskList(noDesk, [], 'strict').indexOf('در دسترس نیست') >= 0); }
  { const x = S.opps[0] || S.assets[0];
    const f = await cmd('/find ' + String(x.sym).slice(0, 2)); ok('/find searches all assets', f.indexOf(x.sym) >= 0 && /\/asset/.test(f)); ok('/find with no text explains usage', /\/find/.test(await cmd('/find')));
    const sl = await cmd('/opportunities sell'); ok('side filter yields only sell rows', !/🟢/.test(sl)); }
  { const M = require('../messages'); ok('parseArgs: side/market/page/query', (p => p.side === 'buy' && p.market === 'bourse' && p.page === 3 && p.q === 'ABC')(M.parseArgs(['buy', 'بورس', '3', 'abc']))); } ok('/market', /وضعیت بازار/.test(await cmd('/market'))); o = await cmd('/status'); ok('/status shows the stock session apart from the Hub date', /آخرین جلسهٔ بورس در سامانه/.test(o) && /آخرین دادهٔ پیش‌بینی‌های Hub/.test(o) && /وضعیت سیستم/.test(o) && !/آخرین جلسهٔ داده:/.test(o), o);
  o = await cmd('/asset ' + S.opps[0].sym); ok('/asset shows price & status', o.indexOf(S.opps[0].sym) >= 0 && /وضعیت/.test(o)); ok('/asset unknown symbol handled', /پیدا نشد/.test(await cmd('/asset ZZZZ-NOPE')));
  ok('/issued lists issued signals', /سیگنال‌های صادرشده/.test(await cmd('/issued'))); ok('/signals', (await cmd('/signals')).length > 5);
  // --- no holdings in the bot: the position commands are gone and old holdings are dropped from the state
  ok('/buy, /sell, /positions and /portfolio are not commands any more', !/\/(buy|sell|positions|portfolio)\b/.test(await cmd('/help')), await cmd('/help'));
  { const f = path.join(dir, 'old.json'); fs.writeFileSync(f, JSON.stringify({ owner: 111, chats: {}, sent: {}, sig: {}, offset: 0, last: {}, pos: { '111': [{ sym: 'AAA' }] }, posRec: { x: 'HOLD' }, pfSealed: { v: 1, ct: 'x' }, pa: {} })); const o = bot.loadState({ stateFile: f }); ok('holdings of an older bot state are dropped on load', !o.pos && !o.posRec && !o.pfSealed && !o.pa && o.owner === 111); }
  // --- per-chat settings
  await cmd('/notify buy off'); ok('/notify buy off stored', st.chats['111'].on.buy === false); await cmd('/watch ' + S.opps[1].sym); ok('/watch stored', st.chats['111'].watch.length === 1);
  const k2 = S.opps[3] && S.opps[3].key; sent.length = 0;
  // --- security: stranger commands refused, token not in state, no secrets in messages
  queue.push(U(222, '/opportunities', 99)); await bot.pollOnce(cfg, st, S, 0); ok('stranger cannot read opportunities', sent.every(m => !/فرصت/.test(m.text) || /دسترسی/.test(m.text)));
  bot.saveState(cfg, st); ok('token is not in state.json', fs.readFileSync(cfg.stateFile, 'utf8').indexOf('TESTTOKEN') < 0);
  ok('bot code has no trading calls', !/order|placeTrade|buyNow|sellNow|brokerage/i.test(fs.readFileSync(path.join(__dirname, '../bot.js'), 'utf8')));
  // --- live listener: a command that arrives while it runs is answered within a second or two; it ends by itself at maxMs
  { sent.length = 0; const t0 = Date.now(); let seen = 0; const iv = setInterval(() => { if (!seen && sent.length) seen = Date.now() - t0; }, 50);
    setTimeout(() => queue.push(U(111, '/status', ++id)), 1200);
    const lr = await bot.live(cfg, st, { maxMs: 4000, cycleMs: 3600000, pollSeconds: 1, hooks, log: () => {} }); clearInterval(iv);
    ok('live listener ends at maxMs', Date.now() - t0 >= 3500 && Date.now() - t0 < 9000, Date.now() - t0);
    ok('live listener answered a command that arrived mid-run', lr.handled >= 1 && sent.some(m => /وضعیت سیستم/.test(m.text)), JSON.stringify(sent.map(m => m.text.slice(0, 30))));
    ok('live listener answer latency is small (poll loop, not a cycle)', seen > 0 && seen < 4000, seen); }
  // --- daily desk job: a failed day keeps the old desk and the summary says why; a passed day says nothing extra
  { const H2 = await feed.refresh(cfg), asOf = ST['hub.actiondesk.v1'].meta.asOf;
    ST['hub.deskstatus.v1'] = { ok: false, at: '2026-12-14T12:00:00Z', code: 'coverage', deskAsOf: asOf, fa: 'میز اقدام امروز منتشر نشد: تعداد نمادهای معامله‌شده کمتر از معمول بود.' };
    const S2 = feed.snapshot(H2); ok('failed daily job is shown with the old desk', M.deskSummary(S2).some(l => /منتشر نشد/.test(l)));
    ST['hub.deskstatus.v1'] = { ok: true, at: '2026-12-14T12:00:00Z', deskAsOf: asOf }; ok('passed daily job adds no warning', !M.deskSummary(feed.snapshot(H2)).some(l => /منتشر نشد/.test(l)));
    ST['hub.deskstatus.v1'] = { ok: false, code: 'fetch', deskAsOf: '2026-01-01', fa: 'میز اقدام امروز منتشر نشد: x' }; ok('an old failure about another desk is not shown', !M.deskSummary(feed.snapshot(H2)).some(l => /منتشر نشد/.test(l)));
    delete ST['hub.deskstatus.v1']; }
  // --- Codal from the PC: once a day while nothing arrived, once per 26-hour silence, once when back; quiet on Thu/Fri and at night
  { const sc = {}, mon10 = Date.parse('2026-12-14T06:30:00Z');            // Monday 10:00 Tehran
    let e = bot.codalCheck(sc, null, mon10); ok('codal: never received → one warning', e.length === 1 && /هنوز از رایانهٔ شما نرسیده/.test(e[0].text) && e[0].id === 'codal:none:2026-12-14');
    e = bot.codalCheck(sc, null, Date.parse('2026-12-17T06:30:00Z')); ok('codal: Thursday → no warning', e.length === 0);
    e = bot.codalCheck(sc, null, Date.parse('2026-12-14T20:00:00Z')); ok('codal: 23:30 Tehran → no warning', e.length === 0);
    const fresh = { at: '2026-12-14T05:00:00Z', reach: 'ok', symbols: 40 };
    e = bot.codalCheck(sc, fresh, mon10); ok('codal: fresh status → nothing', e.length === 0);
    const tue = Date.parse('2026-12-15T09:00:00Z');                       // 28 h later
    e = bot.codalCheck(sc, fresh, tue); ok('codal: 28 h silence → stale warning', e.length === 1 && /کهنه/.test(e[0].text) && e[0].id === 'codal:stale:' + Date.parse(fresh.at) && sc.codal.stale === true);
    e = bot.codalCheck(sc, { at: '2026-12-15T08:50:00Z', reach: 'ok', symbols: 41 }, tue + 6e5); ok('codal: back → one message', e.length === 1 && /دوباره/.test(e[0].text) && sc.codal.stale === false);
    ok('codal: no symbol or token in the warnings', !/token|ghp_/.test(JSON.stringify(e))); }
  // --- the newer desk wins: the Altis engine desk (relayed sessions) over a Finance Hub desk stuck at an older session
  { const mk = (asOf, n) => ({ meta: { asOf, dataThrough: 'd' + asOf }, items: Array.from({ length: n }, (_, i) => ({ sym: 'S' + i, list: 'strict', kind: 'bq', rank: i + 1 })) });
    let P = feed.pickDesk({ desk: mk('2026-12-14', 3) }, { ok: false, code: 'no-overview', fa: 'old' }, { desk: mk('2026-12-21', 5) }, { ok: true, code: 'no-new-session', fa: 'closed' });
    ok('desk: the later Altis desk is shown, with its own status', P.src === 'altis' && P.desk.meta.asOf === '2026-12-21' && P.status.fa === 'closed');
    P = feed.pickDesk({ desk: mk('2026-12-21', 3) }, null, { desk: mk('2026-12-21', 5) }, null); ok('desk: a tie keeps the Finance Hub desk', P.src === 'hub');
    P = feed.pickDesk({ desk: mk('2026-12-21', 3) }, null, { desk: { meta: { asOf: 'x' }, items: [] } }, null); ok('desk: a broken Altis date never wins', P.src === 'hub');
    const td = fs.mkdtempSync(path.join(os.tmpdir(), 'altdesk-'));
    fs.writeFileSync(path.join(td, 'actiondesk.json'), JSON.stringify({ publishedAt: '2026-12-25T12:00:00Z', stores: { 'hub.actiondesk.v1': Object.assign(mk('2026-12-28', 4), { noSig: [], models: { a: 1 } }) } }));
    fs.writeFileSync(path.join(td, 'desk-status.json'), JSON.stringify({ ok: true, code: 'no-new-session', deskAsOf: '2026-12-28', fa: 'جلسهٔ تازه‌ای نبود' }));
    const St = await feed.readStores({ type: 'dir', dir: path.resolve(__dirname, '../../hub/data'), altisDeskDir: td });
    ok('desk: readStores swaps in the newer desk and its status', St['hub.actiondesk.v1'].meta.asOf === '2026-12-28' && St['hub.deskstatus.v1'].code === 'no-new-session');
    const K = { asOf: '2026-12-21', dataThrough: '۱۴۰۵/۰۹/۳۰', strict: [], buy: [], kinds: {}, noSig: 0 };
    ok('desk: a closed day is no "behind" warning', !M.deskAge({ desk: Object.assign({}, K, { job: { ok: true, code: 'no-new-session', deskAsOf: '2026-12-21' } }), dates: { lastData: 20261225 } }));
    ok('desk: crypto on a Friday is no "behind" warning', !M.deskAge({ desk: K, dates: { lastData: 20261225 } }));
    ok('desk: a session that did not arrive is a warning', /جلسهٔ تازه‌تر/.test(M.deskAge({ desk: Object.assign({}, K, { job: { ok: false, code: 'missing-session', deskAsOf: '2026-12-21' } }) }) || ''));
    const L = M.deskSummary({ desk: Object.assign({}, K, { job: { ok: true, code: 'no-new-session', deskAsOf: '2026-12-21', fa: 'بازار بسته' } }) }).join('\n');
    ok('desk: summary shows the closed-day note without a warning sign', /ℹ️ بازار بسته/.test(L) && !/⚠️/.test(L), L); }
  // --- bad token path: API error does not leak the token
  const bad = Object.assign({}, cfg, { token: 'BAD:TOKENXYZ' }); let em = ''; try { await bot.api(bad, 'getMe', {}); } catch (e) { em = e.message; } ok('wrong token -> clean error, token not echoed', /Not Found/.test(em) && em.indexOf('TOKENXYZ') < 0, em);
  srv.close(); console.log('\n' + pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
