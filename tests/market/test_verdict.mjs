// One verdict per symbol (docs/LOCK_RISK.md, part C): market/verdict.js, what forecast.mjs takes off a list, the page, its Excel file and the bot give the same answer.
// Made-up data, no network. Usage: node tests/market/test_verdict.mjs
import assert from 'node:assert'; import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), m = (f) => path.join(ROOT, 'market', f);
const VD = require(m('verdict.js')), MD = require(m('medium.js')), J = require(m('jcal.js')), A = require('../../hub-telegram/altis.js'), BM = require('../../hub-telegram/medium.js'), CH = require(m('chain.js'));
const FC = await import(path.join(ROOT, 'scripts/market/forecast.mjs')), MT = await import(path.join(ROOT, 'scripts/codal/meetings.mjs'));
let n = 0; const ok = (c, t) => { assert.ok(c, t); n++; console.log('PASS ' + t); };
const K = ['s', 'n', 'gone', 'q', 'run', 'rise', 'near', 'w', 'sq', 'u', 'v'], row = (s, o) => { const d = Object.assign({ s, n: 1, gone: 0, q: 0, run: 0, rise: .1, near: 0, w: 'none', sq: 0, u: .1, v: .1 }, o); return K.map((k) => d[k]); };
const rec = { v: 1, words: { BUY: 'buy', SELL: 'none', buy: 'buy', sell: 'none', none: 'none' }, warn: { S1: [], M: ['SQ'] }, open: { next: .77 }, lists: { S1: { y1400: { hit: .63, hit0: .51, lock: .27, lock0: .2, adv: .02 }, m12: { hit: .6, hit0: .6, lock: .3, lock0: .3, adv: -.001 } }, M: { y1400: { hit: .51, hit0: .46, lock: .25, lock0: .3, adv: .016 }, m12: { hit: .6, hit0: .6, lock: .3, lock0: .4, adv: .015 } } } };
const lock = () => ({ v: 1, asOf: 20261229, k: K, rec, last: { بسته: 20261214 }, r: [row('خوب', { w: 'buy' }), row('هردو', { w: 'buy' }), row('بسته', { gone: 9, rise: .1, w: null }), row('پرشتاب', { rise: .453, near: 1, w: 'buy' }), row('صفی', { q: -1, run: 2, w: null }), row('مجمعی', {}), row('کوتاه', { w: 'buy' }), row('تند', { rise: .526, near: 1, w: 'buy' }), row('دیگر', { w: 'sell' }), row('کم', { n: 0, w: null }), row('هشدار', { sq: 1 })] });
const meet = { v: 1, o: { مجمعی: ['i', '1405/09/29'], بسته: ['w', '1405/09/25'] } };
const names = ['خوب', 'هردو', 'بسته', 'پرشتاب', 'صفی', 'مجمعی', 'هشدار'], med = { v: 1, rule: { H: 20, win: 7, share: .2, cost: .0125, cap: .1 }, stop: null, rec: null, lists: [{ d: 20261219, of: 400, miss: 0, items: [{ s: 'هردو', c: '2', p: 900, v: 1e9 }] }, { d: 20261226, of: 400, miss: 0, items: names.map((s, i) => ({ s, c: String(i), p: 1005, v: 1e10 - i })) }] };
const buy = (s) => ({ kind: 'buy', sym: s, horizon: 10, entry: { lo: 950, hi: 1050 }, exp: { m: .03, lo: -.1, hi: .2 }, why: [], prob: .3, model: 'BQ10_lo' });

/* what forecast.mjs takes off the short list */
const day = '۱۴۰۵/۱۰/۰۸', O = [buy('کوتاه'), buy('هردو'), buy('تند')], LK = FC.lockOf(lock(), meet, O, { asOf: '2026-12-29', dataThrough: day }, { '۱۴۰۵/۱۰/۰۷': ['الف'] });
ok(LK.drop.length === 1 && LK.drop[0].sym === 'تند' && LK.hist[day].join() === 'تند' && LK.hist['۱۴۰۵/۱۰/۰۷'][0] === 'الف', 'a name near the 50% rule leaves the short list and is written down with it');
ok(FC.lockOf(lock(), meet, O, { asOf: '2026-12-29', dataThrough: day }, { [day]: [] }).drop.length === 0, 'what was left out of a list is never decided again');
ok(FC.lockOf(lock(), meet, O, { asOf: '2026-12-30', dataThrough: '۱۴۰۵/۱۰/۰۹' }, {}).drop.length === 0 && FC.lockOf(null, null, O, { asOf: '2026-12-29', dataThrough: day }, {}).drop.length === 0, 'figures of another day, or none, take nothing off');

const F = { builtAt: '2026-12-29T10:00:00Z', src: { desk: { asOf: '2026-12-29', dataThrough: day, forDay: 'x' } }, cal: { s: [20261213, 20261214, 20261215, 20261216, 20261219, 20261220, 20261221, 20261226, 20261227, 20261228, 20261229], q: [] }, orders: [buy('کوتاه'), buy('هردو')], lock: LK, meet, med, queue: { bq: [{ sym: 'کوتاه', prob: .3, prob1: .1, why: [], risks: [] }], sq: [] },
  opens: [{ date: '۱۴۰۵/۰۹/۲۵', sym: 'خوب', horizon: 10 }, { date: '۱۴۰۵/۰۹/۲۵', sym: 'دیگر', horizon: 10 }, { date: '۱۴۰۵/۰۹/۲۵', sym: 'بسته', horizon: 10 }], fc: [], index: [], cells: [], models: [], noSig: [], log: [] };
const now = Date.UTC(2026, 11, 30, 5, 0), V = MD.view(med, { now, cal: F.cal }), X = VD.lists(F, V, true), v = (s, p) => VD.of(F, X, s, p);
ok(X.month.map((x) => x.s).join() === 'خوب,هردو,هشدار' && X.short.map((x) => x.s).join() === 'کوتاه', 'a symbol on two lists stands once, in the newest one-month list');
ok(X.out.map((x) => x.code).sort().join() === 'gone,meet,near,near,sellq', 'closed, assembly ahead, near the 50% rule, in a sell queue: off the list, each with its reason');
ok(v('خوب').v === 'buy' && v('خوب').frame === 'month' && v('خوب').cap === 1105 && v('خوب', 1200).v === 'no' && v('خوب', 1200).c === 'cap' && v('کوتاه').frame === 'short' && v('کوتاه').cap === 1050, 'the verdict, its time frame and its highest price; above that price it is «نخر»');
ok(['بسته', 'پرشتاب', 'صفی', 'مجمعی', 'تند', 'دیگر', 'کم'].every((s) => v(s).v === 'no' && v(s).why) && v('ناشناس') === null, 'everything else is «نخر» with a reason; an unknown name gets no verdict');
ok(/۴۵٪/.test(v('پرشتاب').why) && /دو جلسه/.test(v('پرشتاب').why) && /گذشته/.test(v('تند').why) && /۱۴۰۵\/۰۹\/۲۹/.test(v('مجمعی').why) && /۱۴۰۵\/۰۹\/۲۳/.test(v('بسته').why), 'the reasons carry the rise, the day of the invitation and the last trade');
{ const FP = Object.assign({}, F, { lock: Object.assign({}, F.lock, { px: { خوب: 1106, هشدار: 1105 } }) }), Y = VD.lists(FP, V, true), Z = VD.lists(FP, V, true, (s) => (s === 'خوب' ? 1090 : undefined)); // the highest price of the list is 1105
  ok(Y.month.map((x) => x.s).join() === 'هردو,هشدار' && Y.out.find((x) => x.s === 'خوب').code === 'cap' && VD.of(FP, Y, 'خوب').v === 'no' && /سقف/.test(VD.of(FP, Y, 'خوب').why), 'a name whose last close is above the highest price of its list is no buy and is not counted');
  ok(Z.month.length === 3 && VD.of(FP, Z, 'خوب', 1090).v === 'buy' && VD.priceOf(FP, 'خوب') === 1106 && VD.priceOf(FP, 'دیگر') === null, 'a newer price below it makes it a buy again'); }
ok(v('مجمعی').note === VD.RUNUP && /زیان/.test(VD.RUNUP) && !v('صفی').note && !v('بسته').note, 'the tested rise before an assembly is said on a name with an assembly ahead, and nowhere else');
ok(VD.queue(F, 'خوب').c === 'buy' && VD.queue(F, 'دیگر').c === 'none' && VD.queue(F, 'هشدار').c === 'none' && !/٪/.test(VD.queue(F, 'خوب').long), 'the likelier queue in a word, no percentage; a word that failed its test is not used');
ok(VD.holder(F, 'بسته').c === 'gone' && /مجمع/.test(VD.holder(F, 'بسته').t) && /۷۷٪/.test(VD.holder(F, 'صفی').d) && VD.holder(F, 'خوب') === null, 'what a holder can do with a closed or queued share');

/* the page */
const fa = (x) => String(x).replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[c]), num = (x) => fa(Number(x).toLocaleString('en-US')), w = { MK: { fa, num, pct: (x, d) => fa((x * 100).toFixed(d == null ? 2 : d)) + '٪', esc: (x) => String(x == null ? '' : x).replace(/[<>&"]/g, ''), tone: () => '', b: (x, c) => '<b class="' + (c || '') + '">' + x + '</b>', toman: num, get: () => Promise.resolve(F) }, MKJ: J, location: { hash: '#/fc' }, addEventListener: () => {}, localStorage: { getItem: () => null, setItem: () => {} }, document: { addEventListener: () => {}, getElementById: () => null, activeElement: null },
  fetch: () => Promise.resolve({ status: 404, ok: false, json: () => null }), Date, Promise, JSON, Math, Object, Array, String, Number, setTimeout, clearTimeout, setInterval: () => 0, isFinite, encodeURIComponent, decodeURIComponent };
w.window = w; vm.createContext(w); for (const f of ['verdict.js', 'medium.js', 'forecast.js']) vm.runInContext(fs.readFileSync(m(f), 'utf8'), w);
const el = { innerHTML: '', contains: () => true }, P = w.MarketForecast; P._s.now = now; P._s.vd = 'پرشتاب'; P.render(['fc', 'sig'], el, { asOf: () => ({ jdate: '1405/10/08', open: false }), bySym: () => null }); await new Promise((r) => setTimeout(r, 60)); let h = el.innerHTML;
ok(/<div class="vd no"><div class="vdw">نخر/.test(h) && !/undefined|NaN|\[object/.test(h), 'page: «بخرم یا نه؟» answers in one word');
ok(/۵ نماد از این فهرست|۴ نماد از این فهرست/.test(h) && /حداکثر قیمت خرید/.test(h) && /صف محتمل/.test(h), 'page: the names taken off stand under the list, the highest price and the queue beside each buy');
ok(/خطر صف فروش بیشتر از معمول/.test(h) && (h.match(/خطر صف فروش/g) || []).length === 1, 'page: the sell-queue warning stands beside the one name it is for');
ok(/این فهرست در ۱۲ ماه اخیر از سهم‌های دیگر بهتر نبوده است/.test(h) && /از هر ۱۰۰ خرید/.test(h), 'page: how often the verdict was right, and a list without an advantage says so first');
ok(/نگه دارید/.test(h) && /اگر یکی از این/.test(h), 'page: a sale that falls due on a name that is «بخر» again is a hold; closed names of earlier lists are explained to holders');
const S = P._sheets(), sv = S.find((x) => x[0] === 'حکم نمادها'); ok(sv && sv[2].length === lock().r.length && sv[2].every((r) => r[1] === (v(r[0]).v === 'buy' ? 'بخر' : 'نخر')) && S.every((s) => s[2].every((r) => r.length === s[1].length)), 'Excel: the first sheet holds the same verdict for every symbol');

/* the short list since VD.OFF: information, no order */
{ const F2 = Object.assign({}, F, { orders: [{ kind: 'alloc', sym: 'سبد', weights: [], when: '' }], info: { since: VD.OFF.since, short: [buy('کوتاه'), buy('هردو')] } }), X2 = VD.lists(F2, V, true), k = VD.of(F2, X2, 'کوتاه');
  ok(!X2.short.length && Object.keys(X2.info).join() === 'کوتاه' && k.v === 'no' && k.c === 'short' && k.why === VD.OFF.why && VD.of(F2, X2, 'هردو').v === 'buy', 'a name of the short rule alone is «نخر» and says why; one on the one-month list stays «بخر»');
  const T2 = A.signals({ F: F2, L: null, K: null }, [], now).replace(/<[^>]+>/g, ''); ok(/سیگنال خرید نیست/.test(T2) && !/خرید کوتاه/.test(T2) && A.liveOrders(F2, now).every((o) => o.kind === 'alloc') && !A.detect({ F: F2, L: null, K: null }, {}, now).some((e) => /^altis:list:/.test(e.id)), 'bot: no short buy in the list, in the orders or in a message');
  const D = JSON.parse(fs.readFileSync(m('data/engine/actiondesk.json'), 'utf8')), S = D.stores['hub.actiondesk.v1']; S.meta.asOf = '2026-12-30'; S.meta.dataThrough = '۱۴۰۵/۱۰/۰۹';
  const n = S.items.filter((x) => x.kind === 'buy').length; S.log = (S.log || []).concat(S.items.filter((x) => x.kind === 'buy').map((x) => ({ date: '۱۴۰۵/۱۰/۰۹', sym: x.sym, kind: 'buy', horizon: 10 })));
  const B = FC.build({ desk: D, now }); B.cal = { s: [20261228, 20261229, 20261230], q: [] }; const chk = (x) => CH.check({ F: x, L: null, desk: D }, 20261230, { options: false }).map((p) => p.code).join();
  ok(B.info.short.length === n && !B.orders.some((o) => o.kind === 'buy') && !B.opens.some((r) => r.date === '۱۴۰۵/۱۰/۰۹') && chk(FC.asBuilt(B)) === '', 'page file: the short buys stand in info, no sale is followed for them, and the check of a new list still counts every one: ' + chk(FC.asBuilt(B))); }

/* the bot */
const T = (q) => A.signals({ F, L: null, K: null }, q ? [q] : [], now).replace(/<[^>]+>/g, '');
ok(lock().r.every((r) => T(r[0]).includes(r[0] + ': ' + (v(r[0]).v === 'buy' ? 'بخر' : 'نخر'))), 'bot: /signals SYMBOL opens with the same verdict');
ok(A.liveOrders(F, now).filter((o) => o.kind === 'buy').map((o) => o.sym).join() === 'کوتاه' && A.exitsDue(F, now).find((x) => x.sym === 'خوب').keep && !A.exitsDue(F, now).find((x) => x.sym === 'دیگر').keep, 'bot: the same short list, the same holds');
{ const f = BM.full(F, [], now); ok(/<b>خوب<\/b> ۱,۱۰۵/.test(f) && !/<b>پرشتاب<\/b> ۱/.test(f) && /نخر/.test(f), 'bot: /medium gives the highest price of each buy and names what is not to be bought'); }
ok(!/٪/.test(A.queue({ F }, [], now)), 'bot: /queue in words');

/* assemblies: the flags */
const fl = MT.flags([['الف', 'i', '1405/09/29 10:00:00', '1'], ['ب', 'i', '1405/09/01 10:00:00', '2'], ['ب', 'd', '1405/09/20 10:00:00', '3'], ['ج', 'e', '1405/09/14 10:00:00', '4'], ['ج', 'd', '1405/09/25 10:00:00', '5'], ['د', 'e', '1405/09/14 10:00:00', '6'], ['د', 'd', '1405/09/25 10:00:00', '7'], ['د', 'r', '1405/10/08 10:00:00', '8'], ['ه', 'i', '1405/06/01 10:00:00', '9'], ['و', 'i', '1405/10/01 10:00:00', '10'], ['و', 'x', '1405/10/02 10:00:00', '11'], ['ز', 'i', '1405/09/29 10:00:00', '12'], ['ز', 'd', '1405/10/08 10:00:00', '13']], now);
ok(JSON.stringify(fl) === JSON.stringify({ الف: ['i', '1405/09/29'], ج: ['w', '1405/09/25'], ز: ['h', '1405/10/08'] }), 'assemblies: ahead until the decisions, a withdrawal or 45 days; an extraordinary one waits for its registration');
console.log(n + ' checks passed');
