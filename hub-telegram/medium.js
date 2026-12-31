'use strict';
/* The weekly medium-term buy list in Telegram (market/data/forecast.json, med). Which lists are open, their dates and the record come from
 * market/medium.js, the same file the Altis page uses. */
const J = require('../market/jcal.js'), MD = require('../market/medium.js'), VD = require('../market/verdict.js'), M = require('./messages');
const { esc, fa, num } = M;
const pct = (v, d, sign) => typeof v !== 'number' || !isFinite(v) ? '—' : (sign !== false && v > 0 ? '+' : '') + fa((v * 100).toFixed(d == null ? 0 : d)) + '٪';
const day = k => J.day(k) + ' ' + fa(J.toJ(k)), PG = 40, SELLHOW = 'اگر آن روز صف فروش یا نماد بسته بود، اولین جلسه‌ای که فروش شد.';
// keep: the names of an open list whose verdict is «بخر» (market/verdict.js, the same answer the page gives); X: every verdict of the moment
function view(F, now, live) {
  const V = F && F.med ? MD.view(F.med, { now, cal: F.cal }) : null; if (!V) return null; V.X = VD.lists(F, V.stop ? null : V, !!live);
  V.open.forEach(v => { v.keep = v.L.items.filter(o => { const y = V.X.buy[VD.key(o.s)]; return y && y.v && y.v.D === v.D; }); }); V.lists.forEach(v => { v.keep = v.keep || v.L.items; }); return V;
}
const cap = (V, o) => V.rule.cap ? Math.floor(o.p * (1 + V.rule.cap)) : null, QW = { buy: '🔼 صف خرید محتمل‌تر', sell: '🔽 صف فروش محتمل‌تر' };
const score = (F, k) => { const a = VD.score(F, k, 'y1400'), z = VD.score(F, k, 'm12'), p = x => fa(Math.round(x * 100)); return a ? (z && z.adv <= 0 ? '<b>این فهرست در ۱۲ ماه اخیر از سهم‌های دیگر بهتر نبوده است.</b> ' : '') + 'از هر ۱۰۰ خرید این فهرست از ۱۴۰۰، ' + p(a.hit) + ' خرید سود داد (سهم‌های دیگر ' + p(a.hit0) + ') و ' + p(a.lock) + ' خرید پیش از فروش به صف فروش یا بسته شدن نماد خورد (سهم‌های دیگر ' + p(a.lock0) + ').' : ''; };
const how = v => 'خرید: <b>از ' + day(v.e) + ' تا ۱۲:۳۰ ' + day(v.w) + '</b>، در قیمت پایانیِ هر جلسه‌ای که خواستید و نه در صف خرید (' + fa(v.left) + ' جلسه مانده)\nفروش: پایانی <b>' + day(v.x) + '</b>، هر روزی که خریده باشید';
function edge(V) {
  const r = V.rec, q = d => r.rows.find(x => x.d === d); if (!r) return '';
  const a = q(1), z = q(V.rule.win), g = (x, y) => fa((x * 100).toFixed(1)) + ' تا ' + fa((y * 100).toFixed(1));
  return 'سابقه: برتری کوچک است؛ از ۱۴۰۰ پس از هزینه ' + g(z.y1400.exc, a.y1400.exc) + ' واحد درصد بهتر از سهم‌های دیگر، در ۱۲ ماه اخیر ' + g(z.m12.exc, a.m12.exc) + '. ' + pct(r.trade.lose, 0, false) + ' فهرست‌ها زیان دادند. حد ضرر و شرط لغو آزموده نشده.';
}
// the lines in /signals: the dates, the first names, where the rest is
function short(F, now) {
  const V = view(F, now); if (!V) return [];
  const L = ['🗓 <b>خرید میان‌مدت</b> (نگه‌داری حدود یک ماه)'];
  if (V.stop) L.push('متوقف شد: فهرست‌های اخیر از سهم‌های دیگر عقب ماندند.');
  else if (!V.open.length) L.push('الان بازهٔ خریدی باز نیست؛ فهرست بعدی پس از ' + day(V.next) + '.');
  if (V.open.length) { const v = V.open[0]; L.push(fa(v.keep.length) + ' نماد · ' + how(v), 'پرمعامله‌ترین‌ها: ' + v.keep.slice(0, 8).map(o => esc(o.s)).join('، ') + ' · همه: /medium'); }
  V.lists.filter(v => v.sell).forEach(v => L.push('🔴 <b>موعد فروش امروز</b>: فهرست میان‌مدت ' + day(v.D) + ' · /medium'));
  return L.concat('');
}
// /medium [page]: every open list with its names and list-day prices, then the sale dates
function full(F, args, now) {
  const V = view(F, now); if (!V) return 'فهرست میان‌مدت هنوز ساخته نشده است.';
  const L = ['🗓 <b>خرید میان‌مدت</b> (نگه‌داری حدود یک ماه)'], pg = Math.max(1, +((args || []).find(x => /^\d+$/.test(x)) || 1));
  if (V.stop) L.push('این سیگنال متوقف شد: ' + fa(V.stop.n) + ' فهرست آخر به‌طور میانگین ' + pct(V.stop.adv, 1) + ' نسبت به سهم‌های دیگر بازده داشتند.');
  else if (!V.open.length) L.push('الان بازهٔ خریدی باز نیست؛ فهرست بعدی پس از پایان معاملات ' + day(V.next) + ' ساخته می‌شود.');
  const R = []; V.open.forEach(v => v.keep.forEach((o, i) => R.push([v, o, i]))); const n = Math.max(1, Math.ceil(R.length / PG)), p = Math.min(pg, n); let was = null;
  R.slice((p - 1) * PG, p * PG).forEach(([v, o, i]) => { if (v !== was) { L.push('', '<b>فهرست ' + day(v.D) + '</b> · ' + fa(v.keep.length) + ' نماد با حکم «بخر»', how(v), V.rule.cap ? '(حداکثر قیمت خرید، به ریال)' : '(قیمت روز فهرست، به ریال)'); was = v; } L.push(fa(i + 1) + '. <b>' + esc(o.s) + '</b> ' + num(cap(V, o) || o.p)); });
  if (p < n) L.push('صفحهٔ بعد: /medium ' + (p + 1));
  const Z = V.X.out.filter(o => o.code === 'off'); if (Z.length) L.push('', '<b>تا پایان این فهرست «نخر»، هر قیمتی که داشته باشند:</b> ' + Z.map(o => esc(o.s)).join('، '), esc(Z[0].base.replace('این نماد در فهرست نمی‌ماند', 'این نمادها در فهرست نمی‌مانند')) + '. ' + esc(Z[0].note));
  const N = V.X.out.filter(o => o.frame === 'month' && o.code !== 'off'); if (N.length) { L.push('', '<b>نخر</b>، با اینکه در فهرست بود:'); N.slice(0, 15).forEach(o => L.push('• ' + esc(o.s) + ': ' + esc(o.why))); if (N.length > 15) L.push('… و ' + fa(N.length - 15) + ' نماد دیگر'); }
  const S = V.lists.filter(v => v.hold); if (S.length) { L.push('', '<b>فروش</b> (برای کسی که از همان فهرست خرید):'); S.forEach(v => L.push('• فهرست ' + day(v.D) + ': پایانی ' + day(v.x) + (v.sell ? ' — <b>امروز</b>' : ''))); L.push(SELLHOW); }
  L.push('', ...[score(F, 'M')].filter(Boolean), edge(V), 'تعطیلی رسمیِ پیش رو تاریخ‌ها را عقب می‌برد.', '⚠️ هیچ‌کدام سود را تضمین نمی‌کند؛ تصمیم و حجم با شماست.');
  return L.join('\n');
}
// one symbol: the open lists it is on, and the sale date of an earlier one
function one(F, sym, now) {
  const V = view(F, now), u = s => String(s || '').replace(/\s/g, ''), L = []; if (!V) return L;
  V.lists.forEach(v => { const o = v.L.items.find(x => u(x.s) === u(sym)); if (!o) return;
    if (v.buy) { if (v.keep.includes(o)) L.push('🗓 <b>خرید میان‌مدت ' + esc(o.s) + '</b> — فهرست ' + day(v.D) + (cap(V, o) ? '، حداکثر <b>' + num(cap(V, o)) + '</b> ریال' : '، قیمت آن روز ' + num(o.p) + ' ریال'), how(v), edge(V), ''); }
    else L.push('🗓 <b>' + esc(o.s) + '</b> در فهرست میان‌مدت ' + day(v.D) + ' بود؛ بازهٔ خرید تمام شده. فروش: پایانی <b>' + day(v.x) + '</b>' + (v.sell ? ' — امروز' : '') + '. ' + SELLHOW, ''); });
  return L;
}
// a new list once, and the sale day of each list once
function detect(F, S, now, min, tday) {
  const V = view(F, now), ev = []; if (!V) return ev; const v = V.open[0], NG = '⚠️ هیچ‌کدام سود را تضمین نمی‌کند؛ تصمیم و حجم با شماست.';
  if (v && S.med !== v.L.d) { ev.push({ id: 'altis:med:' + v.L.d, type: 'buy', text: ['🗓 <b>فهرست تازهٔ خرید میان‌مدت</b> — ' + fa(v.keep.length) + ' نماد، نگه‌داری حدود یک ماه', how(v), 'پرمعامله‌ترین‌ها: ' + v.keep.slice(0, 12).map(o => esc(o.s)).join('، '), 'همه: /medium', edge(V), NG].join('\n') }); S.med = v.L.d; }
  const x = V.lists.find(q => q.sell); if (x && min < 750 && S.medx !== tday) { ev.push({ id: 'altis:medx:' + x.L.d, type: 'sell', text: '🔴 <b>موعد فروش میان‌مدت امروز</b> — در قیمت پایانی\nاز فهرست ' + day(x.D) + ' (' + fa(x.L.items.length) + ' نماد): ' + x.L.items.map(o => esc(o.s)).join('، ') + '\n' + SELLHOW }); S.medx = tday; }
  return ev;
}
module.exports = { view, short, full, one, detect, score, QW };
