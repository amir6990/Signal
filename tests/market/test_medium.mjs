// The weekly medium-term list: which lists are open and when (market/medium.js), the page's section and Excel sheets, the bot's
// messages (hub-telegram/medium.js) and what forecast.mjs copies. No network. Usage: node tests/market/test_medium.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const J = require('../../market/jcal.js'), MD = require('../../market/medium.js'), BOT = require('../../hub-telegram/medium.js');
const FC = await import(path.join(ROOT, 'scripts', 'market', 'forecast.mjs'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/market/engine/desk/medium-record.json'), 'utf8'));
const items = (k) => Array.from({ length: k }, (_, i) => ({ s: 'نماد' + i, c: String(1000 + i), p: 1000 + i, v: 1e11 - i * 1e8 }));
const med = { v: 1, rule: { H: 20, win: 7, share: 0.2, cost: 0.0125 }, rec, stop: null, lists: [{ d: 20261219, of: 400, miss: 0, items: items(30) }, { d: 20261226, of: 414, miss: 8, items: items(45) }] };
const cal = { s: [20261213, 20261214, 20261215, 20261216, 20261219, 20261220, 20261221, 20261226], q: [] };   // 1405/10/01 and 10/02 had no session
const at = (ymd, h, m) => Date.UTC(Math.floor(ymd / 1e4), Math.floor(ymd / 100) % 100 - 1, ymd % 100, h, m) - 210 * 6e4, j = (k) => J.toJ(k);
const V = (now, o) => MD.view(Object.assign({}, med, o), { now, cal });

let v = V(at(20261226, 18, 0)), a = v.lists[0], z = v.lists[1];
ok(j(a.D) === '1405/10/05' && j(a.e) === '1405/10/06' && j(a.w) === '1405/10/14' && a.buy && a.left === 7, 'buying period: the 7 sessions after the list, 1405/10/06 to 10/14, all 7 open on the list day');
ok(J.exit(J.sessions(cal), a.D, 21) === a.x && j(a.x) === '1405/11/04', 'one sale date for every buying day: the 21st session after the list');
ok(j(z.e) === '1405/09/29' && z.buy && j(z.w) === '1405/10/09' && z.left === 4, 'the older list: the two market holidays are not counted, 4 sessions left');
ok(v.open.length === 2 && v.open[0] === a, 'the newest list comes first');
ok(V(at(20261227, 11, 0)).lists[0].left === 7 && V(at(20261227, 12, 31)).lists[0].left === 6, "a session counts until 12:30 of its own day");
const wd = J.toG(a.w); v = V(at(wd, 12, 0));
ok(v.lists[0].buy && v.lists[0].left === 1 && !V(at(wd, 12, 30)).lists[0].buy, 'the last buying session ends at 12:30');
v = V(at(J.toG(a.x), 9, 0)); ok(v.lists[0].sell && !v.lists[0].buy && v.lists[0].toSale === 0 && !V(at(J.toG(a.x + 1), 9, 0)).lists.some((q) => q.D === a.D), 'sale day is announced on the day and the list is gone after it');
ok(j(V(at(20261226, 18, 0)).next) === '1405/10/12' && j(V(at(20261231, 9, 0)).next) === '1405/10/12', 'the next list is drawn after the first session of the next week');
ok(MD.view(null, { now: 0 }) === null && MD.view({ rule: null }, { now: 0 }) === null, 'without data there is no section');

/* the page */
const X = { b: (x, c) => '<b class="' + (c || '') + '">' + x + '</b>', fa: (x) => String(x), num: (x, d) => (typeof x === 'number' ? x.toFixed(d || 0) : '—'), pct: (x, d) => (x * 100).toFixed(d == null ? 2 : d) + '%', esc: (x) => String(x).replace(/</g, '&lt;'), tone: () => '', toman: (x) => String(x),
  symCell: (s) => '<i>' + s + '</i>', row: (s) => (s === 'نماد0' ? { p: 1100, n: 'شرکت' } : null), panel: () => '<svg/>', S: { open: {} },
  tbl: (c, R, ex, rk) => '<table>' + R.map((r, i) => '<tr data-k="' + (rk ? rk(r, i) : '') + '">' + c.map((q) => '<td>' + q.f(r, i) + '</td>').join('') + '</tr>' + (ex ? ex(r, i, c.length) : '')).join('') + '</table>' };
v = V(at(20261226, 18, 0)); let h = MD.html(v, X, '');
ok(h.includes('1405/10/06') && h.includes('1405/10/14') && h.includes('1405/11/04') && h.includes('7 جلسه مانده'), 'the section gives the first and last buying day, the sale date and the sessions left');
ok((h.match(/data-k="m0\d+"/g) || []).length === 20 && h.includes('همهٔ 45 نماد'), 'twenty names first, the rest behind one button');
ok(h.includes('فهرست هفتهٔ قبل') && !h.includes('undefined') && !h.includes('NaN') && !/\[object/.test(h), 'the older open list is folded under it; nothing undefined on the page');
ok(h.includes('سقف قیمت') && h.includes('هیچ شرط لغو یا حد ضرری آزموده نشده') && h.includes('کنار گذاشته شد') && h.includes('8 جلسه از ۲۰ جلسهٔ'), 'price limit, cancelling, the dropped six-month version and the missing flow sessions are said');
{ const m2 = JSON.parse(JSON.stringify(med)); m2.lists[1].cut = { d: 20261229, s: ['صندوق‌الف', 'صندوق‌ب'] }; const g = MD.html(MD.view(m2, { now: at(20261226, 18, 0), cal }), X, '');
  ok(g.includes('2 صندوق درآمد ثابت از این فهرست برداشته شد: صندوق‌الف، صندوق‌ب') && !h.includes('برداشته شد') && h.includes('صندوق‌های درآمد ثابت و اوراق نیستند'), 'fixed-income funds struck off a list are named under it, and only there');
  const live = JSON.parse(fs.readFileSync(path.join(ROOT, 'market/data/engine/medium.json'), 'utf8')), py = fs.readFileSync(path.join(ROOT, 'scripts/market/engine/desk/fixedinc.py'), 'utf8'), fixed = new Set((py.match(/'\d{10,}'/g) || []).map((q) => q.slice(1, -1)));
  ok(fixed.size === 36 && live.lists.every((L) => L.end || L.items.every((q) => !fixed.has(String(q.c)))), 'no fixed-income fund or bond on a published list that is still open'); }
{ const g = MD.html(MD.view(Object.assign({}, med, { gap: [20261215, 20261216] }), { now: at(20261226, 18, 0), cal }), X, ''); ok(g.includes('دادهٔ ناقص') && g.includes('1405/09/24، 1405/09/25') && !h.includes('دادهٔ ناقص'), 'a session whose flows reached no store is named on the page, and only then'); }
X.S.open = { m0all: true, m03: true }; h = MD.html(v, X, ''); ok((h.match(/data-k="m0\d+"/g) || []).length === 45 && h.includes('<svg/>'), 'all names and the chart of one row open on a tap'); X.S.open = {};
ok(MD.html(V(at(20261226, 18, 0), { stop: { n: 13, adv: -0.012 }, lists: [] }), X, '').includes('متوقف شد'), 'a stopped signal says so');
h = MD.html(V(at(wd, 13, 0)), X, 'sell'); ok(h.includes('فروش میان‌مدت') && !h.includes('خرید میان‌مدت ·'), 'the sell filter shows only the sale dates');
const SH = MD.sheets(v, X); ok(SH.length === 3 && SH[0][2].length === 75 && SH[0][2][0].length === SH[0][1].length && SH[1][2].length === 7 && SH[2][2].length === rec.methods.length, 'Excel: the lists, the test by buying day and every method tried');
ok(SH.every((s) => s[2].every((r) => r.length === s[1].length)), 'Excel: every row has as many cells as the header');

/* the record says what the plan asked for */
ok(rec.rows.length === 7 && rec.rows.every((r) => ['pre', 'y1400', 'm12'].every((e) => r[e].net > 0 && r[e].exc > 0) && r.p <= 0.05 && r.p1400 <= 0.05), 'record: every buying day is positive and ahead of the other shares in all three periods, corrected p within 5%');

/* the bot */
const F = { med, cal }; let t = BOT.short(F, at(20261226, 18, 0)).join('\n');
ok(t.includes('۱۴۰۵/۱۰/۰۶') && t.includes('۱۴۰۵/۱۰/۱۴') && t.includes('/medium'), 'bot: /signals carries the dates and points to /medium');
t = BOT.full(F, [], at(20261226, 18, 0)); ok(t.includes('/medium 2') && t.length < 4000 && (t.match(/^[۰-۹]+\. /gm) || []).length === 40, 'bot: /medium is paged and fits one message');
ok(BOT.full(F, ['2'], at(20261226, 18, 0)).includes('فهرست شنبه ۱۴۰۵/۰۹/۲۸') && !/undefined|NaN/.test(t), 'bot: the second page goes on to the older list');
ok(BOT.one(F, 'نماد 3', at(20261226, 18, 0)).join('').includes('بازهٔ') === false && BOT.one(F, 'نماد3', at(wd, 13, 0)).join('').includes('بازهٔ خرید تمام شده'), 'bot: one symbol, while it may be bought and after');
const S = {}; let ev = BOT.detect(F, S, at(20261226, 18, 0), 1080, 1); ok(ev.length === 1 && ev[0].type === 'buy' && BOT.detect(F, S, at(20261227, 9, 0), 540, 2).length === 0, 'bot: a new list is told once');
const sd = at(J.toG(a.x), 9, 0); ev = BOT.detect(F, S, sd, 540, 9); ok(ev.length === 1 && ev[0].type === 'sell' && BOT.detect(F, S, sd, 545, 9).length === 0 && BOT.full({ cal }, [], 0).includes('ساخته نشده'), 'bot: the sale day is told once; without a list it says so');

/* forecast.mjs */
const many = Object.assign({}, med, { lists: Array.from({ length: 12 }, (_, i) => ({ d: 20260100 + i, items: items(3), end: i < 6 ? [[1, 0.01, 0.01]] : undefined })) });
const o = FC.build({ now: at(20261226, 18, 0), med: many }).med;
ok(o.lists.length === 12 && o.lists[0].items.length === 0 && o.lists[0].end && o.lists[11].items.length === 3, 'forecast.json: the newest eight lists whole, of older ones only how they ended');
ok(FC.build({ now: 0, med: null }).med === undefined, 'forecast.json: nothing when the engine has no list');
console.log(n + ' checks passed');
