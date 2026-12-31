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
  const L = ['📊 وضعیت بازار — ' + when(S.at)].concat(deskSummary(S), ['', '🧭 نمای جهت مدل‌های Hub (آزمایشی تا وقتی مدل تأیید نشده؛ دستور معامله نیست):']); (S.overview || []).forEach(m => { const d = (m.up || 0) + (m.down || 0) + (m.flat || 0);
    L.push('• ' + esc(m.fa) + ': ' + fa(m.n) + ' دارایی' + (m.nConf ? ' · تأیید ساختاری ' + fa(m.nConf) : '') + ' · ' + (d ? 'صعودی ' + fa(m.up) + ' / نزولی ' + fa(m.down) + ' / خنثی ' + fa(m.flat) + hzTag(m) : 'دید جهت‌دار معتبر ندارد') + (m.nodir ? ' · بدون مدل جهت ' + fa(m.nodir) : '') + (m.nofc ? ' · بدون پیش‌بینی جاری ' + fa(m.nofc) : '')); });
  L.push('«بدون مدل جهت» خنثی نیست: مدل جهت برای آن گروه و افق در آزمون رد شده و فقط سقف/کف و ریسک منتشر می‌شود.');
  const D = S.dates; if (D && D.warn) L.push('⚠️ ' + esc(D.warn));
  const nr = S.near || [], nEntry = nr.filter(a => /ورود|تأیید/.test(a.nearWhy || '')).length;
  L.push('تأییدشده‌های ساختاری (/signals): ' + fa((S.confirmed || []).length) + (S.opps.length ? ' · فرصت معتبر موتور جهت: ' + fa(S.opps.length) : '') + ' · نزدیک محدودهٔ ورود: ' + fa(nEntry) + ' · نزدیک سقف/کف احتمالی (فرصت نیست): ' + fa(nr.length - nEntry)); return L.join('\n');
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
  const L = ['🕒 زمان آخرین به‌روزرسانی منابع'], F = S.files || {}, nm = { actiondesk: 'میز اقدام', central: 'حکم مرکزی و سیگنال‌ها', ammim: 'پیش‌بینی‌های AMMIM', research: 'تحقیق و اعتبارسنجی', modellab: 'آزمایشگاه مدل' };
  Object.keys(F).forEach(k => L.push('• ' + (nm[k] || k) + ': ' + when(F[k].at) + (F[k].by === 'cloud' ? ' (موتور ابری)' : ' (رایانه)')));
  if (S.stamps) { if (S.stamps.central) L.push('• محاسبهٔ حکم مرکزی: ' + when(S.stamps.central)); if (S.stamps.ammimNow) L.push('• محاسبهٔ پیش‌بینی جاری: ' + when(S.stamps.ammimNow)); }
  if (S.live && S.live.sources) S.live.sources.forEach(s => L.push('• داده زنده — ' + esc(s.name || s.id) + ': ' + (s.lastOk ? when(s.lastOk) : '—') + ' (' + esc(s.state) + ')')); else L.push('• داده زنده: جمع‌آورنده در این چرخه پاسخ نداد');
  return L.join('\n');
}
/* stock sessions and the Hub's mixed last date apart: currency, gold and crypto trade on Fridays and exchange holidays too */
const jal = ymd => { const d = String(ymd || '').replace(/-/g, ''); if (!/^\d{8}$/.test(d)) return '—'; try { const J = require('../market/jcal.js'); return fa(J.toJ(J.gd(+d))); } catch (e) { return fa(d.slice(0, 4) + '/' + d.slice(4, 6) + '/' + d.slice(6)); } };
function dateLines(S) {
  const D = S.dates, K = S.desk, L = ['آخرین جلسهٔ بورس در سامانه: ' + (K && K.dataThrough ? esc(K.dataThrough) : '—')];
  if (!D) return L.concat('تاریخ‌های مدل‌های Hub نامشخص');
  L.push('آخرین دادهٔ پیش‌بینی‌های Hub: ' + jal(D.lastData) + ' (ارز، طلا و رمزارز جمعه و تعطیلی بورس هم داده دارند)');
  L.push('پایان دورهٔ آزمون مدل: ' + jal(D.testTo) + ' · زمان برازش/انتشار مدل: ' + (D.fitAt ? when(D.fitAt) : '—') + ' · زمان محاسبهٔ پیش‌بینی: ' + (D.forecastAt ? when(D.forecastAt) : '—'));
  return L;
}
function status(S, st) {
  const D = S.dates, L = ['🩺 وضعیت سیستم'].concat(dateLines(S)); if (D && D.warn) L.push('⚠️ ' + esc(D.warn)); L.push('دارایی‌های تحت پوشش: ' + fa(S.n)); deskSummary(S).forEach(x => L.push(x));
  const mn = S.models && (S.models.n || S.models.counts) || {}; L.push('مدل‌های جهت موتور Hub: تأییدشده ' + fa(mn.approved || 0) + ' · آزمایشی ' + fa(mn.trial || 0) + ' · بدون مدل ' + fa(mn.none || 0) + ' · کهنه ' + fa(mn.stale || 0) + ' · بدون داده ' + fa(mn.nodata || 0) + ' (مدل آزمایشی پیش‌بینی می‌دهد، اما فرصت معتبر نمی‌سازد)');
  if (S.desk) L.push('قاعده‌های آزموده‌شدهٔ میز اقدام: ' + fa(S.desk.models));
  L.push('تعارض‌های یکپارچگی: ' + fa((S.check || []).length)); if (st) L.push('آخرین چرخهٔ ربات: ' + when(st.lastCycle) + (st.lastErr ? ' · خطا: ' + esc(st.lastErr) : '')); L.push(''); L.push(fresh(S)); return L.join('\n');
}
/* ---------- Action desk (the same file and order as the app's «میز اقدام» tab) ----------
   strict list = rules positive walk-forward after cost in all three periods (pre-1400, 1400 onward, last 12 months); buy-queue trades = their own tab.
   Nothing here is computed: levels, horizons, ranges and reasons are the desk's own fields. Untested levels are said to be untested, never filled in. */
const KINDFA = { alloc: 'تخصیص', sq: 'هشدار صف فروش', bq: 'هشدار صف خرید', buy: 'معاملهٔ صف خرید' };
const deskIcon = x => x.kind === 'sq' ? '🔴' : x.kind === 'buy' ? '🟢' : x.kind === 'alloc' ? '🔷' : '🟡';
/* the desk is behind only when its own job says a newer stock session exists that could not be added (a closed day is not one).
   The Hub's own last date mixes in currency, gold and crypto, which also have Fridays and exchange holidays, so it says nothing here. */
const BEHIND = { 'missing-session': 1, coverage: 1, 'session-mismatch': 1, fetch: 1, 'no-overview': 1 };
function deskAge(S) { const K = S.desk, j = K && K.job; if (!K || !j || j.ok !== false || !BEHIND[j.code] || (j.deskAsOf && j.deskAsOf !== K.asOf)) return null; return '⚠️ این فهرست بر قیمت پایانی ' + esc(K.dataThrough || K.asOf) + ' ساخته شده؛ جلسهٔ تازه‌تر هنوز به سامانه نرسیده است.'; }
// until when a buy of the desk may be entered and when it is sold (altis.js, from the published sessions); null when Altis has another desk
function dead(S) { const K = S.desk; return K && K.F ? require('./altis').deadline(K.F, S.now || Date.now()) : null; }
const GONE = D => 'مهلت خرید این فهرست تا ۱۲:۳۰ ' + require('./altis').dayFa(D.e) + ' بود و تمام شده است؛ دستور خرید نیست.';
function deskRow(x, D) {
  const L = [(x.rank != null ? fa(x.rank) + '. ' : '• ') + deskIcon(x) + ' ' + esc(x.sym) + ' · ' + esc(x.actFa || KINDFA[x.kind] || '')];
  if (x.kind === 'alloc') { L.push('   وزن‌ها: ' + (x.weights || []).map(w => esc(w[0]) + ' ' + pc(w[1])).join('، ') + ' · ' + esc(x.when || '')); }
  if (x.entry) L.push('   ورود: ' + num(x.entry.lo) + '–' + num(x.entry.hi) + ' (' + esc(x.entry.when || '') + ')');
  if (x.kind === 'buy' && D) L.push('   مهلت خرید: تا ۱۲:۳۰ ' + require('./altis').dayFa(D.e) + ' · حداکثر قیمت ' + num(x.entry && x.entry.hi));
  if (x.kind === 'buy') L.push('   خروج: ' + (D ? 'پایانی ' + require('./altis').dayFa(D.exit(x.horizon)) + '، ' + fa(x.horizon) + ' جلسه پس از ورود' : 'زمانی پس از ' + fa(x.horizon) + ' جلسه') + ' · حد ضرر و هدف قیمتی: آزموده نشده، تعیین نمی‌شود');
  else if (isF(x.horizon)) L.push('   افق: ' + fa(x.horizon) + ' جلسه');
  if (x.exp && isF(x.exp.m)) L.push('   بازده خالص مورد انتظار: ' + pc(x.exp.m, 1) + ' (دامنهٔ ۱۰ تا ۹۰ درصد: ' + pc(x.exp.lo, 1) + ' تا ' + pc(x.exp.hi, 1) + ')' + (isF(x.rr) ? ' · R/R ' + fa(x.rr.toFixed(1)) : ''));
  else if (isF(x.prob)) L.push('   احتمال واسنجی‌شده: ' + pc(x.prob) + ' در ' + fa(x.horizon) + ' جلسه' + (isF(x.prob1) ? ' · جلسهٔ بعد ' + pc(x.prob1) : ''));
  return L.join('\n');
}
// the short rule is no buy signal from market/verdict.js OFF.since on
const VDO = require('../market/verdict.js').OFF, shortOff = K => !!K && Number(String(K.asOf || '').replace(/\D/g, '').slice(0, 8)) >= VDO.since;
const SHORTOFF = 'قاعدهٔ کوتاه‌مدت (معامله‌های صف خرید) از ' + VDO.day + ' سیگنال خرید نیست؛ در ۱۲ ماه اخیر از سهم‌های دیگر بهتر نبوده است. خریدهای معتبر: /signals و /medium';
function deskList(S, args, which) {
  const K = S.desk; if (!K) return 'میز اقدام در دسترس نیست (فایل actiondesk.json منتشر نشده است).';
  if (which === 'buy' && shortOff(K)) return SHORTOFF;
  const o = parseArgs(args), buy = which === 'buy', all = buy ? K.buy : K.strict, L = all.filter(x => (!o.q || String(x.sym).toUpperCase().includes(o.q) || String(x.name || '').toUpperCase().includes(o.q)) && (!o.side || (o.side === 'sell') === (x.kind === 'sq')));
  const head = buy ? 'معامله‌های صف خرید' : 'فهرست سخت‌گیرانه', cmd = buy ? '/trades' : '/opportunities';
  if (!L.length) return all.length ? 'با این فیلتر موردی نیست.' : buy ? 'امروز هیچ معاملهٔ صف خریدی شرط ورود ندارد.' : 'امروز هیچ قاعدهٔ آزموده‌شده‌ای فعال نیست.';
  const D = buy ? dead(S) : null; if (D && !D.ok) return GONE(D) + ' فهرست تازه پس از رسیدن دادهٔ جلسهٔ بعد: /signals';
  const n = Math.ceil(L.length / 8), p = Math.min(o.page, n), rows = L.slice((p - 1) * 8, p * 8).map(x => deskRow(x, D)), T = [];
  T.push('📋 میز اقدام — ' + head + ' — ' + fa(L.length) + ' مورد · صفحهٔ ' + fa(p) + ' از ' + fa(n)); T.push('داده تا: ' + esc(K.dataThrough || '—') + ' · برای: ' + esc(K.forDay || '—'));
  const age = deskAge(S); if (age) T.push(age);
  if (!buy && p === 1) T.push('ترتیب: سبد، سپس هشدارهای صف فروش و صف خرید به احتمال واسنجی‌شده. هشدار صف دستور معامله نیست.');
  if (buy && p === 1) T.push('قاعده: ' + esc(K.methodBuy).slice(0, K.unranked ? 900 : 420));
  T.push(''); T.push(rows.join('\n')); if (p < n) T.push('\nصفحهٔ بعد: ' + cmd + ' ' + fa(p + 1)); if (p > 1) T.push('صفحهٔ قبل: ' + cmd + ' ' + fa(p - 1));
  T.push(buy ? 'فهرست سخت‌گیرانه: /opportunities' : 'معامله‌های صف خرید: /trades'); T.push('جزئیات و دلیل هر مورد: /desk نماد'); T.push('⚠️ اطلاع‌رسانی است، نه دستور معامله؛ تضمین سود وجود ندارد.'); return T.join('\n');
}
function deskItem(S, args) {
  const K = S.desk; if (!K) return 'میز اقدام در دسترس نیست.'; const q = (args || []).join(' ').trim().toUpperCase(); if (!q) return 'نمونه: /desk فملی';
  const L = K.strict.concat(K.buy).filter(x => String(x.sym).toUpperCase() === q); if (!L.length) return 'این نماد امروز در میز اقدام نیست (هیچ قاعدهٔ آزموده‌شده‌ای برای آن فعال نیست).';
  const D = dead(S);
  return L.map(x => { const T = [deskIcon(x) + ' ' + esc(x.sym) + (x.name ? ' (' + esc(x.name) + ')' : '') + ' — ' + (x.list === 'buy' ? 'معامله‌های صف خرید' : 'فهرست سخت‌گیرانه') + (x.rank != null ? '، رتبهٔ ' + fa(x.rank) : '، بدون رتبه'), 'اقدام: ' + esc(x.actFa || KINDFA[x.kind] || '')].concat(x.kind === 'buy' && shortOff(K) ? ['⛔️ ' + SHORTOFF] : D && !D.ok && x.kind === 'buy' ? ['⛔️ ' + GONE(D)] : [], deskRow(x, D).split('\n').slice(1).map(l => l.trim()));
    (x.why || []).forEach(w => T.push('• ' + esc(w))); if (x.confirm) T.push('تأیید: ' + esc(x.confirm)); if (x.invalid) T.push('ابطال: ' + esc(x.invalid)); (x.risks || []).forEach(r => T.push('ریسک: ' + esc(r))); if (x.validation) T.push('اعتبارسنجی: ' + esc(x.validation));
    T.push('داده تا: ' + esc(K.dataThrough || '—')); return T.join('\n'); }).join('\n\n') + '\n\n⚠️ اطلاع‌رسانی است، نه دستور معامله.';
}
function deskSummary(S) {
  const K = S.desk; if (!K) return ['میز اقدام: در دسترس نیست'];
  const k = K.kinds || {}, L = ['📋 میز اقدام (داده تا ' + esc(K.dataThrough || '—') + ')', '• فهرست سخت‌گیرانه: ' + fa(K.strict.length) + ' مورد' + (k.alloc ? ' — سبد ' + fa(k.alloc) : '') + (k.sq ? ' · هشدار صف فروش ' + fa(k.sq) : '') + (k.bq ? ' · هشدار صف خرید ' + fa(k.bq) : '') + ' → /opportunities', '• معامله‌های صف خرید: ' + fa(K.buy.length) + ' نماد' + (shortOff(K) ? '؛ فقط برای اطلاع، سیگنال خرید نیست' : '') + ' → /trades', '• بدون قاعدهٔ فعال امروز: ' + fa(K.noSig) + ' نماد'];
  if (K.job && K.job.deskAsOf === K.asOf) L.push((K.job.ok === false ? '⚠️ ' : 'ℹ️ ') + esc(K.job.fa));
  return L;
}

const REC = { HOLD: 'نگهداری (HOLD)', SELL: 'فروش (SELL)', REDUCE: 'کاهش (REDUCE)', ADD: 'افزودن (ADD)', NA: 'عدم اقدام (NO ACTION)' };
module.exports = { shortOff, deskList, deskItem, deskSummary, deskRow, deskAge, KINDFA, REC, nearList, confList, blockerLines, find, parseArgs, opp, levelChange, foot, fresh, HZN, change, hit, ended, market, oppList, asset, status, esc, isExit, when, shamsi, num, pc, fa };
