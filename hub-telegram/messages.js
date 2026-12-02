'use strict';
/* Message texts. Every number comes from the Hub snapshot; nothing is estimated here. HTML parse mode (escape < > &). */
const isF = x => typeof x === 'number' && isFinite(x);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FD = '۰۱۲۳۴۵۶۷۸۹', fa = s => String(s).replace(/[0-9]/g, c => FD[c]);
const num = v => !isF(v) ? '—' : fa(Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-US') : (+v.toPrecision(4)).toString());
const pc = (v, d) => !isF(v) ? '—' : fa((v * 100).toFixed(d == null ? 0 : d)) + '٪';
function shamsi(d) { if (!d) return '—'; const s = String(d); const y = +s.slice(0, 4), m = +s.slice(4, 6), dd = +s.slice(6, 8); try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, dd))); } catch (e) { return s; } }
const when = t => { if (!t) return '—'; try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(new Date(t)); } catch (e) { return new Date(t).toISOString(); } };
const HZ = { S: 'کوتاه‌مدت', M: 'میان‌مدت', L: 'بلندمدت' };
const MK = { bourse: 'بورس ایران', gold: 'طلا و سکه', fx: 'ارز', crypto: 'رمزارز', cmdty: 'کالا و انرژی', fund: 'صندوق‌ها', world: 'بازارهای جهانی' };
const EXIT = { reduce: 1, tp: 1, sell: 1, close: 1 };
const isExit = o => !!(o && (EXIT[o.a9] || o.side === 'sell'));
function conf(o) {   // success probability: only what validation actually measured, with its source
  const out = []; if (isF(o.probTarget)) out.push('احتمال رسیدن به هدف پیش از حد ضرر (معامله استاندارد، مدل اعتبارسنجی‌شده): ' + pc(o.probTarget, 0)); else if (o.src && o.src.backing) out.push(o.src.backing);
  return out;
}
function levels(o) {
  const L = []; L.push('محدودهٔ ورود: ' + (o.buy ? num(o.buy[0]) + ' – ' + num(o.buy[1]) : '—')); L.push('حد ضرر: ' + num(o.stop)); (o.tp || []).forEach((t, i) => L.push('هدف ' + fa(i + 1) + ': ' + num(t)));
  const ref = o.buy ? (o.buy[0] + o.buy[1]) / 2 : o.px; if (isF(ref) && (o.tp || []).length && ref > 0) L.push('بازده بالقوهٔ هدف اول: ' + pc(o.tp[0] / ref - 1, 1) + ' · ریسک تا حد ضرر: ' + (isF(o.stop) ? pc(o.stop / ref - 1, 1) : '—')); L.push('نسبت ریسک به بازده: ' + (isF(o.rr) ? fa(o.rr.toFixed(2)) : '—')); return L;
}
function opp(a, kind) {
  const o = a.opp, ex = isExit(o), head = (ex ? '🔴 فرصت فروش / خروج' : '🟢 فرصت خرید') + ' — ' + esc(a.sym) + ' (' + esc(a.name || '') + ')';
  const L = [head, 'بازار: ' + (MK[a.market] || '—'), 'قیمت فعلی: ' + num(a.px != null ? a.px : o.px), 'وضعیت: ' + esc(o.statusFa) + ' · اقدام: ' + esc(o.a9Fa || '—')]
    .concat(levels(o)).concat(['افق: ' + (HZ[o.hzc] || '—') + (o.hz ? ' (' + esc(o.hz) + ')' : '')]).concat(conf(o).map(esc));
  if (o.ev != null) L.push('بازده موردانتظار (استاندارد، پس از هزینه): ' + num(o.ev) + ' R');
  L.push('دلیل: ' + esc((o.why || '').slice(0, 300) || '—')); if (o.src) L.push('منبع: ' + esc(o.src.engine)); L.push('تاریخ داده: ' + shamsi(o.date) + ' · صدور/به‌روزرسانی: ' + when(o.upd || o.created));
  L.push('⚠️ تحلیل اطلاع‌رسانی است، نه دستور معامله؛ تضمین سود وجود ندارد.'); return L.join('\n');
}
function change(a, from, to) { return '🔄 تغییر وضعیت — ' + esc(a.sym) + '\n' + esc(from) + ' ← ' + esc(to) + '\n' + (a.opp && a.opp.why ? 'دلیل: ' + esc(a.opp.why.slice(0, 250)) : ''); }
function hit(a, what, lvl) { return (what === 'stop' ? '🛑 برخورد به حد ضرر' : '🎯 رسیدن به ' + what) + ' — ' + esc(a.sym) + '\nقیمت: ' + num(a.px) + ' · سطح: ' + num(lvl); }
function ended(a, why) { return '⚪️ سیگنال خاتمه/ابطال شد — ' + esc(a.sym) + '\n' + esc(why || ''); }
function market(S) {
  const L = ['📊 وضعیت بازار — ' + when(S.at)]; (S.overview || []).forEach(m => L.push('• ' + esc(m.fa) + ': ' + fa(m.n) + ' دارایی · فرصت معتبر ' + fa(m.nOpp) + ' · صعودی ' + fa(m.up) + ' / نزولی ' + fa(m.down) + ' / خنثی ' + fa(m.flat)));
  const D = S.dates; if (D && D.warn) L.push('⚠️ ' + esc(D.warn)); L.push('فرصت‌های معتبر اکنون: ' + fa(S.opps.length) + ' · نزدیک به فرصت: ' + fa(S.near.length)); return L.join('\n');
}
function oppList(S) { if (!S.opps.length) return 'اکنون هیچ فرصت معاملاتی معتبری وجود ندارد' + (S.dates && S.dates.warn ? ' — ' + esc(S.dates.warn) : '') + '.'; return S.opps.slice(0, 15).map(a => (isExit(a.opp) ? '🔴 ' : '🟢 ') + esc(a.sym) + ' · ' + esc(a.opp.a9Fa) + ' · ورود ' + (a.opp.buy ? num(a.opp.buy[0]) + '–' + num(a.opp.buy[1]) : '—') + ' · حد ضرر ' + num(a.opp.stop) + ' · R/R ' + (isF(a.opp.rr) ? fa(a.opp.rr.toFixed(1)) : '—')).join('\n'); }
function asset(a) {
  const L = ['🔎 ' + esc(a.sym) + ' (' + esc(a.name || '') + ') · ' + (MK[a.market] || '—'), 'قیمت: ' + num(a.px), 'وضعیت: ' + esc(a.status || '—')];
  ['S', 'M', 'L'].forEach(z => { const f = a.fc[z]; if (!f) { L.push(HZ[z] + ': پیش‌بینی ندارد' + (z === 'M' && a.cov ? ' — ' + esc(a.cov) : '')); return; } const d = f.dir === 'up' ? 'صعودی' : f.dir === 'down' ? 'نزولی' : 'خنثی'; L.push(HZ[z] + ' (' + fa(f.h) + ' جلسه): ' + d + ' · صعود ' + pc(f.pu) + ' / نزول ' + pc(f.pd) + (f.band ? ' · پایه ' + num(f.band[1]) : '') + ' · ' + esc(a.model[z] ? a.model[z].tierFa : '')); });
  if (a.opp) { L.push('— فرصت: ' + esc(a.opp.statusFa)); if (a.opp.active) L.push(...levels(a.opp)); } else L.push('فرصت معاملاتی: وجود ندارد.'); return L.join('\n');
}
function status(S, st) {
  const D = S.dates, L = ['🩺 وضعیت سیستم', D ? esc(D.fa) : 'تاریخ‌ها نامشخص']; if (D && D.warn) L.push('⚠️ ' + esc(D.warn)); L.push('دارایی‌های تحت پوشش: ' + fa(S.n) + ' · فرصت معتبر: ' + fa(S.opps.length)); L.push('مدل‌ها: ' + (S.models ? esc(JSON.stringify(S.models.n || S.models.counts || {})) : '—'));
  L.push('تعارض‌های یکپارچگی: ' + fa((S.check || []).length)); if (st) L.push('آخرین چرخهٔ ربات: ' + when(st.lastCycle) + (st.lastErr ? ' · خطا: ' + esc(st.lastErr) : '')); return L.join('\n');
}
module.exports = { opp, change, hit, ended, market, oppList, asset, status, esc, isExit, when, shamsi, num, pc, fa };
