/* =====================================================================
 * POSITION REVIEW — evidence-graded guidance for the positions the user actually holds (2026-12-08).
 *
 * Output per position: BUY_ADD · HOLD · REDUCE · SELL · MONITOR, with the reason, the evidence grade and what changed since the last review.
 *   grade A — the user's own rule (stop, target, invalidation level, weight cap, data freshness): a fact, no model needed;
 *   grade B — a validated model (tier 1 in the central decision): the only model evidence allowed to produce BUY_ADD, REDUCE or SELL;
 *   grade C — unvalidated evidence (experimental / monitored / rejected models): can only produce MONITOR, never an instruction to trade.
 * No positive signal is validated yet, so BUY_ADD is expected to be rare and most model-driven output to be HOLD or MONITOR. That is the honest state.
 *
 * Noise control: a recommendation that comes from a model (grade B or C) changes only after it has been the verdict in two consecutive,
 * different data states (not two redraws); an own-rule trigger (grade A: stop hit, target hit, stale data) is immediate. A price move alone
 * never changes a recommendation.
 *
 * Store key  hub.posreview.v1  { v:1, by:{ <sym>:{ rec, grade, since, cand, n, sig, snap, entry, why } }, log:[…] }  — written only here.
 * decide() and step() are pure (used by the Telegram bot and the acceptance replay).
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.posreview.v1', NEED = 2;
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  var REC = { BUY_ADD: 'خرید / افزودن (BUY / ADD)', HOLD: 'نگهداری (HOLD)', REDUCE: 'کاهش (REDUCE)', SELL: 'فروش (SELL)', MONITOR: 'پایش (MONITOR)' };
  var RECEN = { BUY_ADD: 'Buy / Add', HOLD: 'Hold', REDUCE: 'Reduce', SELL: 'Sell', MONITOR: 'Monitor' };
  var GRADE = { A: 'A · قاعدهٔ شخصی شما (واقعیت، نه مدل)', B: 'B · مدل تأییدشده', C: 'C · شواهد تأییدنشده (فقط پایش)' };
  var GRADEEN = { A: 'A · your own rule', B: 'B · validated model', C: 'C · unvalidated evidence' };
  var SELLS = { sell: 1, close: 1 }, TRIMS = { reduce: 1, tp: 1 }, ADDS = { buy: 1, scale: 1 };
  function f0(x) { return isF(x) ? Math.round(x).toLocaleString('en-US') : '—'; }

  /* ---------- pure: one verdict from the facts ----------
     i = { px, stale, staleWhy, plan:{stop,tp1,partial,invalid}, weight, cap, unknown, central:{ act, tier, conf, why, planOk }, nearPct, reviewDue }  */
  function decide(i) {
    var why = [], ev = [], pl = i.plan || {}, c = i.central || null, px = i.px, cap = isF(i.cap) ? i.cap : null, near = isF(i.nearPct) ? i.nearPct : 0.03;
    if (c && c.act && !(c.tier === 1)) ev.push({ g: 'C', t: 'سیگنال مدل «' + (c.actFa || c.act) + '» از مدلی است که هنوز تأیید نشده (' + (c.tierFa || 'بدون مدل') + ')؛ مبنای اقدام نیست.' });
    if (i.stale || !isF(px)) return { rec: 'MONITOR', grade: 'A', code: 'stale', immediate: true, why: ['داده یا قیمت کهنه/ناموجود است؛ هیچ اقدام مبتنی بر مدل صادر نمی‌شود. ' + (i.staleWhy || '')], ev: ev, blocked: 'stale' };
    // grade A — the user's own rules first
    if (isF(pl.stop) && pl.stop > 0 && px <= pl.stop) return { rec: 'SELL', grade: 'A', code: 'stop', level: pl.stop, immediate: true, why: ['قیمت ' + f0(px) + ' به حد ضرر شما (' + f0(pl.stop) + ') رسید یا زیر آن است.'], ev: ev };
    if (isF(pl.invalid) && pl.invalid > 0 && px <= pl.invalid) return { rec: 'SELL', grade: 'A', code: 'invalid', level: pl.invalid, immediate: true, why: ['قیمت ' + f0(px) + ' به سطح ابطال فرضیهٔ سرمایه‌گذاری شما (' + f0(pl.invalid) + ') رسید یا زیر آن است؛ فرضیه باطل شده است.'], ev: ev };
    if (isF(pl.tp1) && pl.tp1 > 0 && px >= pl.tp1 && !pl.partial) return { rec: 'REDUCE', grade: 'A', code: 'tp1', level: pl.tp1, immediate: true, why: ['قیمت ' + f0(px) + ' به هدف ۱ شما (' + f0(pl.tp1) + ') رسید؛ طبق برنامهٔ خودتان بخشی را بفروشید و حد ضرر را به سربه‌سر ببرید.'], ev: ev };
    if (cap != null && isF(i.weight) && i.weight > cap * 1.05) return { rec: 'REDUCE', grade: 'A', code: 'cap', immediate: true, why: ['وزن موقعیت ' + (i.weight * 100).toFixed(1) + '٪ از سقف تعیین‌شدهٔ شما (' + (cap * 100).toFixed(0) + '٪) بیشتر است.'], ev: ev };
    // grade B — a validated model (tier 1) speaks
    if (c && c.act && c.tier === 1) {
      if (SELLS[c.act]) return { rec: 'SELL', grade: 'B', code: 'model-sell', why: ['مدل تأییدشده خروج می‌دهد: ' + (c.why || c.actFa || c.act)], ev: ev };
      if (TRIMS[c.act]) return { rec: 'REDUCE', grade: 'B', code: 'model-trim', why: ['مدل تأییدشده کاهش/ذخیرهٔ سود می‌دهد: ' + (c.why || c.actFa || c.act)], ev: ev };
      if (ADDS[c.act]) { if (cap != null && isF(i.weight) && i.weight >= cap) return { rec: 'HOLD', grade: 'B', code: 'add-capped', why: ['مدل تأییدشده افزودن می‌دهد ولی وزن به سقف ' + (cap * 100).toFixed(0) + '٪ رسیده است.'], ev: ev };
        if (!c.planOk) return { rec: 'HOLD', grade: 'B', code: 'add-noplan', why: ['مدل تأییدشده افزودن می‌دهد ولی برنامهٔ کامل ورود/هدف/حد ضرر ندارد.'], ev: ev };
        return { rec: 'BUY_ADD', grade: 'B', code: 'model-add', why: ['مدل تأییدشده و برنامهٔ کامل: ' + (c.why || c.actFa || c.act)], ev: ev }; } }
    // grade C — only watching
    if (c && c.act && c.tier !== 1 && (SELLS[c.act] || TRIMS[c.act])) return { rec: 'MONITOR', grade: 'C', code: 'c-neg', why: ['مدل تأییدنشده نشانهٔ منفی می‌دهد (' + (c.actFa || c.act) + ')؛ دستور فروش نیست، فقط پایش.'], ev: ev };
    if (isF(pl.stop) && pl.stop > 0 && (px - pl.stop) / px < near) return { rec: 'MONITOR', grade: 'A', code: 'near-stop', level: pl.stop, why: ['قیمت در فاصلهٔ کمتر از ' + (near * 100).toFixed(0) + '٪ تا حد ضرر شماست (' + f0(pl.stop) + ').'], ev: ev };
    if (i.reviewDue) return { rec: 'MONITOR', grade: 'A', code: 'review', why: ['موعد بازنگری فرضیه‌ای که ثبت کرده‌اید رسیده است.'], ev: ev };
    var note = []; if (!(isF(pl.stop) && pl.stop > 0)) note.push('حد ضرر تعیین نشده است'); if (i.unknown) note.push('تعداد ثبت نشده؛ وزن و سود/زیان ریالی محاسبه نمی‌شود');
    return { rec: 'HOLD', grade: c && c.tier === 1 ? 'B' : 'A', code: 'hold', why: [(c && c.tier === 1 ? 'مدل تأییدشده تغییری نمی‌خواهد' : 'هیچ قاعدهٔ شخصی شما فعال نشده و مدل تأییدشده‌ای اقدامی نمی‌خواهد') + (note.length ? ' — ' + note.join('؛ ') : '')], ev: ev, notes: note };
  }

  /* ---------- pure: hysteresis. prev = { rec, cand, n, sig }, returns the next state ---------- */
  function step(prev, d, sig) {
    prev = prev || null;
    if (!prev || !prev.rec) return { rec: d.rec, grade: d.grade, cand: null, n: 0, sig: sig, changed: true, first: true };
    if (d.immediate || d.rec === prev.rec) return { rec: d.rec, grade: d.grade, cand: null, n: 0, sig: sig, changed: d.rec !== prev.rec || d.grade !== prev.grade, first: false };
    // a model verdict that differs from the standing one: count it only in a new data state
    var n = prev.cand === d.rec ? (prev.sig !== sig ? (prev.n || 1) + 1 : (prev.n || 1)) : 1;
    if (n >= NEED) return { rec: d.rec, grade: d.grade, cand: null, n: 0, sig: sig, changed: true, first: false };
    return { rec: prev.rec, grade: prev.grade, cand: d.rec, n: n, sig: sig, changed: false, first: false, pending: d.rec, pendingWhy: d.why };
  }

  /* ---------- snapshot of the evidence and its difference ---------- */
  var LAB = { act: 'اقدام مرکزی', tier: 'اعتبار مدل', stage: 'مرحلهٔ سیگنال', conf: 'اطمینان', stopDist: 'فاصله تا حد ضرر', weight: 'وزن', status: 'وضعیت داده' };
  function snapOf(i, d) { var c = i.central || {}, pl = i.plan || {};
    return { px: i.px, act: c.actFa || c.act || null, tier: c.tierFa || (c.tier != null ? 'رده ' + c.tier : null), stage: c.stage || null, conf: isF(c.conf) ? Math.round(c.conf) : null, stopDist: isF(pl.stop) && isF(i.px) && i.px > 0 ? Math.round((i.px - pl.stop) / i.px * 1000) / 10 : null, weight: isF(i.weight) ? Math.round(i.weight * 1000) / 10 : null, status: i.stale ? 'کهنه' : 'تازه', at: i.now || Date.now() }; }
  function diff(a, b) { var o = []; if (!a || !b) return o; ['act', 'tier', 'stage', 'conf', 'stopDist', 'weight', 'status'].forEach(function (k) { if (a[k] !== b[k] && !(a[k] == null && b[k] == null)) o.push({ k: k, label: LAB[k], from: a[k], to: b[k] }); });
    if (isF(a.px) && isF(b.px) && a.px > 0) o.push({ k: 'px', label: 'قیمت', from: a.px, to: b.px, pct: b.px / a.px - 1 }); return o; }

  /* ---------- browser side: facts from the live decision layer ---------- */
  function load() { var S = null; try { S = Hub.util.store.get(KEY, null); } catch (e) { S = null; } S = S && typeof S === 'object' ? clone(S) : { v: 1, by: {}, log: [] }; S.by = S.by || {}; S.log = Array.isArray(S.log) ? S.log : []; return S; }
  function save(S) { S.log = S.log.slice(-600); var ok; try { ok = Hub.util.store.set(KEY, S); } catch (e) { ok = false; } if (ok === false) { try { Hub.util.errors.log('posreview', 'save failed: ' + KEY); } catch (e) { /* ignore */ } } return ok !== false; }
  function factsOf(h, P) {   // h = a row of Hub.portfolio.holdings()
    var UN = Hub.unified, pl = h.plan || {}, o = null, c = null;
    try { o = UN && UN.position ? UN.position({ asset: h.sym, key: h.key, stop: pl.stop, tp1: pl.tp1 }) : null; } catch (e) { o = null; }
    if (o && o.v) { var m = o.v.model && (o.v.model[o.v.main] || o.v.model.M), Cn = Hub.central && Hub.central.get && Hub.central.get(), r = Cn && Cn.by ? Cn.by[o.v.key] : null;
      c = o.a9 ? { act: o.a9, actFa: o.a9Fa, tier: m ? m.tier : null, tierFa: m ? m.tierFa : null, conf: r ? r.conf : null, stage: r && r.stageFa || null, why: o.why, planOk: !!(r && r.lv && isF(r.lv.stop) && r.lv.tp && r.lv.tp.length) } : null; }
    var due = false; try { var J = Hub.jalali; if (pl.review && J) { var d0 = J.parse(pl.review); due = isF(d0) && d0 <= Math.floor(Date.now() / 864e5) + 2440588; } } catch (e) { due = false; }
    return { sym: h.sym, key: h.key, px: h.px, stale: h.stale, staleWhy: h.staleWhy, plan: pl, weight: h.weight, cap: isF(pl.cap) ? pl.cap : (P && P.cap), unknown: h.unknown, central: c, reviewDue: due, now: Date.now() };
  }
  function sigNow() { try { return String(Hub.unified && Hub.unified.sig ? Hub.unified.sig() : '') + '|' + Math.floor(Date.now() / 18e5); } catch (e) { return String(Math.floor(Date.now() / 18e5)); } }

  /* evaluate every open position, update the store, return the rows. Only this function writes hub.posreview.v1. */
  var LAST = null;
  function evaluateAll() {
    var Hd = Hub.portfolio.holdings(), S = load(), sig = sigNow(), dirty = false, rows = [], P = { cap: Hd.cap };
    Hd.rows.forEach(function (h) {
      var i = factsOf(h, P), d = decide(i), prev = S.by[h.sym] || null, stp = step(prev, d, sig), snap = snapOf(i, d), shown = stp.rec === d.rec ? d : { rec: stp.rec, grade: stp.grade, why: (prev && prev.why) || d.why, ev: d.ev };
      var rec = { rec: stp.rec, grade: stp.grade, since: prev && !stp.changed ? prev.since : Date.now(), cand: stp.cand, n: stp.n, sig: stp.sig, snap: snap, entry: (prev && prev.entry) || snap, why: shown.why, ev: d.ev };
      if (stp.changed) { var from = prev ? prev.rec : null; S.log.push({ at: Date.now(), sym: h.sym, from: from, to: stp.rec, grade: stp.grade, why: shown.why, ev: d.ev, px: i.px, diff: diff(prev && prev.snap, snap), first: !!stp.first }); dirty = true; }
      var was = prev && JSON.stringify([prev.rec, prev.cand, prev.n, prev.grade]); if (!prev || was !== JSON.stringify([rec.rec, rec.cand, rec.n, rec.grade]) || (prev.sig !== sig && stp.changed === false && stp.cand)) { S.by[h.sym] = rec; dirty = true; } else if (prev) { rec.since = prev.since; }
      rows.push({ h: h, i: i, d: d, rec: rec.rec, grade: rec.grade, why: shown.why, ev: d.ev, since: rec.since, pending: stp.pending, pendingWhy: stp.pendingWhy, n: stp.n, snap: snap, entry: rec.entry, changedNow: !!stp.changed && !stp.first, first: !!stp.first, changed: !!stp.changed, from: stp.changed && prev ? prev.rec : null, diff: diff(rec.entry, snap) });
    });
    Object.keys(S.by).forEach(function (k) { if (!Hd.rows.some(function (h) { return h.sym === k; })) { delete S.by[k]; dirty = true; } });   // closed positions leave the active table; their log stays
    if (dirty) save(S); LAST = { rows: rows, at: Date.now(), Hd: Hd }; return LAST;
  }
  function last() { return LAST; }
  function log() { return load().log.slice(-200).reverse(); }

  Hub.posreview = { KEY: KEY, REC: REC, RECEN: RECEN, GRADE: GRADE, GRADEEN: GRADEEN, decide: decide, step: step, facts: factsOf, snapOf: snapOf, diff: diff, evaluateAll: evaluateAll, last: last, log: log, NEED: NEED };
})(typeof window !== 'undefined' ? window : globalThis);
