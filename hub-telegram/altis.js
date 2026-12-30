'use strict';
/* Altis cloud data for the Telegram bot (2026-12-18).
 * The bot reads the same files the Altis app (market/) reads, so the phone, the Windows app and Telegram show one thing:
 *   market/data/forecast.json  signals (buy lists of the action desk, the allocation rule), queue warnings, forecasts, index risk
 *   market/data/optledger.json option strategies and their walk-forward / historical-test verdicts, option orders
 *   market/data/phone.json     the reminder that wakes the phone after each session, and whether the day's session has arrived (scripts/market/nudge.mjs)
 *   market/data/chain.json     the stage of the next list, from the close of a session to the published list (scripts/market/chain.mjs)
 *   market/data/bonds.json     treasury-bill yields (only when a session's fixed-income rows reached the cloud)
 * They are read from raw.githubusercontent.com (the base branch) every cycle, so the bot needs neither Finance Hub nor the user's PC.
 * Nothing here computes a signal: it shows what the engine published and only while it is valid (the desk's buy list is for the
 * session after its data date; after that session it is not shown as an order). Pure helpers take `now` for tests. */
const fs = require('fs'), path = require('path');
const J = require('../market/jcal.js'), OS = require('../market/optstrat.js'), CH = require('../market/chain.js');
const M = require('./messages');
const MED = require('./medium');   // the weekly medium-term list
const VD = require('../market/verdict.js');   // one verdict per symbol, the same answer as the page
const { esc, fa, num } = M;
const RAW = 'https://raw.githubusercontent.com/amir6990/Signal/claude/iran-stock-signals-excel-guqwon/market/data/';
const FILES = { F: 'forecast.json', L: 'optledger.json', B: 'bonds.json', P: 'phone.json', K: 'chain.json' };   // K: where the next list stands (scripts/market/chain.mjs)
const TEH = 210 * 6e4, CLOSE = 12 * 60 + 30;   // the exchange closes at 12:30 Tehran
const pct = (v, d, sign) => typeof v !== 'number' || !isFinite(v) ? '—' : (sign !== false && v > 0 ? '+' : '') + fa((v * 100).toFixed(d == null ? 0 : d)) + '٪';

/* ---------- reading ---------- */
async function getOne(cfg, f) {
  if (cfg.altisDir) { try { return { j: JSON.parse(fs.readFileSync(path.join(cfg.altisDir, f), 'utf8')), from: 'dir' }; } catch (e) { return { j: null, from: 'dir', err: e.code === 'ENOENT' ? null : e.message }; } }
  try {
    const r = await fetch((cfg.altisBase || RAW) + f + '?t=' + Date.now(), { signal: AbortSignal.timeout(20000), cache: 'no-store' });
    if (r.status === 404) return { j: null, from: 'raw' };
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { j: await r.json(), from: 'raw' };
  } catch (e) {   // the copy checked out with the bot (older, but the same files)
    try { return { j: JSON.parse(fs.readFileSync(path.resolve(__dirname, '../market/data', f), 'utf8')), from: 'checkout', err: e.message }; } catch (x) { return { j: null, from: 'none', err: e.message }; }
  }
}
async function load(cfg) {
  const A = { at: Date.now(), err: [] };
  for (const k of Object.keys(FILES)) { const r = await getOne(cfg, FILES[k]); A[k] = r.j; if (r.err) A.err.push(FILES[k] + ': ' + String(r.err).slice(0, 80)); if (k === 'F') A.from = r.from; }
  if (A.L && A.F && A.F.cal) A.L.cal = A.F.cal;
  return A;
}

/* ---------- time (Tehran) ---------- */
function tnow(now) { const d = new Date(now + TEH), ymd = d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); return { jdn: J.gd(ymd), min: d.getUTCHours() * 60 + d.getUTCMinutes(), h: d.getUTCHours() }; }
const jfa = jdn => jdn == null ? '—' : fa(J.toJ(jdn));
const gfa = ymd => { const x = J.gd(ymd); return x == null ? '—' : jfa(x); };
// the desk's buy list is for the session after its data date: valid on the data day itself and in that next session until the close
function deskDay(F) { const d = F && F.src && F.src.desk; return d ? J.jd(d.dataThrough) : null; }
// the sessions that really took place (F.cal, scripts/market/forecast.mjs), so an official holiday is not taken for the list's session
const entryOf = (D, cal, now) => J.entry({ D, C: J.sessions(cal), A: null, now });
function deskEntry(F, now) { const D = deskDay(F); return D == null ? null : entryOf(D, F.cal, now); }
function deskLive(F, now) { const e = deskEntry(F, now); return !!(e && e.ok); }
const gone = e => 'برای جلسهٔ ' + jfa(e.e) + ' بود و آن جلسه گذشته است' + (e.sure ? '' : ' (تاریخ از روی تقویم است؛ اگر آن روز تعطیل رسمی بوده، فهرست برای اولین جلسهٔ پس از آن است)');
// the deadline of a desk buy: 12:30 of the one session it is for (a later entry was tested and did not pass, docs/ENTRY_WINDOW.md), and the session it is sold in
const dayFa = k => J.day(k) + ' ' + jfa(k);
function deadline(F, now) { const e = deskEntry(F, now); return e && { F, e: e.e, ok: e.ok, sure: e.sure, exit: h => J.exit(J.sessions(F.cal), e.e, h) }; }
const WINWHY = 'خرید دیرتر از این جلسه آزموده شد و قبول نشد؛ نمادی که هنوز شرط را داشته باشد در فهرست بعدی با مهلت تازه می‌آید.';
const BUYHOW = 'در قیمت پایانی همان جلسه بخرید و فقط اگر صف خرید نشد؛ خروج زمانی است و حد ضرر آزموده نشده. ' + WINWHY;
// every verdict of the moment (market/verdict.js): what may be bought, for how long, and what a list held and may not be bought
function verdicts(F, now) { const V = MED.view(F, now, deskLive(F, now)); return V ? V.X : VD.lists(F || {}, null, deskLive(F, now)); }
function liveOrders(F, now) { const k = new Set(deskLive(F, now) ? verdicts(F, now).short.map(x => x.s) : []); return ((F && F.orders) || []).filter(o => o.kind === 'alloc' || (o.kind === 'buy' && k.has(o.sym))); }
// «بخر» or «نخر» in the first line, then the reason, the likelier queue and what a holder can do
function verdictText(F, q, now) {
  const X = verdicts(F, now), v = VD.of(F || {}, X, q); if (!v) return []; const b = v.b, D = b && b.frame === 'short' ? deadline(F, now) : null, L = [];
  if (v.v === 'buy') L.push('🟢 <b>' + esc(q) + ': بخر</b> — برای ' + (b.v ? 'حدود یک ماه' : '۱۰ جلسه'), 'مهلت: تا ۱۲:۳۰ ' + dayFa(b.v ? b.v.w : D.e) + (v.cap ? ' · حداکثر <b>' + num(v.cap) + '</b> ریال' : '') + ' · فروش: پایانی ' + dayFa(b.v ? b.v.x : D.exit(b.o.horizon || 10)), 'چرا: ' + esc(v.why) + '.', 'در صف خرید نخرید؛ آن روز بگذرد.');
  else L.push('🔴 <b>' + esc(q) + ': نخر</b> — ' + esc(v.why)); if (v.note) L.push(esc(v.note));
  L.push('صف محتمل: ' + esc(v.q.long)); if (v.h) L.push('اگر آن را دارید: ' + esc(v.h.t) + '. ' + esc(v.h.d)); return L.concat('');
}
// positions the earlier buy lists opened that the tested rule still holds (the same count as the app's «سیگنال‌ها» tab):
// entered at the close of the session after the list's date, sold at the close of the horizon-th session after that.
function exitsDue(F, now) {
  const t = tnow(now).jdn, R = [], C = J.sessions(F && F.cal), X = verdicts(F, now), DL = deadline(F, now);
  ((F && F.opens) || []).forEach(r => {
    const D = J.jd(r.date); if (D == null || t == null) return;
    const h = r.horizon || 10, e = C.next(D), x = J.exit(C, e, h); let n = 0;
    if (!(e < t && x >= t)) return;
    for (let k = e; k < t; k = C.next(k)) n++;
    // sold and bought at the same close is the same as held, less two costs: a name whose verdict is «بخر» again is kept until its new sale date
    const y = X.buy[VD.key(r.sym)], kp = !y ? null : y.v ? (y.v.x > x ? y.v.x : null) : r.date !== F.src.desk.dataThrough && DL ? DL.exit(y.o.horizon || 10) : null;
    R.push({ sym: r.sym, n: r.n, date: r.date, entry: e, exit: x, h, held: Math.min(n, h), due: x === t && !kp, keep: kp, exp: r.exp });
  });
  return R.sort((a, b) => a.exit - b.exit || (a.sym < b.sym ? -1 : a.sym > b.sym ? 1 : 0));
}
// option orders: only strategies whose record passed, only rows recorded for the latest session, only until the close of the session after it
function optPassed(L) { return !L || !L.stats ? [] : Object.keys(OS.META).filter(k => L.stats[k] && L.stats[k].status === 'passed'); }
function optEntry(L, now) { const D = L && J.gd(L.asOf); return D == null ? null : entryOf(D, L.cal, now); }
function optOrders(L, now) { const ok = optPassed(L), en = optEntry(L, now); if (!ok.length || !en || !en.ok) return []; return (L.open || []).filter(e => e.d === L.asOf && ok.indexOf(e.k) >= 0 && e.o && J.gd(+e.end) > en.e); }   // a contract that expires by the entry session is not an order

// where the next list stands, in the page's own words (market/chain.js)
const stageArg = (A, now) => { const d = A && A.F && A.F.src && A.F.src.desk; return d && d.asOf ? { now, cal: A.F.cal, chain: A.K || null, desk: d.asOf } : null; };
function stage(A, now) { const a = stageArg(A, now); return a && CH.view(a); }
function stageLine(A, now) { const v = stage(A, now); return v ? esc(v.t) + (v.eta ? ' آماده شدن: حدود ساعت ' + CH.hm(v.eta) + '.' : '') + (v.act ? ' ' + esc(v.act) : '') : null; }

/* ---------- messages ---------- */
const WHY = { 'positive in fewer than 60% of expiry dates': 'در کمتر از ۶۰٪ سررسیدها سودده بود', 'mean return after fees not positive': 'میانگین بازده پس از کارمزد مثبت نبود', 'not positive with the spread doubled': 'با دو برابر اختلاف خرید و فروش مثبت نماند', 'not positive in both halves of the period': 'در هر دو نیمهٔ دوره مثبت نبود' };
const NOGUAR = '⚠️ هیچ‌کدام سود را تضمین نمی‌کند؛ تصمیم و حجم با شماست.';
function head(A) { const d = A.F && A.F.src && A.F.src.desk; return 'دادهٔ بازار تا ' + esc(d && d.dataThrough || '—'); }
function orderLine(o, i, D, full) {   // D: deadline() of the desk's list; full: one symbol, with every condition
  if (o.kind === 'alloc') return (i + 1 ? fa(i + 1) + '. ' : '') + '🧺 <b>' + esc(o.sym) + '</b> — ' + esc(o.act || '') + (o.when ? '؛ ' + esc(o.when) : '') + (o.exp ? ' · بازده خالص مورد انتظار ' + pct(o.exp.m, 1) : '');
  const top = fa(i + 1) + '. 🟢 <b>خرید ' + esc(o.sym) + '</b>' + (o.n ? ' (' + esc(o.n) + ')' : '') + (o.again ? ' · در فهرست ' + esc(o.again) + ' هم بود' : ''), h = o.horizon || 10;
  const qw = D && MED.QW[VD.queue(D.F, o.sym).c];
  // in a list the conditions that are the same for every row stand once above it (BUYHOW), so the message stays short enough to be sent whole
  if (D && !full) return top + '\n   مهلت خرید: <b>تا ۱۲:۳۰ ' + dayFa(D.e) + '</b>' + (o.entry ? ' · حداکثر <b>' + num(o.entry.hi) + '</b> ریال' : '') + '\n   فروش: پایانی ' + dayFa(D.exit(h)) + (o.exp ? ' · بازده خالص مورد انتظار ' + pct(o.exp.m, 1) : '') + (qw ? ' · ' + qw : '');
  return top + (D ? '\n   مهلت خرید: <b>تا ۱۲:۳۰ ' + dayFa(D.e) + '</b>' + (D.sure ? '' : ' (از روی تقویم)') + '، در قیمت پایانی و فقط اگر صف خرید نشد' : '\n   کی: ' + esc((o.entry && o.entry.when) || o.act || '')) +
    (o.entry ? '\n   حداکثر قیمت خرید: <b>' + num(o.entry.hi) + '</b> ریال (بازهٔ ورود از ' + num(o.entry.lo) + ')' : '') +
    '\n   فروش: پایانی ' + (D ? dayFa(D.exit(h)) + '، جلسهٔ ' + fa(h) + ' پس از ورود' : 'جلسهٔ ' + fa(h) + ' پس از ورود') + (o.stop ? ' · حد ضرر ' + num(o.stop) : ' (خروج زمانی؛ حد ضرر آزموده نشده)') +
    (o.exp ? '\n   بازده خالص مورد انتظار: ' + pct(o.exp.m, 1) + ' (بازهٔ ' + pct(o.exp.lo, 0) + ' تا ' + pct(o.exp.hi, 0) + ')' : '') +
    (typeof o.fill === 'number' ? ' · احتمال اجرا ' + pct(o.fill, 0, false) : '');
}
function exitLine(x) { return x.keep ? '🟢 <b>' + esc(x.sym) + ' را نگه دارید</b> — حکم آن دوباره «بخر» است؛ فروش پایانی ' + dayFa(x.keep) + '\n   برای کسی که طبق فهرست خرید ' + esc(x.date) + ' خرید.' : (x.due ? '🔴 <b>فروش ' + esc(x.sym) + '</b> — <b>امروز</b>' : '⏳ <b>نگه‌داری ' + esc(x.sym) + '</b> — فروش') + ' · پایانی ' + jfa(x.exit) + ' (جلسهٔ ' + fa(x.h) + ' پس از ورود)\n   برای کسی که طبق فهرست خرید ' + esc(x.date) + ' در پایانی ' + jfa(x.entry) + ' خرید.'; }
function optLine(e, L) {
  const m = OS.META[e.k] || { fa: e.k }, tn = { C: 'اختیار خرید', P: 'اختیار فروش' }, shares = e.size || 1000;
  // one line per leg: side, symbol, how many for one unit, limit price per share, the leg's money (Amir, 2026-12-21: «خیلی شفاف»)
  const steps = (e.o || []).map(x => {
    const buy = x[1] === 'buy', side = buy ? '🟢 <b>بخرید</b>' : '🔴 <b>بفروشید</b>', lim = buy ? 'حداکثر' : 'حداقل', amt = num(Math.round(x[2] * shares)) + ' ریال ' + (buy ? 'پرداخت' : 'دریافت');
    if (x[0] === 'base') return '   ' + side + ' · سهم پایه <b>' + esc(e.uaS) + '</b> · تعداد ' + fa(shares) + ' سهم · قیمت ' + lim + ' ' + num(x[2]) + ' ریال · مبلغ ' + amt;
    const i = x[0]; return '   ' + side + ' · <b>' + esc((e.s || [])[i] || '') + '</b> (' + (tn[(e.t || [])[i]] || 'قرارداد') + '، اعمال ' + num((e.K || [])[Math.min(i, (e.K || []).length - 1)]) + ') · تعداد ۱ قرارداد (' + fa(shares) + ' سهم) · قیمت ' + lim + ' ' + num(x[2]) + ' ریال برای هر سهم · مبلغ ' + amt;
  });
  const net = typeof e.cost === 'number' ? Math.round(e.cost * shares) : null;
  return '🟣 <b>' + esc(m.fa) + ' · ' + esc(e.uaS || '') + '</b>\n   کی: اولین جلسهٔ پس از ' + gfa(e.d) + '، از شروع معاملات' + (L && L.cal ? ' تا ۱۲:۳۰ ' + dayFa(entryOf(J.gd(e.d), L.cal, Date.now()).e) : '') + '، با سفارش محدود؛ اگر قیمت هر پا بدتر بود وارد نشوید.\n   سفارش‌ها برای هر واحد:\n' + steps.join('\n') +
    (net != null ? '\n   ' + (net >= 0 ? 'خالص پرداختی' : 'خالص دریافتی') + ' هر واحد با کارمزد: <b>' + num(Math.abs(net)) + ' ریال</b>' : '') +
    '\n   سررسید ' + gfa(+e.end) + (typeof e.days === 'number' ? ' (' + fa(e.days) + ' روز)' : '') + ' · تعداد واحد انتخاب شماست' + (typeof e.qty === 'number' ? '؛ با همین قیمت‌ها در صف حداکثر ' + fa(e.qty) + ' واحد بود.' : '.') +
    '\n   خروج: نگه‌داری تا سررسید ' + gfa(+e.end) + ' · بیشترین زیان هر قرارداد ' + num(Math.round(Math.abs(e.ml || 0) * shares)) + ' ریال · بیشترین سود ' + (e.mx != null ? num(Math.round(e.mx * shares)) + ' ریال' : 'بدون سقف');
}
// /signals [page] — or /signals SYMBOL for one order in full
function signals(A, args, now) {
  const F = A.F; if (!F) return 'دادهٔ Altis هنوز خوانده نشده است. چند دقیقهٔ دیگر دوباره بفرستید.';
  const q = (args || []).filter(x => !/^\d+$/.test(x)).join(' ').trim(), page = Math.max(1, +((args || []).find(x => /^\d+$/.test(x)) || 1));
  const O = liveOrders(F, now), B = O.filter(o => o.kind === 'buy').sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9)), AL = O.filter(o => o.kind === 'alloc'), XA = exitsDue(F, now), DL = deadline(F, now), X = XA.filter(x => x.due), XH = XA.filter(x => !x.due), OP = optOrders(A.L, now);
  if (q) return signalOne(A, q, now);
  const PG = 8, n = Math.max(1, Math.ceil(B.length / PG)), p = Math.min(page, n), L = ['📊 <b>سیگنال‌های Altis</b> — ' + head(A), ...(p === 1 && MED.view(F, now) ? ['', ...MED.short(F, now), ...(F.info ? [] : ['⚡️ <b>کوتاه‌مدت</b> (خرید در یک جلسه، نگه‌داری ۱۰ جلسه)'])] : []),
    '🟢 خرید: ' + fa(F.info ? verdicts(F, now).month.length : B.length) + ' · 🔴 فروش امروز: ' + fa(X.length) + ' · 🟣 اختیار معامله: ' + fa(OP.length), ''];
  if (B.length) { L.push('<b>خرید</b> (به ترتیب امتیاز' + (n > 1 ? '، صفحهٔ ' + fa(p) + ' از ' + fa(n) : '') + '):'); L.push(...[MED.score(F, 'S1')].filter(Boolean), BUYHOW + (DL.sure ? '' : ' تاریخ‌ها از روی تقویم‌اند؛ تعطیل رسمی آن‌ها را عقب می‌برد.')); B.slice((p - 1) * PG, p * PG).forEach((o, i) => L.push(orderLine(o, (p - 1) * PG + i, DL))); if (p < n) L.push('صفحهٔ بعد: /signals ' + (p + 1)); L.push(''); }
  else if (F.info) L.push('قاعدهٔ کوتاه‌مدت از ' + VD.OFF.day + ' سیگنال خرید نیست؛ در ۱۲ ماه اخیر از سهم‌های دیگر بهتر نبوده است.' + (deskLive(F, now) ? '' : ' <b>فهرست تازه:</b> ' + (stageLine(A, now) || 'هنوز نرسیده است.')), '');
  else { const d = F.src && F.src.desk, s = F.src && F.src.deskStatus; L.push('<b>خرید:</b> ' + (d && !deskLive(F, now) ? 'فهرست خرید ' + gone(deskEntry(F, now)) + '؛ تا فهرست تازه نرسد، دستور خرید سهم نیست. ' + WINWHY + '\n<b>فهرست تازه:</b> ' + (stageLine(A, now) || (s && s.fa ? esc(s.fa) : 'هنوز نرسیده است.')) : 'قاعدهٔ آزموده‌شده برای جلسهٔ پیش رو روی هیچ نمادی فعال نشد.'), ''); }
  const NO = p === 1 ? verdicts(F, now).out.filter(o => o.frame === 'short') : []; if (NO.length) { L.push('<b>نخر</b>، با اینکه قاعده پیدایشان کرده بود:'); NO.slice(0, 10).forEach(o => L.push('• ' + esc(o.s) + ': ' + esc(o.why))); if (NO.length > 10) L.push('… و ' + fa(NO.length - 10) + ' نماد دیگر'); L.push(''); }
  if (p === 1) {
    if (AL.length) { L.push('<b>سبد</b>:'); AL.forEach(o => L.push(orderLine(o, -1))); L.push(''); }
    if (X.length) { L.push('<b>فروش امروز</b> (در قیمت پایانی):'); X.slice(0, 15).forEach(x => L.push(exitLine(x))); if (X.length > 15) L.push('… و ' + fa(X.length - 15) + ' مورد دیگر'); L.push(''); }
    if (XH.length) { const g = {}; XH.forEach(x => { const k = x.date + '|' + x.exit; (g[k] = g[k] || { date: x.date, exit: x.exit, n: 0 }).n++; });
      L.push('<b>در حال نگه‌داری</b> (برای کسی که طبق فهرست‌های قبلی خرید؛ امروز اقدامی نیست):'); Object.keys(g).forEach(k => L.push('• ' + fa(g[k].n) + ' نماد از فهرست ' + esc(g[k].date) + ' — فروش در پایانی ' + jfa(g[k].exit))); L.push(''); }
    if (OP.length) { L.push('<b>اختیار معامله</b>:'); OP.slice(0, 4).forEach(e => L.push(optLine(e, A.L))); L.push(''); }
    else L.push('<b>اختیار معامله:</b> ' + (optPassed(A.L).length ? optEntry(A.L, now) && !optEntry(A.L, now).ok ? 'دستورهای اختیار ' + gone(optEntry(A.L, now)) + '.' : 'استراتژی قبول‌شده امروز موقعیت تازه‌ای ندارد (یا دیدهٔ بازار اختیار این جلسه هنوز نرسیده است).' : 'هنوز هیچ استراتژی‌ای آزمون را قبول نکرده است.') + ' جزئیات: /options', '');
  }
  L.push('جزئیات هر نماد: /signals نماد · نمودار و اطلاعات: پلتفرم Altis، تب «سیگنال‌ها»', NOGUAR);
  return L.join('\n');
}
function signalOne(A, q, now) {
  const F = A.F, u = s => String(s || '').replace(/\s/g, '');
  const o = (F.orders || []).find(x => u(x.sym) === u(q)), live = o && (o.kind === 'alloc' || deskLive(F, now)), x = exitsDue(F, now).find(r => u(r.sym) === u(q));
  const name = (o && o.sym) || (x && x.sym) || q, L = verdictText(F, name, now), y = verdicts(F, now).buy[VD.key(name)];
  if (o && live && (o.kind === 'alloc' || (y && !y.v))) {
    L.push(orderLine(o, (o.rank || 1) - 1, deadline(F, now), true), ''); if (o.kind === 'buy') L.push('<b>چرا همین مهلت:</b> ' + WINWHY);
    if (o.why && o.why.length) L.push('<b>چرا:</b>', ...o.why.map(w => '• ' + esc(w)));
    if (o.confirm) L.push('<b>تأیید:</b> ' + esc(o.confirm)); if (o.invalid) L.push('<b>ابطال:</b> ' + esc(o.invalid));
    if (o.risks && o.risks.length) L.push('<b>ریسک‌ها:</b>', ...o.risks.map(w => '• ' + esc(w)));
    L.push('<b>اعتبارسنجی:</b> ' + esc(o.validation || '—'));
  } else if (o && !live) L.push('برای ' + esc(q) + ' فهرست خرید ' + esc((F.src.desk || {}).forDay || '') + ' دستور داشت، اما فقط ' + gone(deskEntry(F, now)) + ' و دیگر دستور نیست. ' + WINWHY);
  if (x) L.push('', exitLine(x));
  const md = MED.one(F, q, now); if (md.length) L.push('', ...md);
  const f = fcRows(F, q); if (f.length) L.push('', fcText(f));
  if (!L.length) return 'برای ' + esc(q) + ' امروز سیگنال یا پیش‌بینی‌ای نیست. نام نماد را همان‌طور که در بورس است بنویسید (مثلاً فملی).';
  L.push('', NOGUAR); return L.join('\n');
}
// forecasts
const FAM = { stock: 'سهام', eqfund: 'صندوق سهامی', gold: 'طلا و سکه', cmdty: 'کالا', fx: 'ارز', world: 'جهانی', index: 'شاخص' };
function fcRows(F, q) { const u = s => String(s || '').replace(/\s/g, '').toUpperCase(), k = u(q); return ((F && F.fc) || []).filter(r => u(r.sym) === k).concat(((F && F.index) || []).filter(r => u(r.sym) === k)).sort((a, b) => (a.model === 'FHS') - (b.model === 'FHS') || a.h - b.h); }
function fcText(R) {
  const L = ['📈 <b>پیش‌بینی ' + esc(R[0].sym) + '</b> (' + esc(FAM[R[0].fam || R[0].cls] || '') + ') — قیمت مبنا ' + num(R[0].px) + '، دادهٔ ' + gfa(R[0].d)];
  R.forEach(r => {
    if (r.model === 'FHS') { L.push('• ' + fa(r.h) + ' جلسه (بازهٔ تاریخی): ۸۰٪ بین ' + num(r.p80 && r.p80[0]) + ' و ' + num(r.p80 && r.p80[1]) + ' · ۹۵٪ بین ' + num(r.p95 && r.p95[0]) + ' و ' + num(r.p95 && r.p95[1])); return; }
    const a = ['• ' + fa(r.h) + ' جلسه:'];
    if (r.up != null) a.push('بالاتر ' + pct(r.up, 0, false) + '، پایین‌تر ' + pct(r.dn, 0, false));
    if (r.lo != null && r.hi != null) a.push('بازهٔ محتمل ' + num(r.lo) + ' تا ' + num(r.hi));
    if (r.tp != null) a.push('رسیدن به هدف ' + num(r.tgt) + ' پیش از حد ضرر ' + num(r.stop) + ': ' + pct(r.tp, 0, false) + ' (نرخ عادی ' + pct(r.tp0, 0, false) + ')');
    if (r.bot != null) a.push('احتمال کف ' + pct(r.bot, 0, false) + ' (عادی ' + pct(r.bot0, 0, false) + ')، سقف ' + pct(r.top, 0, false) + ' (عادی ' + pct(r.top0, 0, false) + ')');
    if (r.dd != null) a.push('افت شدید تا زیر ' + num(r.ddAt) + ': ' + pct(r.dd, 0, false) + ' (عادی ' + pct(r.dd0, 0, false) + ')');
    L.push(a.join(' · '));
  });
  L.push('پیش‌بینی احتمال و بازه است، نه دستور معامله.');
  return L.join('\n');
}
function fc(A, args) {
  const F = A.F; if (!F) return 'دادهٔ Altis هنوز خوانده نشده است.';
  const q = (args || []).join(' ').trim(); if (q) { const R = fcRows(F, q); return R.length ? fcText(R) : 'برای ' + esc(q) + ' پیش‌بینی‌ای نیست. نمونه: /fc فملی'; }
  const by = {}; (F.fc || []).filter(r => r.model === 'FHS').forEach(r => { (by[r.key] = by[r.key] || []).push(r); });
  const L = ['📈 <b>پیش‌بینی جلسه‌های بعد</b> — ' + head(A), '', indexText(A, true), '', '<b>طلا، ارز و جهانی</b> (بازهٔ ۸۰٪ تاریخی):'];
  Object.keys(by).forEach(k => { const R = by[k].sort((a, b) => a.h - b.h); L.push('• ' + esc(R[0].sym) + ' — ' + R.map(r => fa(r.h) + ' جلسه: ' + num(r.p80[0]) + ' تا ' + num(r.p80[1])).join(' · ')); });
  L.push('', 'برای هر سهم یا دارایی: /fc نماد (مثلاً /fc فملی) — ' + fa((F.fc || []).length) + ' پیش‌بینی برای ' + fa(new Set((F.fc || []).map(r => r.key)).size) + ' دارایی', 'پیش‌بینی احتمال و بازه است، نه دستور معامله.');
  return L.join('\n');
}
function indexText(A, short) {
  const F = A.F, I = (F && F.index) || [], R = F && F.risk, L = ['📉 <b>شاخص</b>'];
  I.forEach(r => {
    if (r.model === 'FHS') L.push('• ' + esc(r.sym) + ' — ' + fa(r.h) + ' جلسه: ۸۰٪ بین ' + num(r.p80[0]) + ' و ' + num(r.p80[1]) + (short ? '' : ' · ۹۵٪ بین ' + num(r.p95[0]) + ' و ' + num(r.p95[1]) + ' (پوشش واقعی ۸۰٪: ' + pct(r.cov80, 0, false) + ')'));
    else L.push('• ' + esc(r.sym) + ' — ' + fa(r.h) + ' جلسه: بازهٔ محتمل ' + num(r.lo) + ' تا ' + num(r.hi) + ' (مبنا ' + num(r.px) + '، دادهٔ ' + gfa(r.d) + ')');
  });
  if (R && R.cells) R.cells.forEach(c => L.push('• احتمال اصلاح ' + pct(c.x, 0, false) + ' یا بیشتر در ' + fa(c.h) + ' جلسه: ' + pct(c.p, 0, false) + ' (نرخ عادی ' + pct(c.base, 0, false) + '؛ ' + fa(c.yearsPos) + ' از ' + fa(c.years) + ' سال مهارت مثبت)'));
  if (!I.length && !(R && R.cells)) L.push('پیش‌بینی شاخص در دسترس نیست.');
  return L.join('\n');
}
function index(A) { return A.F ? indexText(A, false) + '\n\nپیش‌بینی احتمال و بازه است، نه دستور معامله.' : 'دادهٔ Altis هنوز خوانده نشده است.'; }
function queue(A, args, now) {
  const F = A.F; if (!F || !F.queue) return 'دادهٔ صف در دسترس نیست.'; const X = verdicts(F, now || Date.now());
  const sell = /^(sq|sell|فروش)$/i.test((args || [])[0] || ''), Q = (F.queue[sell ? 'sq' : 'bq'] || []).slice().sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9));
  const L = [(sell ? '🔻 <b>هشدار صف فروش</b>' : '🔺 <b>هشدار صف خرید</b>') + ' — ' + head(A) + ' · ' + fa(Q.length) + ' نماد'];
  Q.slice(0, 15).forEach((r, i) => L.push(fa(i + 1) + '. ' + esc(r.sym) + (r.n ? ' (' + esc(r.n) + ')' : '') + ' — ' + (v => v && v.v === 'buy' ? '🟢 بخر' : '🔴 نخر')(VD.of(F, X, r.sym)) + (MED.QW[VD.queue(F, r.sym).c] ? ' · ' + MED.QW[VD.queue(F, r.sym).c] : '')));
  if (Q.length > 15) L.push('… و ' + fa(Q.length - 15) + ' نماد دیگر');
  L.push('', sell ? 'اگر یکی از این‌ها را دارید، ممکن است چند جلسه نتوانید بفروشید. هشدار است، نه دستور فروش.' : 'هشدار است، نه دستور خرید؛ دستورهای خرید آزموده‌شده در /signals هستند.', sell ? 'صف خرید: /queue' : 'صف فروش: /queue sq');
  return L.join('\n');
}
function bonds(A, now) {
  const B = A.B;
  if (!B || !B.akhza || !B.akhza.length) return '🏦 <b>اوراق و اخزا</b>\nبازده اخزا در سرور ابری ساخته نشده است: TSETMC از سرورهای GitHub جواب نمی‌دهد و دیدهٔ بازار اوراق فقط از داخل ایران خوانده می‌شود. بازده هر اخزا را پلتفرم Altis روی گوشی یا ویندوز (اینترنت ایران) زنده حساب می‌کند: تب «اوراق و اخزا».';
  const days = tnow(now).jdn - J.gd(B.session.date), L = ['🏦 <b>اخزا</b> — جلسهٔ ' + fa(B.session.jdate) + (days > 3 ? ' (' + fa(days) + ' روز پیش؛ کهنه)' : '') + ' · بازده تا سررسید (مؤثر سالانه) با قیمت پایانی'];
  B.akhza.slice(0, 20).forEach(r => L.push('• ' + esc(r.sym) + ' — سررسید ' + fa(r.mat) + ' (' + fa(r.days) + ' روز) · ' + pct(r.ytm, 1, false) + (r.ytmAsk != null ? ' · با قیمت فروشنده ' + pct(r.ytmAsk, 1, false) : '')));
  if (B.akhza.length > 20) L.push('… و ' + fa(B.akhza.length - 20) + ' اخزای دیگر');
  return L.join('\n');
}
function options(A, now) {
  const Lg = A.L; if (!Lg || !Lg.stats) return 'ثبت اختیار معامله هنوز شروع نشده است.';
  const st = { passed: '✅ قبول؛ دستور می‌دهد', failed: '❌ رد', testing: '⏳ در حال آزمون' }, OP = optOrders(Lg, now);
  const L = ['🟣 <b>اختیار معامله</b>' + (Lg.asOf ? ' — آخرین جلسهٔ ثبت‌شده ' + gfa(Lg.asOf) : ' — هنوز دیدهٔ بازار اختیاری به ثبت نرسیده'), 'دستور فقط از استراتژی‌ای که آزمون رو‌به‌جلو یا آزمون تاریخی روی قیمت‌های گذشتهٔ TSETMC را پس از کارمزد قبول کرده باشد:'];
  Object.keys(OS.META).filter(k => Lg.stats[k]).forEach(k => { const s = Lg.stats[k]; L.push('• ' + esc(OS.META[k].fa) + ': ' + (st[s.status] || '—') + (s.n ? ' · ' + fa(s.n) + ' موقعیت در ' + fa(s.expiries) + ' سررسید، میانگین بازده پس از کارمزد ' + pct(s.mean, 1) + '، سودده ' + pct(s.hit, 0, false) : '') + (s.status === 'failed' && s.back && WHY[s.back.why] ? ' · دلیل رد: ' + WHY[s.back.why] : '')); });
  L.push('');
  if (OP.length) { L.push('<b>دستورهای امروز</b>:'); OP.forEach(e => L.push(optLine(e, Lg))); L.push('', 'وجه تضمین فروش اختیار را کارگزار می‌گیرد و در این عددها نیست. ' + NOGUAR); }
  else L.push(optPassed(Lg).length ? optEntry(Lg, now) && !optEntry(Lg, now).ok ? 'دستورهای آخرین جلسهٔ ثبت‌شده ' + gone(optEntry(Lg, now)) + '.' : 'برای جلسهٔ پیش رو دستور اختیار نیست: استراتژی قبول‌شده روی دیدهٔ بازار اختیار آخرین جلسه موقعیتی ثبت نکرده، یا دیدهٔ بازار اختیار این جلسه هنوز از Altis (ویندوز یا گوشی) نرسیده است.' : 'هنوز هیچ استراتژی‌ای قبول نشده است؛ دستوری نیست.');
  return L.join('\n');
}
// the phone's part in getting a session here with the PC off (market/data/phone.json, scripts/market/nudge.mjs)
function phoneLine(P, now) {
  if (!P || !P.key) return null;
  if (!P.devices) return 'یادآوری گوشی: هنوز روی هیچ دستگاهی روشن نیست (Altis ← فرستادن داده ← روشن کردن یادآوری)';
  const d = P.day, l = P.last, today = tnow(now).jdn, L = 'یادآوری گوشی: روشن روی ' + fa(P.devices) + ' دستگاه';
  if (d && J.gd(d.date) === today) {
    if (d.arrived) return L + ' · دادهٔ امروز رسیده است';
    if (d.why === 'holiday') return L + ' · امروز معامله‌ای ثبت نشده است (تعطیل)';
    if (d.why === 'missing') return L + ' · ⚠️ دادهٔ امروز تا ' + M.when(Date.parse(d.at)) + ' نرسیده بود' + (l && l.failed && !l.sent ? ' و اعلان هم به گوشی نرسید' : '');
  }
  return L + (l && l.at ? ' · آخرین اعلان ' + M.when(Date.parse(l.at)) : '');
}
// today's session still missing after three reminders (the 16:10 slot or a later one) and the desk is older than today
function phoneMissed(A, now) {
  const P = A && A.P, d = P && P.day; if (!d || d.why !== 'missing' || d.arrived || !P.devices) return false;
  const T = tnow(now), at = Date.parse(d.at), D = deskDay(A.F); if (J.gd(d.date) !== T.jdn || !(D == null || D < T.jdn)) return false;
  return tnow(at).min >= 16 * 60 && now - at >= 25 * 6e4;
}
function statusLines(A, now) {
  if (!A) return ['Altis: هنوز خوانده نشده'];
  const F = A.F, d = F && F.src && F.src.desk, s = F && F.src && F.src.deskStatus;
  return ['Altis: دادهٔ بازار تا ' + esc(d && d.dataThrough || '—') + ' · ساخت ' + (F ? M.when(Date.parse(F.builtAt)) : '—') + ' · منبع ' + ({ raw: 'GitHub', checkout: 'نسخهٔ همراه ربات', dir: 'پوشهٔ محلی' }[A.from] || '—')]
    .concat(stage(A, now || Date.now()) ? ['فهرست: ' + stageLine(A, now || Date.now())] : [])
    .concat(s && s.fa ? ['آخرین اجرای موتور: ' + esc(s.fa)] : []).concat(phoneLine(A.P, now || Date.now()) || []).concat(A.err.length ? ['خطای خواندن: ' + esc(A.err.join(' · '))] : []);
}

/* ---------- events (one per id; the bot dedupes per chat) ---------- */
function detect(A, st, now) {
  const F = A && A.F, ev = []; if (!F) return ev; const T = tnow(now), S = st.altis = st.altis || {}, d = F.src && F.src.desk;
  const trading = T.jdn != null && J.trading(T.jdn);
  // a new buy list, once, while it is valid
  if (d && deskLive(F, now) && S.desk !== d.dataThrough) {
    const B = liveOrders(F, now).filter(o => o.kind === 'buy').sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9)), q = F.queue || {};
    if (B.length) ev.push({ id: 'altis:list:' + d.dataThrough, type: 'buy', text: ['📋 <b>سیگنال‌های خرید Altis</b> — برای ' + esc(d.forDay || ''), 'دادهٔ بازار تا ' + esc(d.dataThrough) + ' · ' + fa(B.length) + ' خرید · مهلت: <b>تا ۱۲:۳۰ ' + dayFa(deskEntry(F, now).e) + '</b>', BUYHOW].concat(B.slice(0, 5).map((o, i) => orderLine(o, i, deadline(F, now))), [B.length > 5 ? '… همهٔ ' + fa(B.length) + ' مورد: /signals' : '', (q.sq || []).length ? '🔻 هشدار صف فروش: ' + fa(q.sq.length) + ' نماد (/queue sq)' : '', NOGUAR]).filter(Boolean).join('\n') });
    S.desk = d.dataThrough;
  }
  ev.push(...MED.detect(F, S, now, T.min, T.jdn));
  // time exits due today (the tested rule sells at today's close), once per day, before the close
  const X = exitsDue(F, now).filter(x => x.due);
  if (X.length && trading && T.min < CLOSE && S.exits !== T.jdn) { const g = {}; X.forEach(x => { (g[x.date] = g[x.date] || []).push(x.sym); });
    ev.push({ id: 'altis:exits:' + T.jdn, type: 'sell', text: ['🔴 <b>موعد فروش امروز</b> — در قیمت پایانی ' + jfa(T.jdn)].concat(Object.keys(g).map(d => 'از فهرست خرید ' + esc(d) + ' (' + fa(g[d].length) + ' نماد): ' + g[d].slice(0, 120).map(esc).join('، ') + (g[d].length > 120 ? ' … و ' + fa(g[d].length - 120) + ' نماد دیگر' : '')),
      ['اگر طبق همان فهرست خریده‌اید، قاعدهٔ آزموده‌شده امروز در قیمت پایانی می‌فروشد. اگر صف فروش بود، فروش ممکن است چند جلسه طول بکشد.', 'جزئیات هر نماد: /signals نماد']).join('\n') }); S.exits = T.jdn; }
  // option orders of a passed strategy, once per recorded session
  const OP = optOrders(A.L, now);
  if (OP.length && S.opt !== A.L.asOf) { ev.push({ id: 'altis:opt:' + A.L.asOf, type: 'buy', text: ['🟣 <b>دستور اختیار معامله</b> — جلسهٔ پس از ' + gfa(A.L.asOf)].concat(OP.slice(0, 4).map(e => optLine(e, A.L)), ['همه: /options', NOGUAR]).join('\n') }); S.opt = A.L.asOf; }
  // the list of the session is late: once at 18:00 and once from 07:30 before the next open, with the reason and the one step that helps
  const la = stageArg(A, now), lt = la && CH.late(la);
  if (lt && S.late !== lt.id) { ev.push({ id: 'altis:late:' + lt.id, type: 'data', text: '🗄 <b>فهرست سیگنال‌های ' + (lt.slot === 'eve' ? 'امروز' : 'جلسهٔ قبل') + ' هنوز آماده نیست</b>\n' + esc(lt.t) + (lt.act ? '\n' + esc(lt.act) : '') }); S.late = lt.id; }
  // the published list did not pass its own check (chain.json, problems): once per list
  if (A.K && A.K.stage === 'bad' && now - Date.parse(A.K.at) < 20 * 36e5 && S.bad !== A.K.desk) { ev.push({ id: 'altis:bad:' + A.K.desk, type: 'data', text: '⚠️ <b>فهرست سیگنال‌های ' + gfa(A.K.desk) + ' از وارسی خودکار رد شد</b>\n' + esc(A.K.why || '') + '\nتا اصلاح نشده بر پایهٔ آن معامله نکنید.' }); S.bad = A.K.desk; }
  // the daily test of the whole chain on real past sessions failed (market-replay.yml): once per day of failure
  if (A.K && A.K.replay && A.K.replay.ok === false && S.replay !== A.K.replay.at) { ev.push({ id: 'altis:replay:' + A.K.replay.at, type: 'data', text: '⚠️ <b>آزمون روزانهٔ ساخت فهرست رد شد</b>\n' + esc(A.K.replay.why || '') + '\nفهرست بعدی ممکن است دیر برسد. این پیام را برای Claude بفرستید.' }); S.replay = A.K.replay.at; }
  // the phone was reminded three times and today's session is still not here: said once that day, while it can still be fixed
  if (phoneMissed(A, now) && S.miss !== T.jdn) { ev.push({ id: 'altis:miss:' + T.jdn, type: 'data', text: '🗄 <b>دادهٔ جلسهٔ امروز هنوز نرسیده است</b>\nگوشی نتوانست آن را خودکار بفرستد؛ معمولاً چون VPN روشن بوده است. VPN را خاموش کنید و Altis را از آیکون روی گوشی باز کنید؛ خودش می‌خواند و می‌فرستد.' }); S.miss = T.jdn; }
  // stale data on a working day: once per data date
  const D = deskDay(F);
  if (D != null && trading && T.h >= 9 && T.h < 22) { const C = J.sessions(F.cal); let k = C.next(D), n = 0; while (k < T.jdn && n < 30) { n++; k = C.next(k); }
    if (n >= 2 && S.stale !== d.dataThrough) { const s = F.src.deskStatus; ev.push({ id: 'altis:stale:' + d.dataThrough, type: 'data', text: '🗄 <b>دادهٔ Altis کهنه است</b>\nآخرین جلسه‌ای که در سامانه است: ' + esc(d.dataThrough) + ' (' + fa(n) + ' جلسه پیش).' + (s && s.ok === false && s.fa ? '\n' + esc(s.fa) : '') + '\nTSETMC از سرور ابری جواب نمی‌دهد؛ دادهٔ هر جلسه را Altis از گوشی یا رایانه با اینترنت ایران می‌فرستد؛ کافی است با VPN خاموش بازش کنید. تا نرسد، دستور خرید تازه نیست.' }); S.stale = d.dataThrough; } }
  return ev;
}
module.exports = { stage, stageLine, deadline, dayFa, phoneLine, phoneMissed, load, detect, signals, signalOne, fc, index, queue, bonds, options, statusLines, deskLive, deskEntry, liveOrders, exitsDue, verdicts, verdictText, optOrders, optPassed, tnow, RAW };
