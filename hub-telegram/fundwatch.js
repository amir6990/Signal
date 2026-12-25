'use strict';
/* Fund watch in the Telegram bot: what «اهرم», «موج» and the PRX account changed in TSETMC's shareholder lists, and each new
 * monthly portfolio report of the two funds. The Altis data server in Iran or the Altis Windows app (market-desktop/fundwatch.js) reads TSETMC and the fund
 * sites and publishes hub/data/fundwatch.json; this file only reads that file, sends each event once and answers /funds.
 * Information only: no order, no advice. A buy (the holder's % of the company up, or a new name) and a sale (% down, or the name
 * left the list) go out at once, also at night, because Amir asked to hear both quickly (2026-12-24 and 2026-12-25); a new
 * monthly report goes out by day. */
const M = require('./messages');
const URL0 = 'https://raw.githubusercontent.com/amir6990/Signal/claude/iran-stock-signals-excel-guqwon/hub/data/fundwatch.json';
const DAY = 864e5;
let LAST = null;

async function load(cfg) {
  const url = (cfg && cfg.fundWatchUrl) || URL0, r = await fetch(url + '?t=' + Date.now(), { signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); LAST = await r.json(); return LAST;
}
const label = (J, t) => { const x = ((J && J.targets) || []).find(y => y.id === t); return x ? x.label : t; };
const mil = v => { v = Number(v) || 0; return Math.abs(v) >= 1e6 ? M.num(Math.round(v / 1e5) / 10) + ' میلیون' : M.num(v); };
const KIND = { new: '🟢 خرید — ورود به فهرست سهامداران عمده', add: '🟢 خرید — افزایش درصد سهامداری', cut: '🔴 فروش — کاهش درصد سهامداری', exit: '🔴 فروش — خروج از فهرست سهامداران عمده', report: '📄 گزارش ماهانهٔ پرتفوی منتشر شد' };
const pc = v => M.num(Math.round((Number(v) || 0) * 1000) / 1000) + '٪';
const RISK = 'خبر با تأخیر می‌رسد و صندوق‌های اهرمی بیشتر سهم‌های بزرگ بازار را نگه می‌دارند؛ خرید پشت سر آن‌ها ریسک دارد و سود را تضمین نمی‌کند.';

function text(J, e) {
  const who = M.esc(label(J, e.t));
  if (e.kind === 'report') return [KIND.report + ' — ' + who, M.esc(e.n || ''), e.date ? 'تاریخ انتشار در سایت صندوق: ' + M.fa(e.date) : null, e.url ? 'فایل: ' + M.esc(e.url) : null, 'این تنها فهرست کامل سهام صندوق است.'].filter(Boolean).join('\n');
  const sym = e.s ? M.esc(e.s) + (e.n ? ' (' + M.esc(e.n) + ')' : '') : M.esc(e.cIsin);
  const L = [KIND[e.kind] + ' — ' + who, 'نماد: ' + sym];
  if (e.kind === 'new') L.push('درصد سهامداری: ' + pc(e.pct) + ' · ' + mil(e.shares) + ' سهم (پیش از این زیر حدود ۱٪ بود یا نداشت)');
  else if (e.kind === 'exit') L.push('درصد سهامداری: ' + pc(e.pctPrev) + ' ← زیر حدود ۱٪ · پیش از این ' + mil(e.prev) + ' سهم. یعنی همه را فروخته یا آن‌قدر فروخته که از فهرست بیرون رفته؛ TSETMC مقدار باقی‌مانده را نشان نمی‌دهد.');
  else L.push('درصد سهامداری: ' + pc(e.pctPrev) + ' ← ' + pc(e.pct) + ' · تعداد: ' + mil(e.prev) + ' ← ' + mil(e.shares) + ' سهم (' + (e.shares > e.prev ? '+' : '−') + mil(Math.abs(e.shares - e.prev)) + ')');
  L.push('تاریخ دادهٔ TSETMC: ' + (e.dEven ? M.shamsi(e.dEven) : '—') + ' · دیده‌شده: ' + M.when(Date.parse(e.seen)));
  L.push(RISK);
  L.push('⚠️ اطلاع‌رسانی است، نه دستور معامله.');
  return L.join('\n');
}
/* events of the last 4 days that this chat has not had (the bot's own dedupe keeps st.sent per chat and id) */
function detect(J, st, now) {
  if (!J || !Array.isArray(J.events)) return [];
  const out = [], cut = now - 4 * DAY, done = new Set(Object.keys((st && st.sent) || {}).map(k => k.slice(k.indexOf('|') + 1)));
  const fresh = J.events.filter(e => e && e.id && Date.parse(e.seen) >= cut && !done.has('fw:' + e.id));
  fresh.forEach(e => {
    out.push({ id: 'fw:' + e.id, type: 'alerts', pri: e.kind === 'report' ? 2 : 1, text: text(J, e) });
  });
  // many in one go (for example the first evening scan after a busy day): one message per holder instead of a flood
  if (out.length > 4) {
    const by = {}; fresh.forEach(e => { (by[e.t] = by[e.t] || []).push(e); });
    return Object.keys(by).map(t => { const L = by[t], ids = L.map(e => 'fw:' + e.id), buys = L.filter(e => e.kind === 'new' || e.kind === 'add');
      const line = e => '• ' + (KIND[e.kind] || '').replace(/^\S+\s/, '') + ': ' + M.esc(e.s || e.n || e.cIsin) + (e.kind === 'report' ? '' : ' — ' + (e.kind === 'new' ? pc(e.pct) : e.kind === 'exit' ? pc(e.pctPrev) + ' ← زیر ۱٪' : pc(e.pctPrev) + ' ← ' + pc(e.pct)));
      return { id: 'fwd:' + t + ':' + ids.length + ':' + ids[ids.length - 1], members: ids, type: 'alerts', pri: L.some(e => e.kind !== 'report') ? 1 : 2,
        text: ['🔔 خرید و فروش ' + M.esc(label(J, t)) + ' در فهرست سهامداران TSETMC — ' + M.fa(L.length) + ' مورد'].concat(L.slice(0, 25).map(line), [buys.length || L.length ? RISK : null, 'جزئیات: /funds', '⚠️ اطلاع‌رسانی است، نه دستور معامله.']).filter(Boolean).join('\n') }; });
  }
  return out;
}
/* /funds: the latest changes, what each holder shows in TSETMC now, and the last monthly lists */
function funds(J, args) {
  J = J || LAST; if (!J) return 'دادهٔ پیگیری صندوق‌ها هنوز نرسیده است. این داده را سرور داده در ایران منتشر می‌کند.';
  const q = (args && args[0] || '').trim(), T = (J.targets || []).filter(t => !q || t.label.indexOf(q) >= 0 || t.id === q);
  const L = ['📊 پیگیری صندوق‌ها — به‌روزرسانی: ' + M.when(Date.parse(J.at))];
  const ev = (J.events || []).slice(-8).reverse();
  L.push('', 'آخرین تغییرها:'); if (!ev.length) L.push('هنوز تغییری ثبت نشده است.'); ev.forEach(e => L.push('• ' + M.esc(label(J, e.t)) + ' — ' + (KIND[e.kind] || e.kind).replace(/^\S+\s/, '') + ': ' + M.esc(e.s || e.n || e.cIsin) + (e.dEven ? ' · ' + M.shamsi(e.dEven) : '')));
  T.forEach(t => {
    const H = J.holdings && J.holdings[t.id], Mo = J.monthly && J.monthly[t.id];
    L.push('', '<b>' + M.esc(t.title) + '</b>');
    if (H && H.rows && H.rows.length) L.push('در فهرست سهامداران TSETMC (' + (H.asOf ? M.shamsi(H.asOf) : '—') + '): ' + H.rows.slice(0, 12).map(r => M.esc(r.s) + ' ' + M.num(r.pct) + '٪').join('، '));
    else L.push('در فهرست سهامداران TSETMC: ' + (H ? 'در هیچ شرکتی دیده نشد' : 'هنوز خوانده نشده'));
    if (Mo && Mo.rows) L.push((Mo.full ? 'گزارش ماهانه' : 'ده سهم اول گزارش ماهانه') + ' (تا ' + M.fa(Mo.asOf) + '، درصد از کل دارایی): ' + Mo.rows.slice(0, 10).map(r => M.esc(r.n) + ' ' + M.num(r.pct) + '٪').join('، '));
  });
  L.push('', M.esc(J.note || ''), RISK, '⚠️ اطلاع‌رسانی است، نه دستور معامله.');
  return L.join('\n');
}
module.exports = { load, detect, funds, text, URL0, last: () => LAST };
