'use strict';
// the progress window: it only reads the relay's status through relay-preload.js and shows it; it changes nothing
const $ = (id) => document.getElementById(id);
const fa = (n) => (Number(n) || 0).toLocaleString('fa-IR');
const pct = (a, b) => (b > 0 ? Math.min(100, Math.floor((a / b) * 1000) / 10) : 0);
function day(s) {
  s = String(s || ''); if (!/^\d{8}$/.test(s)) return s || '—';
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 12));
  try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(d); } catch (e) { return s; }
}
function clock(t) { if (!t) return '—'; try { return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(t)); } catch (e) { return '—'; } }
function mins(sec) { if (!(sec > 0) || !isFinite(sec)) return '—'; if (sec < 60) return 'کمتر از یک دقیقه'; const m = Math.round(sec / 60); return m < 60 ? fa(m) + ' دقیقه' : fa(Math.floor(m / 60)) + ' ساعت و ' + fa(m % 60) + ' دقیقه'; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function row(k, v, cls) { const r = el('div', 'row'); r.append(el('span', null, k)); r.append(el('b', cls || null, v)); return r; }
function bar(p) { const b = el('div', 'bar'), i = el('i'); i.style.width = p + '%'; b.append(i); return b; }
const MSTEP = { names: 'خواندن قیمت نمادها', index: 'خواندن شاخص کل', ref: 'خواندن طلا و ارز', options: 'خواندن اختیار معامله', read: 'خوانده شد؛ آمادهٔ فرستادن', send: 'در حال فرستادن به Altis', sent: 'فرستاده شد', skipped: 'خوانده نشد', error: 'خطا' };
const BSTEP = { start: 'شروع', search: 'جست‌وجوی قراردادهای سررسیدشده', rows: 'خواندن قیمت روزانهٔ قراردادها', check: 'مقایسهٔ دو منبع', read: 'کامل خوانده شد', paused: 'بخشی خوانده شد؛ دفعهٔ بعد از همین‌جا ادامه می‌دهد', send: 'در حال فرستادن', sent: 'فرستاده شد', skipped: 'خوانده نشد', error: 'خطا' };
function eta(done, kept, of, startedAt, t) {
  const read = done - kept, left = of - done, spent = (t - startedAt) / 1000;
  return read > 0 && spent > 3 && left > 0 ? left * spent / read : 0;
}
function market(s, t) {
  const box = $('market'); box.replaceChildren(el('h2', null, 'قیمت سهام، شاخص، طلا و ارز، اختیار معامله'));
  const m = (s.progress || {}).market;
  if (!m) {
    if (s.read) box.append(el('p', null, 'آخرین خواندن: جلسهٔ ' + day(s.read.session) + ' · ' + fa(s.read.ok) + ' از ' + fa(s.read.asked) + ' نماد'));
    if (s.sent) box.append(el('p', 'good', 'آخرین فرستادن: جلسهٔ ' + day(s.sent.session)));
    if (!s.read && !s.sent) box.append(el('p', 'muted', 'از وقتی برنامه باز شده، خواندنی انجام نشده است.'));
    return;
  }
  const busy = m.step === 'names' || m.step === 'index' || m.step === 'ref' || m.step === 'options' || m.step === 'send';
  box.append(row('گام', MSTEP[m.step] || m.step, m.step === 'error' ? 'bad' : m.step === 'sent' ? 'good' : null));
  if (m.of) {
    const p = pct(m.done, m.of);
    box.append(el('div', 'big', fa(p) + '٪'));
    box.append(bar(p));
    box.append(row('نمادهای خوانده‌شده', fa(m.done) + ' از ' + fa(m.of)));
    box.append(row('مانده', fa(Math.max(0, m.of - m.done)) + ' نماد'));
    if (m.kept) box.append(row('از خواندن قبلی همین جلسه نگه داشته شد', fa(m.kept) + ' نماد'));
    if (m.failed) box.append(row('باز نشد (دوباره امتحان می‌شود)', fa(m.failed) + ' نماد', 'bad'));
    if (m.step === 'names') box.append(row('زمان باقی‌مانده (تخمینی)', mins(eta(m.done, m.kept || 0, m.of, m.startedAt, t))));
  }
  if (m.session) box.append(row('جلسهٔ در حال خواندن', day(m.session)));
  if (m.depth) box.append(el('p', null, m.panelLast ? 'فقط داده‌های تازه خوانده می‌شود: آخرین جلسه‌ای که Altis دارد ' + day(m.panelLast) + ' است، پس از هر نماد فقط ' + fa(m.depth) + ' جلسهٔ آخر خوانده می‌شود.' : 'آخرین جلسهٔ Altis معلوم نبود، پس از هر نماد ' + fa(m.depth) + ' جلسهٔ آخر خوانده می‌شود.'));
  if (m.why) box.append(el('p', m.step === 'error' ? 'bad' : 'muted', m.why));
  if (!busy && m.finishedAt) box.append(el('p', 'muted', 'پایان: ساعت ' + clock(m.finishedAt)));
}
function back(s) {
  const box = $('back'); box.replaceChildren(el('h2', null, 'تاریخچهٔ اختیار معامله (برای آزمون روی قیمت‌های گذشته)'));
  const b = (s.progress || {}).back, last = s.back;
  if (!b) {
    if (last) box.append(el('p', null, (last.done ? 'کامل خوانده شده است' : fa(last.left) + ' مورد مانده') + ' · ' + fa(last.contracts) + ' قرارداد، ' + fa(last.rows) + ' ردیف روزانه'));
    else box.append(el('p', 'muted', 'هنوز خوانده نشده است.'));
    return;
  }
  box.append(row('گام', BSTEP[b.step] || b.step, b.step === 'error' ? 'bad' : b.step === 'sent' || b.step === 'read' ? 'good' : null));
  if ((b.step === 'search' || b.step === 'rows') && b.of) {
    const p = pct(b.done, b.of);
    box.append(el('div', 'big', fa(p) + '٪'));
    box.append(bar(p));
    box.append(row(b.step === 'search' ? 'سری‌های جست‌وجوشده' : 'قراردادهای خوانده‌شده', fa(b.done) + ' از ' + fa(b.of)));
    box.append(row('مانده', fa(Math.max(0, b.of - b.done))));
    if (b.step === 'rows' && b.full != null) box.append(row('کامل / فقط روزهای تازه', fa(b.full) + ' / ' + fa(b.recent || 0)));
  } else if (b.step === 'search' && !b.of) box.append(el('p', 'muted', 'همهٔ سری‌ها در ۳۰ روز گذشته جست‌وجو شده‌اند؛ دوباره جست‌وجو نمی‌شود.'));
  if (b.held) box.append(row('از قبل نگه داشته شده', fa(b.held.contracts) + ' قرارداد، ' + fa(b.held.rows) + ' ردیف'));
  if (last && last.added && (b.step === 'read' || b.step === 'paused' || b.step === 'sent' || b.step === 'send')) box.append(row('اضافه‌شده در این نوبت', fa(last.added.contracts) + ' قرارداد، ' + fa(last.added.rows) + ' ردیف'));
  if (b.why) box.append(el('p', b.step === 'error' ? 'bad' : 'muted', b.why));
}
async function tick() {
  try {
    const s = await window.altisProgress.get(), t = Date.now();
    $('now').textContent = (s.busy ? 'در حال کار' : 'بیکار') + ' · ساعت ' + clock(t);
    market(s, t); back(s);
  } catch (e) { $('now').textContent = 'وضعیت خوانده نشد.'; }
}
$('close').onclick = () => window.close();
tick(); setInterval(tick, 1000);
