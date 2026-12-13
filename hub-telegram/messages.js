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
const HZN = 'افق پیش‌بینی = ۵ / ۲۰ / ۶۰ جلسه (حدود ۱ هفته / ۱ ماه / ۳ ماه)؛ افق طرح معامله = مدت نگهداری برنامه (کوتاه تا ۱۰، میان ۱۰ تا ۴۰، بلند بیش از ۴۰ جلسه).';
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
  const o = a.opp, ex = isExit(o), head = (ex ? '🔴 فرصت معاملاتی — فروش / خروج' : '🟢 فرصت معاملاتی — خرید') + ' — ' + esc(a.sym) + ' (' + esc(a.name || '') + ')';
  const L = [head, 'بازار: ' + (MK[a.market] || '—'), 'قیمت فعلی: ' + num(a.px != null ? a.px : o.px), 'وضعیت: ' + esc(o.statusFa) + ' · اقدام: ' + esc(o.a9Fa || '—')]
    .concat(levels(o)).concat(['افق: ' + (HZ[o.hzc] || '—') + (o.hz ? ' (' + esc(o.hz) + ')' : '')]).concat(conf(o).map(esc));
  if (o.ev != null) L.push('بازده موردانتظار (استاندارد، پس از هزینه): ' + num(o.ev) + ' R');
  L.push('دلیل: ' + esc((o.why || '').slice(0, 300) || '—')); if (o.src) L.push('منبع: ' + esc(o.src.engine)); L.push('تاریخ داده: ' + shamsi(o.date) + ' · صدور/به‌روزرسانی: ' + when(o.upd || o.created));
  L.push('ℹ️ ' + HZN); L.push('⚠️ تحلیل اطلاع‌رسانی است، نه دستور معامله؛ تضمین سود وجود ندارد.'); return L.join('\n');
}
function levelChange(a, o, prev, why) { const L = ['✏️ تغییر سطوح سیگنال — ' + esc(a.sym), why.join(' · ')]; L.push('محدودهٔ ورود: ' + (prev.buy ? num(prev.buy[0]) + '–' + num(prev.buy[1]) : '—') + ' ← ' + (o.buy ? num(o.buy[0]) + '–' + num(o.buy[1]) : '—')); L.push('حد ضرر: ' + num(prev.stop) + ' ← ' + num(o.stop)); L.push('هدف‌ها: ' + (prev.tp || []).map(num).join('، ') + ' ← ' + (o.tp || []).map(num).join('، ')); L.push('نسبت ریسک به بازده: ' + (isF(o.rr) ? fa(o.rr.toFixed(2)) : '—')); return L.join('\n'); }
function foot(S, px, st) { const L = ['⏱ زمان تولید: ' + when(S.at)]; if (isF(px)) L.push('قیمت مبنا: ' + num(px)); if (st) L.push('وضعیت فعلی: ' + esc(st)); if (S.dates && S.dates.fa) L.push('تازگی داده: ' + esc(S.dates.fa)); return '\n— — —\n' + L.join('\n'); }
function change(a, from, to) { return '🔄 تغییر وضعیت — ' + esc(a.sym) + '\n' + esc(from) + ' ← ' + esc(to) + '\n' + (a.opp && a.opp.why ? 'دلیل: ' + esc(a.opp.why.slice(0, 250)) : ''); }
function hit(a, what, lvl) { return (what === 'stop' ? '🛑 برخورد به حد ضرر' : '🎯 رسیدن به ' + what) + ' — ' + esc(a.sym) + '\nقیمت: ' + num(a.px) + ' · سطح: ' + num(lvl); }
function ended(a, why) { return '⚪️ سیگنال خاتمه/ابطال شد — ' + esc(a.sym) + '\n' + esc(why || ''); }
/* direction counts: «بدون مدل جهت» = the direction model was rejected for that group × horizon (only ranges / risk are published) — never shown as «خنثی» */
function hzTag(m) { const h = m.hz || {}; const t = h.S && !h.M ? ' (۵ جلسه)' : h.M && !h.S ? ' (۲۰ جلسه)' : ''; return t + (m.dirTrial && !m.dirOk ? '، مدل آزمایشی' : m.dirTrial ? '، ' + fa(m.dirOk || 0) + ' با مدل تأییدشده' : ''); }
function blockerLines(S, k) { const B = S.blockers; if (!B || !B.rows) return []; const L = ['علت (هر دارایی با اولین دروازه‌ای که رد شده):'].concat(B.rows.slice(0, k || 4).map(r => '• ' + esc(r.fa) + ': ' + fa(r.n)));
  if (B.medTrades != null) L.push('میانهٔ معاملات آزمون‌پذیرِ هر دارایی در تاریخچه ' + fa(B.medTrades) + ' است و ' + fa(B.need.n) + ' لازم است؛ فقط ' + fa(B.reach) + ' دارایی به این حد می‌رسند.'); return L; }
function market(S) {
  const L = ['📊 وضعیت بازار — ' + when(S.at)]; (S.overview || []).forEach(m => { const d = (m.up || 0) + (m.down || 0) + (m.flat || 0);
    L.push('• ' + esc(m.fa) + ': ' + fa(m.n) + ' دارایی · فرصت معتبر ' + fa(m.nOpp) + (m.nConf ? ' · تأیید ساختاری ' + fa(m.nConf) : '') + ' · ' + (d ? 'صعودی ' + fa(m.up) + ' / نزولی ' + fa(m.down) + ' / خنثی ' + fa(m.flat) + hzTag(m) : 'دید جهت‌دار معتبر ندارد') + (m.nodir ? ' · بدون مدل جهت ' + fa(m.nodir) : '') + (m.nofc ? ' · بدون پیش‌بینی جاری ' + fa(m.nofc) : '')); });
  L.push('«بدون مدل جهت» خنثی نیست: مدل جهت برای آن گروه و افق در آزمون رد شده و فقط سقف/کف و ریسک منتشر می‌شود.');
  const D = S.dates; if (D && D.warn) L.push('⚠️ ' + esc(D.warn));
  L.push('فرصت‌های معتبر اکنون: ' + fa(S.opps.length) + ' · تأییدشده‌ها (/signals): ' + fa((S.confirmed || []).length) + ' · نزدیک به فرصت: ' + fa((S.near || []).length)); return L.join('\n');
}
const MKALIAS = { 'بورس': 'bourse', 'صندوق': 'fund', 'ارز': 'fx', 'طلا': 'gold', 'سکه': 'gold', 'رمزارز': 'crypto', 'کالا': 'cmdty', 'جهانی': 'world' };
function parseArgs(args) { const o = { page: 1, q: [] }; (args || []).forEach(t => { const x = String(t).trim(), l = x.toLowerCase(); if (/^\d+$/.test(x)) o.page = Math.max(1, +x); else if (l === 'buy' || x === 'خرید') o.side = 'buy'; else if (l === 'sell' || x === 'فروش') o.side = 'sell'; else if (MK[l]) o.market = l; else if (MKALIAS[x]) o.market = MKALIAS[x]; else o.q.push(x); }); o.q = o.q.join(' ').toUpperCase(); return o; }
const PAGE = 12;
function pageOf(L, o, cmd, fmt, empty, label) { if (!L.length) return empty; const n = Math.ceil(L.length / PAGE), p = Math.min(o.page, n), rows = L.slice((p - 1) * PAGE, p * PAGE).map(fmt); const tail = []; if (p < n) tail.push('صفحهٔ بعد: ' + cmd + ' ' + (p + 1)); if (p > 1) tail.push('صفحهٔ قبل: ' + cmd + ' ' + (p - 1)); return [label + ' — ' + fa(L.length) + ' مورد · صفحهٔ ' + fa(p) + ' از ' + fa(n)].concat(rows, tail, ['فیلتر: ' + cmd + ' buy|sell بورس|صندوق|ارز|طلا|رمزارز|کالا|جهانی نام‌یا‌نماد']).join('\n'); }
function matchQ(a, o) { if (o.market && a.market !== o.market) return false; if (o.q && !(String(a.sym).toUpperCase().includes(o.q) || String(a.name || '').toUpperCase().includes(o.q))) return false; return true; }
function oppList(S, args) { const o = parseArgs(args), L = S.opps.filter(a => matchQ(a, o) && (!o.side || (o.side === 'sell') === !!isExit(a.opp)));
  return pageOf(L, o, '/opportunities', a => (isExit(a.opp) ? '🔴 ' : '🟢 ') + esc(a.sym) + ' · ' + esc(a.opp.a9Fa) + ' · ورود ' + (a.opp.buy ? num(a.opp.buy[0]) + '–' + num(a.opp.buy[1]) : '—') + ' · حد ضرر ' + num(a.opp.stop) + ' · R/R ' + (isF(a.opp.rr) ? fa(a.opp.rr.toFixed(1)) : '—'), S.opps.length ? 'با این فیلتر فرصتی نیست.' : ['NO ACTION — اکنون هیچ فرصت معاملاتی معتبری (عبورکرده از همهٔ دروازه‌های اعتبار) وجود ندارد.'].concat(blockerLines(S), (S.confirmed || []).length ? ['تأییدشده‌های ساختاری بدون اعتبار آماری مستقل: ' + fa(S.confirmed.length) + ' مورد — /signals'] : [], S.dates && S.dates.warn ? ['⚠️ ' + esc(S.dates.warn)] : []).join('\n'), 'فرصت‌های معاملاتی'); }
/* /signals: ONLY confirmed items. Valid (passed every gate) first, then price-structure confirmations that failed the asset's own validity test — each with the gate it failed. */
function confList(S, args) { const o = parseArgs(args), L = (S.confirmed || []).filter(a => matchQ(a, o) && (!o.side || o.side === a.side));
  return pageOf(L, o, '/signals', a => (a.valid ? '✅ معتبر · ' : '🟡 تأیید ساختاری، نه فرصت معتبر · ') + (a.side === 'sell' ? '🔴 ' : '🟢 ') + esc(a.sym) + ' · ' + esc(a.valid ? (a.opp && a.opp.a9Fa) || '' : a.side === 'sell' ? 'برگشت نزولی تأییدشده (اگر دارید: خروج)' : 'ساختار خرید تأییدشده') + (a.valid && a.opp && a.opp.buy ? ' · ورود ' + num(a.opp.buy[0]) + '–' + num(a.opp.buy[1]) + ' · حد ضرر ' + num(a.opp.stop) : '') + (a.valid ? '' : ' · ' + esc(a.gate || '')),
    (S.confirmed || []).length ? 'با این فیلتر مورد تأییدشده‌ای نیست.' : ['هیچ سیگنال تأییدشده‌ای وجود ندارد.'].concat(blockerLines(S)).join('\n'), 'سیگنال‌های تأییدشده'); }
function nearList(S, args) { const o = parseArgs(args), L = S.near.filter(a => matchQ(a, o)); return pageOf(L, o, '/near', a => '🟡 ' + esc(a.sym) + ' — ' + esc((a.opp && a.opp.statusFa) || '') + (a.opp && a.opp.why ? ' · ' + esc(a.opp.why.slice(0, 90)) : ''), 'دارایی نزدیک به فرصت (با این فیلتر) وجود ندارد.', 'نزدیک به فرصت'); }
function find(S, args) { const o = parseArgs(args); if (!o.q && !o.market) return 'جستجو: /find بخشی از نماد یا نام (مثلاً /find فولاد) — با فیلتر بازار: /find صندوق طلا'; const L = (S.assets || []).filter(a => matchQ(a, o)); return pageOf(L, o, '/find ' + (args || []).filter(t => !/^\d+$/.test(t)).join(' '), a => '• ' + esc(a.sym) + ' (' + esc(a.name || '') + ') · ' + (MK[a.market] || '—') + ' · ' + num(a.px) + (a.opp ? ' · ' + esc(a.opp.statusFa) : '') + ' → /asset ' + esc(a.sym), 'چیزی پیدا نشد.', 'نتایج جستجو'); }
function oppListOld(S) { if (!S.opps.length) return 'اکنون هیچ فرصت معاملاتی معتبری وجود ندارد' + (S.dates && S.dates.warn ? ' — ' + esc(S.dates.warn) : '') + '.'; return S.opps.slice(0, 15).map(a => (isExit(a.opp) ? '🔴 ' : '🟢 ') + esc(a.sym) + ' · ' + esc(a.opp.a9Fa) + ' · ورود ' + (a.opp.buy ? num(a.opp.buy[0]) + '–' + num(a.opp.buy[1]) : '—') + ' · حد ضرر ' + num(a.opp.stop) + ' · R/R ' + (isF(a.opp.rr) ? fa(a.opp.rr.toFixed(1)) : '—')).join('\n'); }
function asset(a) {
  const L = ['🔎 ' + esc(a.sym) + ' (' + esc(a.name || '') + ') · ' + (MK[a.market] || '—'), 'قیمت: ' + num(a.px), 'وضعیت: ' + esc(a.status || '—')];
  ['S', 'M', 'L'].forEach(z => { const f = a.fc[z]; if (!f) { L.push(HZ[z] + ': پیش‌بینی ندارد' + (z === 'M' && a.cov ? ' — ' + esc(a.cov) : '')); return; } const d = f.dir === 'up' ? 'صعودی' : f.dir === 'down' ? 'نزولی' : 'خنثی'; L.push(HZ[z] + ' (' + fa(f.h) + ' جلسه): ' + d + ' · صعود ' + pc(f.pu) + ' / نزول ' + pc(f.pd) + (f.band ? ' · پایه ' + num(f.band[1]) : '') + ' · ' + esc(a.model[z] ? a.model[z].tierFa : '')); });
  if (a.opp) { L.push('— فرصت: ' + esc(a.opp.statusFa)); if (a.opp.active) L.push(...levels(a.opp)); } else L.push('فرصت معاملاتی: وجود ندارد.'); return L.join('\n');
}
function fresh(S) {
  const L = ['🕒 زمان آخرین به‌روزرسانی منابع'], F = S.files || {}, nm = { central: 'حکم مرکزی و سیگنال‌ها', ammim: 'پیش‌بینی‌های AMMIM', research: 'تحقیق و اعتبارسنجی', modellab: 'آزمایشگاه مدل' };
  Object.keys(F).forEach(k => L.push('• ' + (nm[k] || k) + ': ' + when(F[k].at) + (F[k].by === 'cloud' ? ' (موتور ابری)' : ' (رایانه)')));
  if (S.stamps) { if (S.stamps.central) L.push('• محاسبهٔ حکم مرکزی: ' + when(S.stamps.central)); if (S.stamps.ammimNow) L.push('• محاسبهٔ پیش‌بینی جاری: ' + when(S.stamps.ammimNow)); }
  if (S.live && S.live.sources) S.live.sources.forEach(s => L.push('• داده زنده — ' + esc(s.name || s.id) + ': ' + (s.lastOk ? when(s.lastOk) : '—') + ' (' + esc(s.state) + ')')); else L.push('• داده زنده: جمع‌آورنده در این چرخه پاسخ نداد');
  return L.join('\n');
}
function status(S, st) {
  const D = S.dates, L = ['🩺 وضعیت سیستم', D ? esc(D.fa) : 'تاریخ‌ها نامشخص']; if (D && D.warn) L.push('⚠️ ' + esc(D.warn)); L.push('دارایی‌های تحت پوشش: ' + fa(S.n) + ' · فرصت معتبر: ' + fa(S.opps.length)); L.push('مدل‌ها: ' + (S.models ? esc(JSON.stringify(S.models.n || S.models.counts || {})) : '—'));
  L.push('تعارض‌های یکپارچگی: ' + fa((S.check || []).length)); if (st) L.push('آخرین چرخهٔ ربات: ' + when(st.lastCycle) + (st.lastErr ? ' · خطا: ' + esc(st.lastErr) : '')); L.push(''); L.push(fresh(S)); return L.join('\n');
}
const REC = { HOLD: 'نگهداری (HOLD)', SELL: 'فروش (SELL)', REDUCE: 'کاهش (REDUCE)', ADD: 'افزودن (ADD)', NA: 'عدم اقدام (NO ACTION)' };
module.exports = { REC, nearList, confList, blockerLines, find, parseArgs, opp, levelChange, foot, fresh, HZN, change, hit, ended, market, oppList, asset, status, esc, isExit, when, shamsi, num, pc, fa };
