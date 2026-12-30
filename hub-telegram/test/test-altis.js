'use strict';
/* Altis bot test (no network): the bot reads the same Altis files the app shows (market/data), shows orders only while they are valid,
   lists sells only on their day, sends each event once, and keeps working when Finance Hub fails. */
const fs = require('fs'), os = require('os'), path = require('path');
const AL = require('../altis'), bot = require('../bot'), J = require('../../market/jcal.js');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : x); } };
const DATA = path.resolve(__dirname, '../../market/data');
// a Tehran wall-clock time -> ms
const teh = (ymd, hh, mm) => Date.UTC(Math.floor(ymd / 1e4), Math.floor(ymd / 100) % 100 - 1, ymd % 100, hh, mm || 0) - 210 * 6e4;
const gOf = jdn => J.toG(jdn);

(async () => {
  const A = await AL.load({ altisDir: DATA });
  ok('loads forecast.json from the Altis data folder', A.F && Array.isArray(A.F.orders) && A.F.src && A.F.src.desk, A.err);
  const F = A.F, D = J.jd(F.src.desk.dataThrough), C = J.sessions(F.cal), NX = C.next(D), buys = F.orders.filter(o => o.kind === 'buy'), VX = t => AL.verdicts(F, t).buy;   // market/verdict.js: a name that is also on an open one-month list stands there only

  // 1) the buy list is an order only for the session after its data date, until the close
  const inSess = teh(gOf(NX), 10, 0), afterClose = teh(gOf(NX), 13, 0), dayAfter = teh(gOf(C.next(NX)), 10, 0);
  ok('desk live on its data day', AL.deskLive(F, teh(gOf(D), 20, 0)));
  ok('desk live in the next session before the close', AL.deskLive(F, inSess));
  ok('desk not live after that session closes', !AL.deskLive(F, afterClose));
  ok('desk not live a session later', !AL.deskLive(F, dayAfter));
  const kept = buys.filter(o => VX(inSess)[o.sym.replace(/\s/g, '')] && VX(inSess)[o.sym.replace(/\s/g, '')].frame === 'short');
  ok('live orders = the short buys whose verdict is «بخر» + alloc while live', AL.liveOrders(F, inSess).length === kept.length + F.orders.length - buys.length && kept.length <= buys.length);
  ok('only the allocation rule once the session passed', AL.liveOrders(F, dayAfter).every(o => o.kind === 'alloc'));

  const s1 = AL.signals(A, [], inSess);
  ok('/signals lists buy orders with entry range and sell rule', kept.length === 0 || (s1.includes('خرید ' + kept.sort((a, b) => a.rank - b.rank)[0].sym) && s1.includes('مهلت خرید: <b>تا ۱۲:۳۰ ' + AL.dayFa(NX)) && s1.includes('حداکثر <b>') && /فروش: پایانی \S+ ۱۴\d\d|فروش: پایانی \S+ [۰-۹]{4}/.test(s1)), s1.slice(0, 300));
  ok('/signals never promises profit', /تضمین نمی‌کند/.test(s1) && !/سود تضمینی (است|دارد)/.test(s1));
  const s2 = AL.signals(A, [], dayAfter);
  ok('stale buy list is not shown as orders', /گذشته است/.test(s2) && !/🟢 <b>خرید /.test(s2), s2.slice(0, 300));

  // 2) sells: only on their day; positions held before that are a summary, not an order
  // the first held name that is not to be bought again on its sale day (such a name is kept, not sold)
  const xOf = r => { let e = C.next(J.jd(r.date)), x = e; for (let k = 0; k < (r.horizon || 10); k++) x = C.next(x); return teh(gOf(x), 9, 30); };
  const op = (F.opens || []).find(r => !VX(xOf(r))[r.sym.replace(/\s/g, '')]);
  if (op) {
    let e = C.next(J.jd(op.date)), x = e; for (let k = 0; k < (op.horizon || 10); k++) x = C.next(x);
    const exitDay = teh(gOf(x), 9, 30), mid = teh(gOf(C.next(e)), 9, 30);
    ok('a sell is due on the horizon-th session after entry', AL.exitsDue(F, exitDay).some(r => r.sym === op.sym && r.due));
    ok('no sell due while held', AL.exitsDue(F, mid).every(r => !r.due) && AL.exitsDue(F, mid).length > 0);
    ok('/signals shows held positions as a summary, not as sell orders', /در حال نگه‌داری/.test(AL.signals(A, [], mid)) && !/🔴 <b>فروش /.test(AL.signals(A, [], mid)));
    const due0 = AL.exitsDue(F, exitDay).filter(r => r.due)[0]; ok('/signals shows the sell on its day', due0 && AL.signals(A, [], exitDay).includes('🔴 <b>فروش ' + due0.sym) && AL.signalOne(A, op.sym, exitDay).includes('🔴 <b>فروش ' + op.sym));
    const st = {}, ev1 = AL.detect(A, st, exitDay), ev2 = AL.detect(A, st, exitDay + 6e5);
    ok('sell-day event sent once', ev1.some(v => /^altis:exits:/.test(v.id) && v.type === 'sell') && !ev2.some(v => /^altis:exits:/.test(v.id)), ev1.map(v => v.id));
    ok('no sell event after the close', !AL.detect(A, {}, teh(gOf(x), 13, 0)).some(v => /^altis:exits:/.test(v.id)));
    ok('nothing after the horizon', AL.exitsDue(F, teh(gOf(C.next(x)), 9, 30)).every(r => r.sym !== op.sym || r.date !== op.date));
  }

  // 3) events: a new buy list once, stale data once per data date
  const st = {}, e1 = AL.detect(A, st, inSess), e2 = AL.detect(A, st, inSess + 6e5);
  ok('new buy list sent once while live', buys.length === 0 || (e1.some(v => v.id === 'altis:list:' + F.src.desk.dataThrough && v.type === 'buy') && !e2.some(v => /^altis:list:/.test(v.id))));
  ok('no buy-list event once the session passed', !AL.detect(A, {}, dayAfter).some(v => /^altis:list:/.test(v.id)));
  let k = NX; for (let i = 0; i < 2; i++) k = C.next(k); while (!J.trading(k)) k++;
  const late = teh(gOf(k), 10, 0), s3 = {}, x1 = AL.detect(A, s3, late), x2 = AL.detect(A, s3, late + 36e5);
  ok('stale data warned once when two finished sessions are missing', x1.some(v => /^altis:stale:/.test(v.id) && v.type === 'data') && !x2.some(v => /^altis:stale:/.test(v.id)), x1.map(v => v.id));
  ok('no stale warning one session after the data date', !AL.detect(A, {}, teh(gOf(C.next(NX)), 10, 0)).some(v => /^altis:stale:/.test(v.id)));

  // 4) options: orders only from a passed strategy, for the latest recorded session, until the next close
  const L0 = A.L || { stats: {} }, pk = Object.keys(L0.stats || {}).find(q => L0.stats[q].status === 'passed') || 'CoveredCall';
  const L = { asOf: 20261216, stats: Object.assign({}, L0.stats, { [pk]: Object.assign({}, (L0.stats || {})[pk], { status: 'passed', n: 40, expiries: 5, mean: 0.05, hit: 0.7 }) }),
    open: [{ k: pk, d: 20261216, uaS: 'فملی', size: 1000, s: ['ضملی1001'], t: ['C'], K: [30000], end: 20270120, o: [['base', 'buy', 28700], [0, 'sell', 900]], mx: 2200, ml: -27800, cost: 27906, qty: 12, days: 35 }] };
  const A2 = Object.assign({}, A, { L }), oIn = teh(20261219, 9, 0), oOut = teh(20261220, 9, 0);
  ok('option order shown while live', AL.optOrders(L, oIn).length === 1 && AL.options(A2, oIn).includes('ضملی1001'));
  ok('option order gone after the next session', AL.optOrders(L, oOut).length === 0);
  ok('failed strategy gives no order', AL.optOrders(Object.assign({}, L, { stats: { [pk]: { status: 'failed' } } }), oIn).length === 0);
  const os1 = {}; ok('option event once', AL.detect(A2, os1, oIn).some(v => v.id === 'altis:opt:20261216') && !AL.detect(A2, os1, oIn + 6e5).some(v => /^altis:opt:/.test(v.id)));
  const ot = AL.options(A2, oIn);
  ok('option steps say buy/sell, price limit and expiry', /بخرید<\/b> · سهم پایه <b>فملی/.test(ot) && /بفروشید<\/b> · <b>ضملی1001/.test(ot) && /سررسید/.test(ot));
  ok('option steps say how many, the limit price and the money of each leg, and the net per unit', /تعداد ۱ قرارداد/.test(ot) && /تعداد [۰-۹٬]+ سهم/.test(ot) && /قیمت حداکثر/.test(ot) && /قیمت حداقل/.test(ot) && /ریال پرداخت/.test(ot) && /ریال دریافت/.test(ot) && /خالص پرداختی هر واحد/.test(ot) && /حداکثر [۰-۹]+ واحد/.test(ot));

  // 5) other commands
  const fs1 = (F.fc || []).find(r => r.fam === 'stock');
  ok('/fc SYMBOL shows that asset', fs1 && AL.fc(A, [fs1.sym]).includes('پیش‌بینی ' + fs1.sym));
  ok('/fc home shows index and gold/fx', /شاخص/.test(AL.fc(A, [])) && /طلا/.test(AL.fc(A, [])));
  ok('/queue and /queue sq', /صف خرید/.test(AL.queue(A, [])) && /صف فروش/.test(AL.queue(A, ['sq'])));
  ok('/index shows correction probabilities', /احتمال اصلاح/.test(AL.index(A)) || !(F.risk && F.risk.cells));
  ok('/bonds without a cloud bond file says why', /TSETMC/.test(AL.bonds(Object.assign({}, A, { B: null }), inSess)));
  ok('/bonds with a file lists yields', /ytm|٪/.test(AL.bonds(Object.assign({}, A, { B: { session: { date: 20261216, jdate: '1405/09/25' }, akhza: [{ sym: 'اخزا123', mat: '1406/05/20', days: 240, ytm: 0.31 }] } }), inSess)));

  // 5) between the close and the new list: the stage in words, and the warning when it is late (market/chain.js)
  { const N = J.toG(NX), A0 = Object.assign({}, A, { K: null }), wait = AL.signals(A0, [], teh(N, 14, 0)); /* without the live note of today's own build */ ok('after the close /signals says the stage of the new list, not only that the old one ended', /فهرست تازه:/.test(wait) && /فیلترشکن/.test(wait), wait.slice(0, 500));
    const B = Object.assign({}, A, { K: { v: 1, due: N, desk: gOf(D), opt: gOf(D), stage: 'build', run: { at: new Date(teh(N, 13, 5)).toISOString() }, at: new Date(teh(N, 13, 5)).toISOString(), problems: [], closed: [] } });
    ok('… and that it is being built, with the time', /در حال ساخت/.test(AL.signals(B, [], teh(N, 13, 10))) && /۱۳:۲۳/.test(AL.signals(B, [], teh(N, 13, 10))));
    const st = {}, ids = (h, m, d) => AL.detect(A0, st, teh(d || N, h, m)).map(v => v.id).filter(x => /^altis:late:/.test(x)), n1 = ids(17, 30).length, n2 = ids(18, 1), n3 = ids(19, 0).length, n4 = ids(7, 35, gOf(C.next(NX))), n5 = ids(8, 0, gOf(C.next(NX))).length;
    ok('a late list is warned of once in the evening and once more before 08:30', n1 === 0 && n2.length === 1 && n3 === 0 && n4.length === 1 && n5 === 0, [n1, n2, n3, n4, n5]);
    const Z = Object.assign({}, A, { K: { v: 1, at: new Date(teh(N, 9, 0)).toISOString(), desk: gOf(D), stage: 'bad', why: 'x', problems: [{ code: 'count', why: 'x' }], closed: [], replay: { ok: false, at: 'r1', why: 'y' } } }), z = {}, z1 = AL.detect(Z, z, teh(N, 9, 30)).map(v => v.id), z2 = AL.detect(Z, z, teh(N, 9, 40)).map(v => v.id);
    ok('a list that failed its check, and a failed nightly test, are told once', ['altis:bad:' + gOf(D), 'altis:replay:r1'].every(i => z1.includes(i) && !z2.includes(i)), [z1, z2]); }

  // 6) the bot: Altis commands answer; a Finance Hub failure no longer stops the cycle
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'altisbot-')), cfg = Object.assign(bot.loadConfig(path.join(dir, 'none.json')), { token: '1:x', stateFile: path.join(dir, 'state.json'), altisDir: DATA, allowedChatIds: ['7'], codalWatch: false, apiBase: 'http://127.0.0.1:9' });
  const st6 = bot.loadState(cfg), msg = t => ({ chat: { id: 7 }, text: t });
  let r; try { r = await bot.cycle(cfg, st6, { refresh: async () => { throw new Error('hub down'); }, altis: async () => A }); } catch (e) { r = e; }
  ok('cycle survives a Finance Hub failure', r && r.S && r.S.hubOk === false && r.S.altis === A, r && r.message);
  for (const c of ['/signals', '/fc', '/queue', '/index', '/options', '/bonds', '/status', '/help', '/hub']) { const t = await bot.onMessage(cfg, st6, r.S, msg(c)); ok(c + ' answers', typeof t === 'string' && t.length > 20 && !/^خطا/.test(t), t && t.slice(0, 120)); }
  ok('/status names the Altis data date', (await bot.onMessage(cfg, st6, r.S, msg('/status'))).includes(F.src.desk.dataThrough));
  ok('state holds no token', !fs.readFileSync(cfg.stateFile, 'utf8').includes('1:x'));

  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
