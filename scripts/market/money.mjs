#!/usr/bin/env node
/* =====================================================================
 * INDIVIDUAL MONEY OF THE ALTIS HOME PAGE — market/data/engine/money.json, laid over dash.json and all.json.
 *
 * The page took these figures from the stock snapshot (hub/data/stocks*.json, TSETMC GetClientTypeHistory), which stopped on 2026-12-15 when TSETMC
 * stopped answering the cloud; the page then stayed on the session of 1405/09/21. Now they come from the individual / institutional read the engine
 * makes after every session (BrsApi, or the Altis app in Iran), so they move on with no device in Iran.
 *
 *   rial value    a read gives each share's individual volumes and counts, not their rial value; it is the volume times the share's average price of the
 *                 session (traded value ÷ volume). Against the published rial values on 15 sessions of 1405/09 the market's net differed by at most
 *                 26 billion toman, with the same sign every day.
 *   published     only what is computed: totals, the 20-session line, two lists of ten names, and every share's net and buying power. No volume, price,
 *                 traded value or count of a single share is written (BrsApi's rules forbid passing its service on, and this repository is public).
 *
 *   two reads     right after the close part of the trades is not split into individuals and institutions yet (1405/10/09 at 13:03: a third of the names; the net was
 *                 −0.75 instead of −0.89 thousand billion toman), so that figure is marked `early`; market-flow.yml reads the same session again in the afternoon and replaces it.
 *   one figure    the smart-money page shows the market's line of this file (`--smart smart.json`), so the two pages cannot differ.
 *
 *   node scripts/market/money.mjs day --rows money-rows.json.gz [--live marketlive.json]... [--settle hist.json.gz] [--smart smart.json]    computes the newest session and writes the files
 *   node scripts/market/money.mjs apply                                                       lays money.json over dash.json and all.json again
 * build.mjs lays it over every page it builds (overlay below).
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const J = createRequire(import.meta.url)('../../market/jcal.js');

export const FUND = { fixed: 'درآمد ثابت', equity: 'سهامی', gold: 'طلا', silver: 'نقره', commodity: 'کالایی', lev: 'اهرمی', mixed: 'مختلط', sector: 'بخشی', index: 'شاخصی', other: 'سایر' };
export const NOTE = 'پول حقیقی: ارزش ریالی هر نماد از حجم خرید و فروش حقیقی ضرب در میانگین قیمت همان جلسه به‌دست آمده است، چون منبع فقط حجم و تعداد را می‌دهد. در مقایسه با رقم ریالی رسمی در پانزده جلسهٔ آذر ۱۴۰۵، خالص کل بازار حداکثر ۲۶ میلیارد تومان فرق داشت.';
export const EARLY = 0.1;      // a read is early while more than this part of the names has trades not yet split into individuals and institutions
const r4 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 1e4) / 1e4), sum = (a) => a.reduce((s, x) => s + (x || 0), 0), mt = (x) => Math.round(x / 1e7) * 1e7;      // to the million toman
const jstr = (d) => J.toJ(J.gd(d));
const unpack = (t) => (t && Array.isArray(t.r) ? t.r.map((row) => Object.fromEntries(t.k.map((k, i) => [k, row[i]]))) : []);

/* the page's names: shares and funds of the published list, without the block and wholesale boards (فولاد3), as build.mjs counts them */
export function namesOf(watch) {
  const have = new Set(watch.map((w) => w && w.symbol)), o = { shares: new Map(), funds: new Map() };
  for (const w of watch) { if (!w || !w.symbol || !w.insCode || (/\d+$/.test(w.symbol) && have.has(w.symbol.replace(/\d+$/, '')))) continue; const f = w.ftype || w.cs === '68'; (f ? o.funds : o.shares).set(String(w.insCode), { s: w.symbol, n: w.name || '', ind: w.csName || w.sector || 'سایر', t: FUND[w.ftype] ? w.ftype : 'other' }); }
  return o;
}

/* one market read (live.mjs) as {ins: {val, bi, si, bc, sc}}; null when it is not of session d, not final, or does not fit the engine's own traded values */
export function fromLive(L, d, rows) {
  if (!L || !L.ov || !L.ov[1] || L.ov[1].date !== d || !L.ct || !L.mw) return null;
  const C = new Map(unpack(L.ct).map((c) => [c.ins, c])), M = new Map(), off = []; let part = 0, seen = 0;
  for (const m of unpack(L.mw)) {
    const c = C.get(m.ins); if (!c || !(m.val > 0) || !(m.vol > 0) || [c.buyIv, c.sellIv, c.buyIc, c.sellIc].some((x) => x == null)) continue;
    if (c.buyIv > m.vol * 1.02 || c.sellIv > m.vol * 1.02) continue;                                              // more than was traded: not of this session
    const a = m.val / m.vol; M.set(m.ins, { val: m.val, bi: c.buyIv * a, si: c.sellIv * a, bc: c.buyIc, sc: c.sellIc });
    if (c.buyNv != null) { seen++; if (c.buyIv + c.buyNv < m.vol * 0.999) part++; }
    const p = rows && rows.get(m.ins); if (p) off.push(Math.abs(m.val / p.val - 1));
  }
  // a read made while the session was still running has smaller totals than the finished session the engine accepted
  off.sort((a, b) => a - b); if (M.size < 300 || off.length < 100 || off[Math.floor(off.length * 0.9)] > 0.01) return null;
  M.early = seen > 0 && part / seen > EARLY; M.at = L.at || null; return M;
}

/* complete sessions from BrsApi's history service (brs-hist.mjs: {yyyymmdd: rows}), with its own rial values: {ins: {val, bi, si, bc, sc}} */
export function fromHist(rows) {
  const M = new Map();
  for (const x of rows || []) { const v = (x.buy_I_Value || 0) + (x.buy_N_Value || 0); if (v > 0 && x.sell_I_Value != null) M.set(String(x.insCode), { val: v, bi: x.buy_I_Value || 0, si: x.sell_I_Value, bc: x.buy_CountI || 0, sc: x.sell_CountI || 0 }); }
  return M;
}

function totals(M, names) {
  let bi = 0, si = 0, bc = 0, sc = 0, v = 0, n = 0; for (const [ins, x] of M) if (names.has(ins)) { bi += x.bi; si += x.si; bc += x.bc; sc += x.sc; v += x.val; n++; }
  return { bi, si, bc, sc, v, n };
}

/* R: moneyrows.py's file; reads: market reads of the session, best first; N: namesOf; prev: the money.json before; seed: 20-session line of the page before the first one */
export function compute({ R, reads = [], N, prev, seed = [], settled = {}, now = Date.now() }) {
  if (!R || R.v !== 1 || !R.px || !Array.isArray(R.dates)) throw new Error('no rows');
  const at = Object.fromEntries(R.k.map((k, i) => [k, i])), by = new Map(R.dates.map((d) => [d, new Map()]));
  for (const [ins, L] of Object.entries(R.px)) for (const x of L) by.get(x[at.date]).set(ins, { val: x[at.val], bi: x[at.bi], si: x[at.si], bc: x[at.bc], sc: x[at.sc] });
  const d = R.last, store = by.get(d); if (!store || totals(store, N.shares).n < 300) throw new Error('no individual / institutional read of session ' + d);
  let M = null; for (const L of reads) { const m = fromLive(L, d, store); if (m && (!M || M.early && !m.early)) M = m; }
  const done = Object.fromEntries(Object.entries(settled).map(([q, rows]) => [q, fromHist(rows)]).filter(([q, m]) => totals(m, N.shares).n >= Math.max(300, 0.97 * (((prev && prev.hist) || []).find((x) => x[0] === +q) || [0, 0, 0, 0])[3])));
  if (done[d]) M = done[d];
  const src = M ? 'read' : 'store'; M = M || store;
  const t = totals(M, N.shares), byFund = (Q) => { const F = {}; for (const [ins, w] of N.funds) { const x = Q.get(ins); if (!x) continue; const o = (F[w.t] ||= { t: w.t, name: FUND[w.t], n: 0, net: 0, val: 0 }); o.n++; o.net += x.bi - x.si; o.val += x.val; } return F; };
  const F = src === 'read' ? byFund(M) : {}, cols = (F) => [['fixed'], ['gold', 'silver'], ['equity', 'lev', 'index', 'sector', 'mixed']].map((k) => (Object.keys(F).length ? mt(sum(k.map((q) => (F[q] || {}).net))) : null));
  const r = []; for (const [ins, w] of N.shares) { const x = M.get(ins); if (!x) continue; r.push([ins, mt(x.bi - x.si), x.bc >= 20 && x.sc >= 20 && x.si > 0 ? r4((x.bi / x.bc) / (x.si / x.sc)) : null, x.val >= 1e10 ? 1 : 0]); }
  const list = (dir) => r.filter((x) => dir * x[1] > 0).sort((a, b) => dir * (b[1] - a[1])).slice(0, 10).map((x) => { const w = N.shares.get(x[0]); return { s: w.s, n: w.n, ind: w.ind, net: x[1] }; });
  // 20 sessions: [date, traded value, net, names, net of fixed-income, gold and silver, and share funds]. What the page had (TSETMC's rial values) and what was
  // computed from a whole read stay; a session without either comes from the engine's store, which holds no funds; one nobody read is named in `gap`
  const line = new Map(); for (const x of [...seed, ...((prev && prev.hist) || [])]) if (Array.isArray(x) && x[2] != null) line.set(x[0], x);
  const gap = [];
  // a session asked again from the history service is complete and replaces what a read right after its close gave
  for (const [q, m] of Object.entries(done)) if (+q !== d && R.dates.includes(+q)) { const z = totals(m, N.shares), F = byFund(m); line.set(+q, [+q, Math.round(z.v), mt(z.bi - z.si), z.n, ...cols(F)]); }
  for (const q of R.dates) { if (q === d || line.has(q)) continue; const z = totals(by.get(q), N.shares); if (z.n < 300) { gap.push(q); continue; } line.set(q, [q, Math.round(z.v), mt(z.bi - z.si), z.n, null, null, null]); }
  // a whole read of this session, computed before, is not replaced by the store's narrower one (a refill the same evening) or by an earlier read: only the line's gaps close
  const keep = prev && prev.date === d && prev.src === 'read' && (src === 'store' || !!M.early && !prev.early);
  if (!keep) line.set(d, [d, Math.round(t.v), mt(t.bi - t.si), t.n, ...cols(F)]);
  const whole = [...line.values()].filter((x) => x[0] <= d).sort((a, b) => a[0] - b[0]), hist = whole.slice(-20), miss = gap.filter((q) => q > hist[0][0]);
  // what has left the 20 sessions stays for the smart-money page's line: [date, traded value, net]
  const past = [...new Map([...((prev && prev.past) || []), ...whole.slice(0, -20).map((x) => x.slice(0, 3))].map((x) => [x[0], x])).values()].sort((a, b) => a[0] - b[0]).slice(-230);
  if (keep) return Object.assign({}, prev, { at: new Date(now).toISOString(), gap: miss, hist, past });
  return { v: 1, date: d, jdate: jstr(d), at: new Date(now).toISOString(), src, early: src === 'store' || M.early ? 1 : 0, readAt: M.at || null, gap: miss,
    shares: { nFlow: t.n, val: Math.round(t.v), bi: mt(t.bi), si: mt(t.si), net: mt(t.bi - t.si), bic: t.bc, sic: t.sc, nCount: t.n, pcb: t.bc ? Math.round(t.bi / t.bc) : null, pcs: t.sc ? Math.round(t.si / t.sc) : null, pw: t.bc && t.sc && t.si ? r4((t.bi / t.bc) / (t.si / t.sc)) : null },
    funds: Object.values(F).map((o) => ({ t: o.t, name: o.name, n: o.n, net: mt(o.net), val: Math.round(o.val), nT: o.n })).sort((a, b) => b.val - a.val), hist, past, inflow: list(1), outflow: list(-1), k: ['ins', 'net', 'pw', 'big'], r };
}

/* money.json over the two page files. TSETMC's own settled rial values stay when they are of the same or a newer session. Returns true when it was laid over */
export function overlay(dash, all, M) {
  if (!dash || !M || M.v !== 1 || !(M.date > 0) || !M.shares) return false;
  const o = dash.money; if (o && !o.est && o.date >= M.date) return false; if (o && o.date > M.date) return false;
  dash.money = { date: M.date, jdate: M.jdate, today: !!dash.asOf && dash.asOf.date === M.date, est: 1, early: M.early || 0, readAt: M.readAt || null, shares: M.shares, funds: M.funds, hist: M.hist };
  const T = (dash.top ||= {}); T.inflow = M.inflow; T.outflow = M.outflow;
  if (all && Array.isArray(all.r) && Array.isArray(all.k)) {
    const K = {}; all.k.forEach((k, i) => { K[k] = i; }); const by = new Map(M.r.map((x) => [x[0], x])), sec = {}, pow = [];
    for (const r of all.r) {
      const x = by.get(String(r[K.ins])); r[K.net] = x ? x[1] : null; r[K.pw] = x ? x[2] : null; if (!x) continue;
      sec[r[K.ind]] = (sec[r[K.ind]] || 0) + x[1];
      if (r[K.td] && x[2] != null && x[3]) pow.push(Object.fromEntries(['s', 'n', 'ind', 'p', 'c', 'm1', 'v', 'vol', 'tr', 'net', 'pw', 'qv', 'mcap', 'ni'].map((k) => [k, r[K[k]]])));
    }
    (dash.sectors || []).forEach((s) => { s.net = sec[s.name] == null ? null : sec[s.name]; }); T.power = pow.sort((a, b) => b.pw - a.pw).slice(0, 15);
  }
  dash.notes = (dash.notes || []).filter((x) => !/پول حقیقی|بایگانی روزانه/.test(x)).concat([NOTE]);
  return true;
}

/* the market line of smart.json from this file: one figure on both pages. Returns the number of sessions set */
export function oneFigure(S, M) {
  if (!S || !Array.isArray(S.mk) || !M || S.asOf !== M.date) return 0; const by = new Map([...(M.past || []), ...M.hist].map((x) => [x[0], x])); let n = 0;
  for (const r of S.mk) { const x = by.get(r[0]); if (!x || x[2] == null) continue; r[1] = Math.round(x[2] / 1e7); r[2] = x[1] > 0 ? r4(x[2] / x[1]) : null; n++; }
  S.early = M.early || 0; S.readAt = M.readAt || null; return n;
}

/* ---------- command line ---------- */
if (process.argv[1] && path.basename(process.argv[1]) === 'money.mjs') {
  const a = process.argv.slice(2), vals = (k) => a.flatMap((x, i) => (x === k && a[i + 1] ? [a[i + 1]] : [])), rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), soft = (f) => { try { return rd(f); } catch { return null; } };
  const DIR = vals('--dir')[0] || 'market/data', OUT = path.join(DIR, 'engine/money.json'), DF = path.join(DIR, 'dash.json'), AF = path.join(DIR, 'all.json');
  let M = soft(OUT); const dash = rd(DF), all = rd(AF);
  if (a[0] === 'day') {
    const head = rd((vals('--data')[0] || 'hub/data') + '/stocks.json'), watch = head.stores['hub.sigstocks.v1'].watch, gz = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), R = gz(vals('--rows')[0]);
    M = compute({ R, reads: vals('--live').map(soft).filter(Boolean), settled: Object.assign({}, ...vals('--settle').filter((f) => fs.existsSync(f)).map(gz)), N: namesOf(watch), prev: M, seed: M ? [] : ((dash.money || {}).hist || []) });
    fs.writeFileSync(OUT, JSON.stringify(M));
    if (M.gap.length) console.log('::warning::the home page has no individual money for ' + M.gap.join(', '));
    const sf = vals('--smart')[0], S = sf && soft(sf); if (S) { const n = oneFigure(S, M); if (n) fs.writeFileSync(sf, JSON.stringify(S)); console.log('the market line of the smart-money page: ' + n + ' sessions from this file'); }
  }
  if (!M) { console.log('no money.json'); process.exit(0); }
  const done = overlay(dash, all, M); if (done) { fs.writeFileSync(DF, JSON.stringify(dash)); fs.writeFileSync(AF, JSON.stringify(all)); }
  console.log(`individual money: session ${M.date} (${M.src === 'read' ? 'the whole read' : "the engine's store"}${M.early ? ', early' : ''}), ${M.shares.nFlow} shares, ${M.hist.length} sessions, ${done ? 'laid over the home page' : 'the page has TSETMC values of that session or newer'}`);
}
