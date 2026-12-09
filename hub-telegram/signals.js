'use strict';
/* Signal routing for the Telegram bot (2026-12-09): which hub signal events go out at once, which wait for the daily digest.
 * Pure functions, `now` injectable. Times are Tehran (UTC+3:30, no DST). The bot sends the hub's own trade signals and plans; it does not know any holdings.
 *   P1  stop level hit, invalidation level broken      -> at once, always (also in quiet hours)
 *   P2  new buy/sell signal, target reached, signal changed, levels moved, signal ended, stale data  -> at once by day; in quiet hours it waits for the digest
 *   P3  model-validity notes and everything else        -> daily digest only
 * Dedupe: each event id is delivered (or queued) once per chat (state st.sent, kept by the bot). */
const MIN = 6e4, TEH = 210 * MIN;
const teh = now => { const d = new Date(now + TEH); return { date: d.toISOString().slice(0, 10), h: d.getUTCHours(), m: d.getUTCMinutes() }; };
const DEF = { quietFrom: 23, quietTo: 7, digestHour: 13, digestMin: 30 };
const set = cfg => Object.assign({}, DEF, (cfg && cfg.signals) || {});
function prio(e) {
  if (e.pri) return e.pri; const k = String(e.id || '').split(':')[0], t = e.type;
  if (k === 'stop' || k === 'inv') return 1;
  if (t === 'buy' || t === 'sell' || t === 'data' || /^(tp\d+|chg|lvl|end)$/.test(k) || false) return 2;
  return 3;
}
function quiet(cfg, now) { const s = set(cfg), t = teh(now), h = t.h; return s.quietFrom > s.quietTo ? (h >= s.quietFrom || h < s.quietTo) : (h >= s.quietFrom && h < s.quietTo); }
/* split events into: now (send), held (queue for the digest) */
function route(cfg, events, now) {
  const q = quiet(cfg, now), out = { now: [], held: [] };
  events.forEach(e => { const p = prio(e); e.pri = p; if (p === 1 || (p === 2 && !q)) out.now.push(e); else out.held.push(e); }); return out;
}
const oneLine = e => String(e.text || '').split('\n')[0].replace(/<[^>]+>/g, '').slice(0, 120);
function hold(st, e, now) { st.dq = (st.dq || []).concat([{ id: e.id, type: e.type, sym: e.sym || null, pri: e.pri, at: now, line: oneLine(e) }]).slice(-80); }
/* latest range forecasts (forecast ledger): one line per asset, the shortest horizon first. A range forecast is volatility-scaled history, not a direction call. */
const n0 = x => typeof x === 'number' && isFinite(x) ? Math.round(x).toLocaleString('en-US') : '—';
function fcLines(S, max) {
  const L = (S && S.fcRanges) || [], names = {}; ((S && S.assets) || []).forEach(a => { names[a.key] = a.name || a.sym; }); const by = {};
  L.forEach(f => { if (!f || !f.range || !f.range.p80) return; const o = by[f.asset]; if (!o || f.h < o.h || (f.h === o.h && f.asOf > o.asOf)) by[f.asset] = f; });
  return Object.keys(by).slice(0, max || 10).map(k => { const f = by[k]; return '• ' + (names[k] || k) + ' — ' + f.h + ' جلسه · قیمت ' + n0(f.px) + ' · بازهٔ ۸۰٪: ' + n0(f.range.p80[0]) + ' تا ' + n0(f.range.p80[1]); });
}
function digestDue(cfg, st, now) { const s = set(cfg), t = teh(now); return st.digestDay !== t.date && (t.h > s.digestHour || (t.h === s.digestHour && t.m >= s.digestMin)); }
/* the daily message: open signals of the hub (from the bot's own memory of them) + what was held back since the last digest */
function digest(st, now) {
  const t = teh(now), open = Object.keys(st.sig || {}).map(k => st.sig[k]).filter(s => s.open), q = st.dq || [];
  const L = ['🗓 خلاصهٔ روزانهٔ سیگنال‌ها — ' + t.date, open.length ? 'سیگنال‌های باز: ' + open.length : 'سیگنال بازی در فهرست معتبر نیست.']
    .concat(open.slice(0, 12).map(s => '• ' + s.sym + ' — ' + (s.kind === 'sell' ? 'خروج/فروش' : 'خرید') + (s.stop != null ? ' · حد ضرر ' + Math.round(s.stop).toLocaleString('en-US') : '') + ((s.tp || [])[0] != null ? ' · هدف ' + Math.round(s.tp[0]).toLocaleString('en-US') : '')));
  if (q.length) L.push('', 'مواردی که از دیشب تا حالا نگه داشته شد (' + q.length + '):'), q.slice(-15).forEach(x => L.push('◦ ' + (x.sym ? x.sym + ' — ' : '') + x.line));
  if ((st.fcLines || []).length) L.push('', '📈 پیش‌بینی‌های بازه‌ای امروز (بازهٔ محتمل، نه جهت):', ...st.fcLines);
  L.push('', '⚠️ اطلاع‌رسانی است، نه دستور معامله. جزئیات هر مورد: /asset نماد');
  return { id: 'sigdig:' + t.date, type: 'alerts', digest: true, text: L.join('\n'), members: [] };
}
module.exports = { fcLines, prio, quiet, route, hold, digestDue, digest, teh, DEF };
