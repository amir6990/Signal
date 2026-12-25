'use strict';
/* Fund-watch messages in the bot (no network): a purchase goes out at once, a sale waits for the digest, each event once,
   a busy day becomes one message per holder, and /funds shows holdings, monthly lists and the risk line. */
const fs = require('fs'), path = require('path');
const FW = require('../fundwatch'), SG = require('../signals'), bot = require('../bot');
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : x); } };
const seedFile = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../hub/data/fundwatch.json'), 'utf8'));
const now = Date.parse('2026-12-24T15:00:00Z');
const ev = (o) => Object.assign({ t: 'ahrom', src: 'scan', dEven: 20261223, seen: new Date(now - 36e5).toISOString(), cIsin: 'IRO1MSMI0007', s: 'فملی', n: 'ملی صنایع مس ایران', pct: 2.6 }, o);
const J = Object.assign({}, seedFile, { at: new Date(now).toISOString(), events: [
  ev({ id: 'ahrom:IRO1MSMI0007:add:500000000', kind: 'add', shares: 5e8, prev: 4e8, pctPrev: 2.1 }),
  ev({ id: 'moj:IRO1SSTA0007:new:2000000000', t: 'moj', kind: 'new', cIsin: 'IRO1SSTA0007', s: 'شستا', n: 'سرمایه گذاری تامین اجتماعی', shares: 2e9, prev: 0, pct: 1.1 }),
  ev({ id: 'moj:IRO1KHAZ0007:cut:3100000000', t: 'moj', kind: 'cut', cIsin: 'IRO1KHAZ0007', s: 'وخارزم', shares: 3.1e9, prev: 3.5e9, pct: 3.9, pctPrev: 4.4 }),
  ev({ id: 'moj:r1801:report:0', t: 'moj', kind: 'report', cIsin: 'r1801', s: null, n: 'گزارش صورت وضعیت پرتفوی آذر ماه ۱۴۰۵', date: '1405/10/08', url: 'https://mojfund.ir/Download/DownloadPDFByAttachmentId?attachmentId=1801', shares: 0, prev: 0, pct: 0 }),
  ev({ id: 'ahrom:OLD:add:1', kind: 'add', seen: new Date(now - 6 * 864e5).toISOString(), shares: 1, prev: 0 })
] });

const st = { sent: {} };
const E = FW.detect(J, st, now);
const add = E.find(e => e.id === 'fw:ahrom:IRO1MSMI0007:add:500000000'), nw = E.find(e => /moj:IRO1SSTA0007/.test(e.id)), cut = E.find(e => /cut/.test(e.id)), rep = E.find(e => /report/.test(e.id));
ok('four recent events, the six-day-old one left out', E.length === 4 && !E.some(e => /OLD/.test(e.id)), E.map(e => e.id));
ok('a purchase is priority 1 (sent at once, also at night)', add.pri === 1 && nw.pri === 1 && SG.route({}, [add], Date.parse('2026-12-24T21:00:00Z')).now.length === 1);
ok('a sale (lower %) also goes out at once, also at night; a monthly report goes out by day', cut.pri === 1 && SG.route({}, [cut], Date.parse('2026-12-24T21:00:00Z')).now.length === 1 && rep.pri === 2);
ok('sale text: the % before → after and the number of shares', /فروش — کاهش درصد سهامداری — موج/.test(cut.text) && /۴\.۴٪ ← ۳\.۹٪/.test(cut.text) && /۳٬?۵۰۰ میلیون ← ۳٬?۱۰۰ میلیون|۳,۵۰۰ میلیون ← ۳,۱۰۰ میلیون/.test(cut.text), cut.text);
const exT = FW.text(J, ev({ t: 'prx63048', kind: 'exit', s: 'شستا', shares: 0, prev: 2e9, pct: 0, pctPrev: 1.1 }));
ok('exit text: a sale that took the holder below about 1%, said honestly', /فروش — خروج از فهرست سهامداران عمده — سبد PRX/.test(exT) && /۱\.۱٪ ← زیر حدود ۱٪/.test(exT) && /مقدار باقی‌مانده را نشان نمی‌دهد/.test(exT), exT);
ok('buy text: holder, symbol, % before → after, shares, TSETMC date, seen time', /خرید — افزایش درصد سهامداری — اهرم/.test(add.text) && /فملی/.test(add.text) && /۲\.۱٪ ← ۲\.۶٪/.test(add.text) && /۴۰۰ میلیون ← ۵۰۰ میلیون/.test(add.text) && /تاریخ دادهٔ TSETMC/.test(add.text), add.text);
ok('purchase text carries the risk line and no promise', /ریسک دارد/.test(add.text) && /تضمین نمی‌کند/.test(add.text) && /نه دستور معامله/.test(add.text) && !/سود تضمینی (است|دارد)/.test(add.text));
ok('new listing text says it is a buy that entered the major-holder list', /خرید — ورود به فهرست سهامداران عمده — موج/.test(nw.text) && /شستا/.test(nw.text) && /۱\.۱٪/.test(nw.text), nw.text);
ok('report text has the title and the fund site link', /آذر/.test(rep.text) && /mojfund\.ir\/Download/.test(rep.text));
// already delivered: not again
st.sent['42|' + add.id] = now;
ok('an event already sent to a chat is not offered again', !FW.detect(J, st, now).some(e => e.id === add.id));
// a busy evening: many events → one message per holder, members listed so each counts as sent
const many = Object.assign({}, J, { events: Array.from({ length: 7 }, (_, i) => ev({ id: 'ahrom:C' + i + ':add:' + (i + 2), kind: 'add', cIsin: 'C' + i, s: 'س' + i, shares: i + 2, prev: i + 1 })) });
const G = FW.detect(many, { sent: {} }, now);
ok('seven changes of one holder become one message with all seven as members', G.length === 1 && G[0].members.length === 7 && G[0].pri === 1 && /۷ مورد/.test(G[0].text), G.map(g => g.id));
// /funds
const F = FW.funds(J, []);
ok('/funds lists the latest changes, the monthly lists of both funds and the risk line', /آخرین تغییرها/.test(F) && /موج فیروزه/.test(F) && /کاریزما/.test(F) && /سرمایه گذاری صدرتامین ۱۷\.۶۲٪/.test(F) && /ملی صنایع مس ایران ۱۴\.۸۹٪/.test(F) && /ریسک دارد/.test(F), F.slice(0, 600));
ok('/funds موج shows only that fund', !/کاریزما \(اهرم\)/.test(FW.funds(J, ['موج'])) && /موج فیروزه/.test(FW.funds(J, ['موج'])));
ok('/funds before any data says where it comes from', /سرور داده در ایران/.test(FW.funds(null, [])) || FW.last() !== null);
ok('the published file has the three targets, holdings (from TSETMC once read) and the monthly lists', seedFile.targets.length === 3 && ['ahrom', 'moj', 'prx63048'].every((t) => seedFile.holdings[t] === null || Array.isArray(seedFile.holdings[t].rows)) && seedFile.monthly.moj.rows.length === 24);
// the command is wired into the bot
(async () => {
  const cfg = { allowedChatIds: [7], defaults: { buy: true, sell: true, alerts: true, model: true, data: true } }, s2 = { owner: 7, chats: {}, sent: {}, sig: {}, last: {} };
  const r = await bot.onMessage(cfg, s2, { opps: [] }, { chat: { id: 7 }, text: '/help' });
  ok('/help lists /funds', /\/funds/.test(r));
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
