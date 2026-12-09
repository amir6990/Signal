/* Opportunities centre: the «trend / state» wording and the confirmed-first order (2026-12-09).
 * - a confirmed bearish reversal next to an up trend is written as full sentences (trend + horizons, event + level, meaning)
 * - every sort keeps: confirmed buys → confirmed sells / exits → the rest; unticking «grp» gives the plain sort; old presets stay grouped
 * Run: node tests/models/test_opp_labels.js   (exit code 1 on any failure) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const HUB = path.join(__dirname, '..', '..', 'hub');
const win = { console, Date, Math, JSON, Promise, setTimeout, clearTimeout, setInterval() { return 0; } };
win.window = win; win.globalThis = win; win.self = win;
const ctx = vm.createContext(win);
['js/core/opprank.js', 'js/core/central.js'].forEach(f => {
  try { vm.runInContext(fs.readFileSync(path.join(HUB, f), 'utf8'), ctx, { filename: f }); }
  catch (e) { if (!/util|store|document|of undefined/.test(e.message)) throw e; }
});
const H = win.Hub, O = H.oppRank, F = H.central && H.central.flt;
let fails = 0;
function ok(name, c, info) { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + name + (info ? ': ' + info : '')); }
ok('modules loaded', O && O.stateFa && F && F.sortO && F.confGrp);

/* ---------- wording: the real 1405/09/17 record of مثقال (up trend + confirmed bearish reversal) ---------- */
const mesghal = { sym: 'مثقال', s4: 'dnConf', st4: 'dnConf', px: 203146, hzv: { s: { view: 'up' }, m: { view: 'up' }, l: { view: 'flat' } },
  lv: { ceil: [208721.2, 233019.4], tzConf: 203160, floor: null } };
const t = O.stateFa(mesghal);
ok('trend named with its horizons', /^روند صعودی \(کوتاه‌مدت صعودی، میان‌مدت صعودی، بلندمدت خنثی\)\./.test(t), t);
ok('event: ceiling reached, close below the confirmation level', t.indexOf('محدودهٔ سقف احتمالی') > 0 && t.indexOf('زیر سطح تأیید ۲۰۳٬۱۶۰') > 0 && t.indexOf('برگشت نزولی تأیید شد') > 0);
ok('says the two parts do not contradict', t.indexOf('تناقض ندارند') > 0);
ok('says what to do for holders and non-holders', t.indexOf('برای دارندگان') > 0 && t.indexOf('خرید نکنید') > 0);
ok('old cryptic label gone from ST4', Object.keys(O.ST4).every(k => O.ST4[k] !== 'تأیید برگشت نزولی' && O.ST4[k] !== 'تأیید برگشت صعودی'));
const sh = O.stateShort(mesghal);
ok('short cell form: trend + event + level', sh === 'روند: صعودی (کوتاه‌مدت، میان‌مدت) · رویداد: برگشت نزولی از سقف تأیید شد (بسته‌شدن زیر ۲۰۳٬۱۶۰)؛ صعود احتمالاً تمام شده', sh);
const fl = O.stateFa({ s4: 'nearFloor', hzv: { s: { view: 'down' }, m: { view: 'down' } }, lv: { floor: [100, 110], tzConf: 115 } });
ok('near floor: not confirmed + its condition', fl.indexOf('هنوز تأیید نشده') > 0 && fl.indexOf('بسته‌شدن بالای ۱۱۵') > 0, fl);
const buy = O.stateFa({ s4: 'upConf', hzv: { s: { view: 'up' } }, lv: { up: 50 } });
ok('confirmed buy without a floor is not called a floor reversal', buy.indexOf('شرط ورود خرید برقرار شد') > 0 && buy.indexOf('کف احتمالی') < 0, buy);
// the trend word equals the filter's trend (one rule)
const views = ['up', 'down', 'flat', undefined]; let same = true;
views.forEach(a => views.forEach(b => views.forEach(c => { const r = { hzv: { s: a && { view: a }, m: b && { view: b }, l: c && { view: c } } };
  const w = { up: 'روند صعودی', down: 'روند نزولی', mixed: 'روند متضاد میان افق‌ها', flat: 'روند خنثی' }[F.trendOf(r)]; if (O.trendSentence(r).indexOf(w) !== 0) same = false; })));
ok('trend sentence = Hub.central.flt.trendOf for all 64 horizon combinations', same);

/* ---------- order: confirmed buys, then confirmed sells, then the rest — for every sort ---------- */
const life = (k, side, o) => ({ k, side, o: { confirmed: 0, progress: 1, pre: 2, watch: 3, ended: 4, none: 5 }[k] });
const recs = [
  { sym: 'a', rank: 1, rr: 9, life: life('pre', 'buy') }, { sym: 'b', rank: 50, rr: 1, life: life('confirmed', 'sell') },
  { sym: 'c', rank: 90, rr: 0.5, life: life('confirmed', 'buy') }, { sym: 'd', rank: 2, rr: 8, life: life('progress', 'buy') },
  { sym: 'e', rank: 3, rr: 3, life: life('confirmed', 'buy') }, { sym: 'f', rank: 4, rr: 7, life: life('watch', 'buy') },
  { sym: 'g', rank: 5, rr: 6, life: life('confirmed', 'sell') }];
['stage', 'rank', 'rr', 'hit', 'dist', 'pm', 'liq', 'name'].forEach(sort => {
  const f = Object.assign(F.o0(), { sort }), g = F.sortO(f, recs.slice()).map(F.confGrp);
  ok('grouped order with sort=' + sort, g.join('') === '0011222', g.join(''));
});
const byRank = F.sortO(Object.assign(F.o0(), { sort: 'rank' }), recs.slice()).map(r => r.sym).join('');
ok('inside a group the chosen sort applies (rank)', byRank === 'ecgbadf', byRank);
const plain = F.sortO(Object.assign(F.o0(), { sort: 'rank', grp: false }), recs.slice()).map(r => r.sym).join('');
ok('grp=false gives the plain sort', plain === 'adefgbc', plain);
const oldPreset = { q: '', mk: 'all', cls: 'all', act: 'all', life: 'active', side: 'all', tr: 'all', hz: 'all', str: 'all', minHit: '', minRR: '', maxDist: '', s4: 'dnConf', exec: 'all', isNew: false, top: false, sort: 'rr' };
const fo = Object.assign(F.o0(), oldPreset);
ok('an old saved preset (no grp key) keeps its filters and is grouped', fo.s4 === 'dnConf' && fo.sort === 'rr' && fo.grp === true);
ok('saved s4 filter keys unchanged', ['nearFloor', 'upConf', 'nearCeil', 'dnConf', 'strongUp', 'downTrend', 'none'].every(k => O.ST4[k]));

console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
