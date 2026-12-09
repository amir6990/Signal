'use strict';
/* Portfolio bridge for the Telegram bot (2026-12-08).
 * The app writes the holdings (positions, plans, cash, weight cap, alert settings; no trade history) into ONE file encrypted with the owner's passphrase
 * (AES-256-GCM, PBKDF2) and the owner sends that file to the bot. The passphrase is the repository secret PORTFOLIO_PASSPHRASE; the repository is public, so the
 * bot keeps only the ENCRYPTED blob in its state (the Actions cache) and decrypts it in memory every run.
 * The bot judges the holdings with the SAME code as the app (Hub.posreview.decide / step, Hub.palerts.reviewEvents / route / digest) on the published Hub snapshot.
 * Nothing here trades or computes a signal. Honest limit: stock prices are as fresh as the published snapshot / the local collector overlay. */
const isF = x => typeof x === 'number' && isFinite(x);
const pass = () => process.env.PORTFOLIO_PASSPHRASE || '';

async function openBlob(st) {
  if (!st.pfSealed) return null; if (!pass()) throw new Error('PORTFOLIO_PASSPHRASE is not set');
  return Hub.portfolio.unseal(st.pfSealed, pass());
}
/* a document sent to the bot: validate (it must decrypt with our passphrase) and keep the ENCRYPTED blob */
async function acceptSealed(st, blob, chat) {
  if (!blob || blob.v !== 1 || !blob.salt || !blob.iv || !blob.ct) throw new Error('این فایل، فایل رمزشدهٔ سبد نیست');
  if (!pass()) throw new Error('رمز سبد (PORTFOLIO_PASSPHRASE) در تنظیمات مخزن ذخیره نشده است');
  let B; try { B = await Hub.portfolio.unseal(blob, pass()); } catch (e) { throw new Error('رمزگشایی نشد؛ رمز در برنامه و در تنظیمات مخزن باید یکی باشد'); }
  if (!B || !Array.isArray(B.positions)) throw new Error('محتوای فایل معتبر نیست');
  st.pfSealed = blob; st.pfChat = String(chat); st.pfAt = Date.now(); return B;
}

/* rows of the bundle against the Hub snapshot H (Hub.unified) and the overlay prices of this cycle (S.assets) */
const CLSMAP = { bourse: 'equity_ir', fund: 'equity_ir', gold: 'gold_ir', fx: 'fx_ir', world: 'global', cmdty: 'oil_energy', crypto: 'crypto' };   // same map as Hub.portfolio holdings()
function rowsOf(H, S, B) {
  const all = H.unified.all(), px = {}; (S.assets || []).forEach(a => { px[a.key] = a; });
  const rows = B.positions.map(p => {
    const v = (p.key ? all.find(x => x.key === p.key) : null) || all.find(x => x.sym === p.sym || x.name === p.sym) || null, o = v ? px[v.key] : null, price = o && isF(o.px) ? o.px : (v && v.live && isF(v.live.px) ? v.live.px : (v && isF(v.px) ? v.px : null)), st = v && v.status;
    return { sym: p.sym, key: v ? v.key : p.key, cls: CLSMAP[v && v.market] || 'other', sector: v && (v.sector || v.group) || null, plan: p.plan || {}, qty: isF(p.qty) ? p.qty : null, avg: p.avg, unknown: !isF(p.qty), px: price, stale: !v || price == null || !!(st && (st.code === 'stale' || st.code === 'nodata')) || !!(o && o.liveBlock), staleWhy: !v ? 'نماد در سامانه نیست' : (st && (st.cause || st.fa)) || '' };
  });
  const val = rows.reduce((s, r) => s + (!r.unknown && r.px != null ? r.qty * r.px : 0), 0), cash = isF(B.cash) ? B.cash : 0, tot = val + cash;
  rows.forEach(r => { r.value = !r.unknown && r.px != null ? r.qty * r.px : null; r.weight = r.value != null && tot > 0 ? r.value / tot : null; r.unrealPct = r.px != null && r.avg > 0 ? r.px / r.avg - 1 : null; });
  return rows;
}
const sigOf = (H, S) => String(S.at || '') + '|' + String((S.stamps && S.stamps.central) || '');

/* one cycle: returns { ev: [bot events], rows } and updates st.pfRev / st.pa. `now` is injectable for tests. */
async function cycleEvents(H, S, st, now) {
  now = now || Date.now(); const B = await openBlob(st); if (!B) return { ev: [], rows: [] };
  const PR = Hub.posreview, PA = Hub.palerts, rows = rowsOf(H, S, B), sig = sigOf(H, S), P = { cap: B.cap }; st.pfRev = st.pfRev || {};
  const set = Object.assign(PA.defaults(), B.set || {}); set.types = Object.assign(PA.defaults().types, (B.set && B.set.types) || {}); st.pa = Object.assign(st.pa || {}, { set });
  if (set.telegram === false) return { ev: [], rows };   // switched off in the app
  let evs = [], out = [];
  rows.forEach(h => { const i = PR.facts(h, P); i.now = now; const d = PR.decide(i), prev = st.pfRev[h.sym] || null, nx = PR.step(prev, d, sig);
    st.pfRev[h.sym] = { rec: nx.rec, grade: nx.grade, cand: nx.cand, n: nx.n, sig: nx.sig, why: (d.why || [])[0] || '' }; h.rec = nx.rec; h.grade = nx.grade; h.why = st.pfRev[h.sym].why;
    evs = evs.concat(PA.reviewEvents({ sym: h.sym, key: h.key, prevRec: prev && prev.rec, next: nx, d: d, i: i })); });
  Object.keys(st.pfRev).forEach(k => { if (!rows.some(r => r.sym === k)) delete st.pfRev[k]; });
  // Economic Intelligence items that touch the holdings. Detectors are unvalidated (feed severity is watch/elevated, tier C), so the router can only put them in the digest, never push them now. Each id is judged once.
  st.pa.seen = st.pa.seen || {}; if (PA.macroEvents) PA.macroEvents({ rows }).forEach(e => { if (st.pa.seen[e.id]) return; st.pa.seen[e.id] = now; evs.push(e); });
  Object.keys(st.pa.seen).sort((a, b) => st.pa.seen[a] - st.pa.seen[b]).slice(0, Math.max(0, Object.keys(st.pa.seen).length - 300)).forEach(k => { delete st.pa.seen[k]; });
  const r = PA.route(evs, st.pa, now); st.pa = r.S;
  r.deliver.forEach(e => out.push({ id: 'pf:' + e.id + ':' + Math.floor(now / 864e5), type: 'pf', pri: e.pri, sym: e.sym, px: e.px, text: PA.text(e, 'fa') }));
  const dg = PA.digest(st.pa, now, null);
  if (dg) { st.pa = dg.S; const lines = rows.map(h => '• ' + h.sym + ' — ' + (PR.REC[h.rec] || h.rec) + ' · درجه ' + h.grade + (h.weight != null ? ' · وزن ' + (h.weight * 100).toFixed(1) + '٪' : '') + (h.unrealPct != null ? ' · ' + (h.unrealPct >= 0 ? '+' : '') + (h.unrealPct * 100).toFixed(1) + '٪' : ''));
    const q = dg.items.map(e => '◦ ' + (e.title && e.title.fa) + (e.body && e.body.fa ? ' — ' + String(e.body.fa).slice(0, 110) : ''));
    out.push({ id: 'pfdig:' + dg.date, type: 'pf', digest: true, text: '🗓 خلاصهٔ روزانهٔ سبد — ' + dg.date + '\n' + (lines.join('\n') || 'موقعیتی ثبت نشده') + (q.length ? '\n\nمواردی که در طول روز جمع شد:\n' + q.join('\n') : '') + '\n\n⚠️ درجهٔ A = قاعدهٔ شخصی شما، B = مدل تأییدشده، C = شواهد تأییدنشده (فقط پایش). اطلاع‌رسانی است، نه دستور معامله.' }); }
  st.pfLast = { at: now, rows: rows.map(h => ({ sym: h.sym, rec: h.rec, grade: h.grade, why: h.why, px: h.px, weight: h.weight, unrealPct: h.unrealPct, stale: h.stale })) };
  return { ev: out, rows };
}
function report(st) {
  const L = st.pfLast; if (!st.pfSealed) return 'سبدی به ربات داده نشده است. در برنامه: سرمایه‌گذاری‌های من ← هشدارها و تلگرام ← «ساخت فایل رمزشدهٔ سبد»، سپس فایل را همین‌جا بفرستید.';
  if (!L) return 'سبد دریافت شد (' + new Date(st.pfAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC) ولی هنوز در هیچ چرخه‌ای بررسی نشده است.';
  const REC = Hub.posreview.REC; return '📂 سبد من — بررسی ' + new Date(L.at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC · فایل سبد: ' + new Date(st.pfAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC\n' + L.rows.map(h => '• ' + h.sym + ' — ' + (REC[h.rec] || h.rec) + ' · درجه ' + h.grade + (h.stale ? ' · داده کهنه' : '') + (h.px != null ? ' · قیمت ' + Math.round(h.px).toLocaleString('en-US') : '') + (h.unrealPct != null ? ' · ' + (h.unrealPct >= 0 ? '+' : '') + (h.unrealPct * 100).toFixed(1) + '٪' : '') + '\n   ' + String(h.why || '').slice(0, 140)).join('\n');
}
module.exports = { acceptSealed, cycleEvents, report, rowsOf, openBlob };
