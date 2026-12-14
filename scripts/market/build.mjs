#!/usr/bin/env node
/* =====================================================================
 * MARKET PLATFORM FILE — market/data/dash.json, read by the standalone market platform «دیده‌بان بازار» (market/).
 * The platform is separate from the Finance Hub app and its phone app: it has its own page, its own data files and its own
 * workflow (.github/workflows/market-live.yml). It only reads the published stock snapshot (hub/data/stocks*.json).
 *
 * Every number on the page is a published TSETMC figure or plain arithmetic on published figures (a sum, a count, a
 * ratio, a median). Nothing is estimated. Where TSETMC does not publish a figure, the page leaves it out and says so.
 * Nothing here is a model output, a signal or an order.
 *
 * Three inputs:
 *   live     one read of TSETMC's public feeds made a moment before, on the runner (scripts/mobile/marketlive.mjs):
 *            today's prices, traded value, volume and trades, the day's allowed price range and the order book, shares
 *            outstanding, the official market totals and market value, every index, and individual buyer and seller counts
 *   history  the published stock snapshots (hub/data/stocks*.json, base + tail as in pack.mjs): past closes and the
 *            individual / institutional money values of settled sessions (TSETMC GetClientTypeHistory)
 *   flows    archive/flows/YYYYMM.jsonl: each settled session's final individual buyer and seller counts (GetClientTypeAll read
 *            after the close, scripts/archive/flows.mjs), for per-capita buy and sell and buying power
 *
 *   idx      indices: today's value and change (live), 1 week / 1 month / 3 months / since 1 Farvardin, 60-session line
 *   market   official totals of the bourse and the Farabourse: traded value, volume, trades, market value
 *   breadth  shares up / down / unchanged, buy and sell queues, share of names above their 20 and 50 session averages, history
 *   money    individual money in shares for the last settled session: buy and sell value, net, per-capita buy and sell, buying
 *            power; funds by type; 20 settled sessions. Today's individual buyer and seller counts.
 *   sectors  each industry: members, up / down, median day change, median one-month change, traded value, market value,
 *            net individual money (settled session)
 *   top      ranked lists
 *
 * Definitions (the page repeats them):
 *   day change    last traded price against the previous session's close (yclose, adjusted by TSETMC for capital increases
 *                 and dividends). A share counts as traded when it had at least one trade.
 *   month change  20 sessions chained as close / yclose, so a capital increase or a dividend does not read as a fall.
 *   queue         buy queue: the best bid is at the day's upper price limit and nobody is selling; sell queue: the best ask
 *                 is at the lower limit and nobody is buying. Its value = price × volume of that first order-book row.
 *   market value  of a share: shares outstanding × closing price; of the market: TSETMC's own figure.
 *   money         individual money values exist only per instrument after the session settles (GetClientTypeHistory).
 *                 While a session runs TSETMC publishes individual volumes and counts only, so the money section shows the
 *                 latest session whose values are settled for at least 90% of the shares that traded, and says which.
 *
 *   node scripts/market/build.mjs [--data hub/data] [--live /tmp/marketlive.json] [--flows archive/flows] [--out market/data/dash.json]
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DATA = opt('--data', 'hub/data'), OUT = opt('--out', 'market/data/dash.json'), LIVE = opt('--live', '/tmp/marketlive.json'), FLOWS = opt('--flows', 'archive/flows');
const STORE = 'hub.sigstocks.v1';

const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return null; } };
const unpack = (t) => (t && t.__p && Array.isArray(t.r)) ? t.r.map((row) => Object.fromEntries(t.k.map((k, i) => [k, row[i]]))) : (Array.isArray(t) ? t : []);

function shards(name) {
  const head = rd(name + '.json'); if (!head) return { head: null, parts: [] };
  const n = Math.max(1, head.shards || 1), parts = [head];
  for (let i = 1; i < n; i++) { const p = rd(`${name}-${i}.json`); if (p) parts.push(p); }
  return { head, parts };
}
// all[sym] = {px: Map(date → row), ct: Map(date → row)}; all._ext[insCode] = Map(date → {date, close, high, low, live})
function merge(all, parts) {
  for (const p of parts) {
    const d = p && p.stores && p.stores[STORE] && p.stores[STORE].data; if (!d) continue;
    for (const [sym, v] of Object.entries(d)) {
      if (sym === '_idx') {
        const ext = Object.assign({}, (v && v.ext) || {});
        if (v && v.total) ext['32097828799138957'] = v.total;                 // the total and equal-weight indices are kept beside ext
        if (v && v.ew) ext['67130298613737946'] = v.ew;
        for (const [code, rows] of Object.entries(ext)) { const m = (all._ext[code] ||= new Map()); for (const r of unpack(rows)) if (r && r.date && r.close > 0) m.set(r.date, r); }
        continue;
      }
      if (sym.startsWith('_') || !v || !v.px) continue;
      const s = (all[sym] ||= { px: new Map(), ct: new Map() });
      for (const r of unpack(v.px)) if (r.date && (r.close > 0 || r.last > 0)) s.px.set(r.date, r);
      for (const r of unpack(v.ct)) if (r.date) s.ct.set(r.date, r);
    }
  }
}

// ---------- small helpers ----------
const r4 = (x) => x == null || !isFinite(x) ? null : Math.round(x * 1e4) / 1e4;
const r1 = (x) => x == null || !isFinite(x) ? null : Math.round(x * 10) / 10;
const median = (a) => { const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const sum = (a) => a.reduce((s, x) => s + (x || 0), 0);

// Gregorian yyyymmdd → Jalali [y, m, d] (standard arithmetic conversion)
export function g2j(ymd) {
  let gy = Math.floor(ymd / 10000), gm = Math.floor(ymd / 100) % 100, gd = ymd % 100;
  const g = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979; gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) - 80 + gd + g[gm - 1];
  jy += 33 * Math.floor(days / 12053); days %= 12053; jy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}
const jstr = (ymd) => { const [y, m, d] = g2j(ymd); return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`; };

const FT = { fixed: 'درآمد ثابت', equity: 'سهامی', gold: 'طلا', silver: 'نقره', commodity: 'کالایی', lev: 'اهرمی', mixed: 'مختلط', sector: 'بخشی', index: 'شاخصی', other: 'سایر' };

// chained close/yclose over the last n sessions ending at D (null when fewer than n-2 rows)
// A halted share has no rows on some of those sessions; its first row after the halt carries yclose = the (adjusted) close before
// the halt, so chaining the rows it has still gives the return over the window. It must have traded before the window began.
function chain(s, dates) {
  let f = 1, k = 0;
  for (const d of dates) { const r = s.px.get(d); if (!r || !(r.close > 1) || !(r.yclose > 1)) continue; const x = r.close / r.yclose; if (x < 0.5 || x > 2) return null; f *= x; k++; }
  if (k < 3) return null;
  for (const d of s.px.keys()) if (d < dates[0]) return f - 1;
  return null;
}
// Some stored closes of a few indices (free-float, second market) are one tenth of the true value: a digit dropped
// upstream. Walking back from the newest row, a close about 10× off its later neighbour is put back on the same scale.
// Returns a new Map; the count of repaired rows is kept on it as .fixed.
export function fixScale(m) {
  if (!m) return m;
  const ds = [...m.keys()].sort((a, b) => a - b), out = new Map(); let ref = null, fixed = 0;
  for (let i = ds.length - 1; i >= 0; i--) {
    const r = m.get(ds[i]); let k = 1;
    if (ref) { const x = r.close / ref; if (x > 7 && x < 14) k = 0.1; else if (x > 1 / 14 && x < 1 / 7) k = 10; }
    const o = k === 1 ? r : { ...r, close: r.close * k, high: r.high ? r.high * k : r.high, low: r.low ? r.low * k : r.low };
    if (k !== 1) fixed++;
    out.set(ds[i], o); ref = o.close;
  }
  const res = new Map([...out.entries()].sort((a, b) => a[0] - b[0])); res.fixed = fixed; return res;
}
function avgClose(s, dates) { const c = dates.map((d) => (s.px.get(d) || {}).close).filter((x) => x > 1); return c.length >= dates.length * 0.8 ? sum(c) / c.length : null; }


// headline indices shown as cards, in this order (TSETMC instrument codes): Fibo's five tabs first, then the rest
const HEAD = [
  ['32097828799138957', 'شاخص کل'], ['67130298613737946', 'شاخص کل هم‌وزن'], ['43685683301327984', 'شاخص کل فرابورس'],
  ['46342955726788357', 'شاخص ۵۰ شرکت فعال'], ['10523825119011581', 'شاخص ۳۰ شرکت بزرگ'], ['8384385859414435', 'شاخص قیمت هم‌وزن'],
  ['49579049405614711', 'شاخص آزاد شناور'], ['62752761908615603', 'شاخص بازار اول'], ['71704845530629737', 'شاخص بازار دوم'], ['43754960038275285', 'شاخص صنعت']
];
const SETTLED = 0.9;            // a session's individual money is shown once settled values exist for 90% of the shares that traded on it
const exact = (c) => c && !c.approx && c.buyI != null && c.sellI != null;

/* final individual buyer and seller counts of one settled session, by instrument code, from the daily archive of TSETMC's
   GetClientTypeAll read after the session closed (archive/flows/YYYYMM.jsonl, scripts/archive/flows.mjs). The per-instrument
   history the snapshot carries has the money values but not the counts. */
function flowCounts(d) {
  if (!d) return null;
  const f = path.join(FLOWS, String(Math.floor(d / 100)) + '.jsonl'); let txt;
  try { txt = fs.readFileSync(f, 'utf8'); } catch { return null; }
  for (const line of txt.split('\n')) {
    if (!line.trim()) continue; let r; try { r = JSON.parse(line); } catch { continue; }
    if (r.date !== d || !Array.isArray(r.cols)) continue;
    const ii = r.cols.indexOf('insCode'), bi = r.cols.indexOf('buy_CountI'), si = r.cols.indexOf('sell_CountI'); if (ii < 0 || bi < 0 || si < 0) return null;
    return new Map(r.rows.map((x) => [String(x[ii]), { bc: x[bi], sc: x[si] }]));
  }
  return null;
}

// today's row of one share from the live market watch (null when it did not trade today)
function liveRow(m) {
  if (!m || !(m.trades > 0)) return null;
  const p = m.last > 0 ? m.last : m.close, yc = m.yclose;
  if (!(p > 0) || !(yc > 0)) return null;
  let q = 0;
  if (m.upper > 0 && m.bp === m.upper && m.bq > 0 && !(m.aq > 0)) q = 1;
  else if (m.lower > 0 && m.ap === m.lower && m.aq > 0 && !(m.bq > 0)) q = -1;
  return { p, yc, chg: p / yc - 1, q, qv: q === 1 ? m.bp * m.bq : q === -1 ? m.ap * m.aq : 0, mcap: m.shares > 0 && m.close > 0 ? m.shares * m.close : null, bv: m.bv || 0, av: m.av || 0 };
}
// a past session's change of one share from the snapshot (closing figures of a finished session)
function pastChg(s, d) { const r = s.px.get(d); if (!r || !(r.yclose > 0)) return null; const p = r.last > 0 ? r.last : r.close; return p > 0 ? p / r.yclose - 1 : null; }

export function build(live) {
  if (!live || !live.ov || !live.ov[1] || !live.mw) throw new Error('no live read of TSETMC');
  const base = shards('stocks-base'), tail = shards('stocks');
  if (!tail.head) throw new Error('hub/data/stocks.json missing');
  const all = { _ext: {} };
  merge(all, base.parts); merge(all, tail.parts);
  const S = tail.head.stores[STORE], watchList = S.watch || [];
  const ext = all._ext; delete all._ext;

  const ov1 = live.ov[1], ov2 = live.ov[2] || {}, D = ov1.date;
  const hh = ov1.hEven || 0, time = hh ? String(Math.floor(hh / 10000)).padStart(2, '0') + ':' + String(Math.floor(hh / 100) % 100).padStart(2, '0') : null;
  const open = /باز/.test(ov1.stateFa || '') && !/بسته/.test(ov1.stateFa || '');
  const MW = new Map(unpack(live.mw).map((m) => [m.ins, m]));
  const CT = new Map(live.ct ? unpack(live.ct).map((c) => [c.ins, c]) : []);
  const LI = new Map((live.idx || []).map((i) => [i.id, i]));

  // the calendar of finished sessions before today: the total index's dates
  const tot = ext['32097828799138957'];
  if (!tot || tot.size < 70) throw new Error('total index history too short');
  const cal = [...tot.keys()].filter((d) => d < D).sort((a, b) => a - b);
  const back = (k) => cal[cal.length - k];                                  // k sessions before today (k ≥ 1)
  const prev19 = cal.slice(-19), prev20 = cal.slice(-20), prev50 = cal.slice(-50);

  const shares = [], funds = [];
  // a symbol with a trailing number (فولاد3, نیلی2) is the same company on the block or wholesale board: it is left out,
  // so a company is counted once and its market value is not added twice
  const names = new Set(watchList.map((w) => w && w.symbol));
  const board = (sym) => /\d+$/.test(sym) && names.has(sym.replace(/\d+$/, ''));
  let boards = 0;
  for (const w of watchList) { if (!w || !w.symbol || !w.insCode) continue; if (board(w.symbol)) { boards++; continue; } const s = all[w.symbol] || { px: new Map(), ct: new Map() }; (w.ftype || w.cs === '68' ? funds : shares).push({ sym: w.symbol, w, s, m: MW.get(String(w.insCode)) }); }

  // the latest session whose individual money values are settled (exact) for at least 90% of the shares that traded on it
  const settledShare = (d) => { let t = 0, e = 0; for (const x of shares) { if (!x.s.px.get(d)) continue; t++; if (exact(x.s.ct.get(d))) e++; } return t ? e / t : 0; };
  const cand = [D, ...cal.slice(-10).reverse()];
  const Ds = cand.find((d) => settledShare(d) >= SETTLED) || null;
  const AC = flowCounts(Ds);                                                 // buyer and seller counts of that session (null when not archived)
  const settled20 = cal.concat(cal.includes(D) ? [] : [D]).filter((d) => d <= D).slice(-40).filter((d) => settledShare(d) >= SETTLED).slice(-20);

  // ---------- indices ----------
  const jy = g2j(D)[0];
  const idx = [], fixedIdx = [];
  for (const [code, name] of HEAD) {
    const m = fixScale(ext[code]), L = LI.get(code);
    if (!L && (!m || !m.size)) continue;
    const ds = m ? [...m.keys()].filter((d) => d < D).sort((a, b) => a - b) : [];
    const closeAt = (k) => { const d = ds[ds.length - k]; return d ? m.get(d).close : null; };   // k sessions back
    const val = L ? L.val : (ds.length ? m.get(ds[ds.length - 1]).close : null), y1 = closeAt(1);
    const ys = ds.find((d) => g2j(d)[0] === jy), y0 = ys ? (ds.indexOf(ys) > 0 ? m.get(ds[ds.indexOf(ys) - 1]).close : null) : (ds.length ? m.get(ds[ds.length - 1]).close : null);
    const ch = (b) => b && val ? r4(val / b - 1) : null;
    if (m && m.fixed) fixedIdx.push(name + ' (' + m.fixed + ' روز)');
    idx.push({ id: code, name, val, date: L ? D : ds[ds.length - 1], live: L ? 1 : 0,
      chg: L ? L.chg : null, chgP: L && L.chgP != null ? r4(L.chgP / 100) : null,
      w1: ch(closeAt(5)), m1: ch(closeAt(20)), m3: ch(closeAt(60)), ytd: ch(y0), hi: L ? L.hi : null, lo: L ? L.lo : null,
      spark: ds.slice(-59).map((d) => m.get(d).close).concat(L ? [L.val] : []), day: (live.day && live.day[code]) || null });
    void y1;
  }

  // ---------- shares today ----------
  const rows = [];
  for (const x of shares) {
    const t = liveRow(x.m); if (!t) continue;
    const m = x.m, ctS = Ds != null ? x.s.ct.get(Ds) : null, cs = exact(ctS) ? ctS : null, ct = CT.get(String(x.w.insCode)), ac = AC && AC.get(String(x.w.insCode));
    const before = chain(x.s, prev19), m1 = before != null ? (1 + before) * (1 + t.chg) - 1 : null;
    const a20 = avgClose(x.s, prev20), a50 = avgClose(x.s, prev50);
    const okP = cs && ac && ac.bc >= 20 && ac.sc >= 20 && cs.sellI > 0;              // buying power needs a crowd on both sides
    rows.push({
      s: x.sym, n: x.w.name || '', cs: x.w.cs || '', ind: x.w.csName || x.w.sector || 'سایر', mk: x.w.market || '',
      p: t.p, c: r4(t.chg), v: m.val || 0, vol: m.vol || 0, tr: m.trades || 0, mcap: t.mcap,
      m1: r4(m1), ma20: a20 ? (t.p > a20 ? 1 : 0) : null, ma50: a50 ? (t.p > a50 ? 1 : 0) : null,
      bic0: ct ? ct.buyIc : null, sic0: ct ? ct.sellIc : null, biv0: ct ? ct.buyIv : null, siv0: ct ? ct.sellIv : null,
      ni: ct && m.vol > 0 && ct.buyIv != null && ct.sellIv != null ? r4((ct.buyIv - ct.sellIv) / m.vol) : null, bv: t.bv, av: t.av,
      vS: cs ? ((x.s.px.get(Ds) || {}).val || 0) : null, net: cs ? cs.buyI - cs.sellI : null, pw: okP ? r4((cs.buyI / ac.bc) / (cs.sellI / ac.sc)) : null, sv: cs ? 1 : 0,
      q: t.q, qv: t.qv, up: m.upper || null, lo: m.lower || null
    });
  }
  if (rows.length < 100) throw new Error('only ' + rows.length + ' shares traded on ' + D);

  // ---------- breadth ----------
  const EPS = 0.0005;
  const up = rows.filter((r) => r.c > EPS).length, down = rows.filter((r) => r.c < -EPS).length;
  const with20 = rows.filter((r) => r.ma20 != null), with50 = rows.filter((r) => r.ma50 != null);
  const bhist = cal.slice(-19).map((d) => {
    let u = 0, dn = 0, n = 0;
    for (const x of shares) { const c = pastChg(x.s, d); if (c == null) continue; n++; if (c > EPS) u++; else if (c < -EPS) dn++; }
    return [d, u, dn, n];
  }).concat([[D, up, down, rows.length]]);
  const bq = rows.filter((r) => r.q === 1), sq = rows.filter((r) => r.q === -1);
  const breadth = { n: rows.length, up, down, flat: rows.length - up - down, bq: bq.length, sq: sq.length, bqv: sum(bq.map((r) => r.qv)), sqv: sum(sq.map((r) => r.qv)),
    ma20: with20.length ? r4(with20.filter((r) => r.ma20).length / with20.length) : null, ma20n: with20.length,
    ma50: with50.length ? r4(with50.filter((r) => r.ma50).length / with50.length) : null, ma50n: with50.length, hist: bhist };

  // ---------- market totals (official) ----------
  const agg = (R) => ({ val: sum(R.map((r) => r.v)), vol: sum(R.map((r) => r.vol)), tr: sum(R.map((r) => r.tr)), mcap: sum(R.map((r) => r.mcap || 0)), n: R.length });
  const mk = (o) => o && o.date ? { val: o.val, vol: o.vol, tr: o.trades, mcap: o.mcap } : null;
  const market = { bourse: mk(ov1), fara: mk(ov2), mcap: (ov1.mcap || 0) + (ov2.mcap || 0) || null,
    shares: agg(rows), sharesB: agg(rows.filter((r) => r.mk === 'بورس')), sharesF: agg(rows.filter((r) => r.mk !== 'بورس')) };

  // ---------- individual money: last settled session ----------
  const sharesOn = (d, f) => { for (const x of shares) { if (!x.s.px.get(d)) continue; const c = x.s.ct.get(d); if (exact(c)) f(x, c); } };
  let money = null;
  if (Ds != null) {
    let bI = 0, sI = 0, nF = 0, v = 0, bIc = 0, sIc = 0, bc = 0, sc = 0, nC = 0;
    sharesOn(Ds, (x, c) => { bI += c.buyI; sI += c.sellI; nF++; v += (x.s.px.get(Ds) || {}).val || 0;
      const a = AC && AC.get(String(x.w.insCode)); if (a && a.bc != null && a.sc != null) { bIc += c.buyI; sIc += c.sellI; bc += a.bc; sc += a.sc; nC++; } });
    const fType = {};
    for (const x of funds) { const c = x.s.ct.get(Ds); if (!x.s.px.get(Ds) || !exact(c)) continue; const k = FT[x.w.ftype] ? x.w.ftype : 'other'; const o = (fType[k] ||= { t: k, name: FT[k], n: 0, net: 0 }); o.n++; o.net += c.buyI - c.sellI; }
    const fToday = {};
    for (const x of funds) { const t = liveRow(x.m); if (!t) continue; const k = FT[x.w.ftype] ? x.w.ftype : 'other'; const o = (fToday[k] ||= { n: 0, val: 0 }); o.n++; o.val += x.m.val || 0; }
    const fundList = Object.values(fType).map((o) => Object.assign(o, { val: (fToday[o.t] || {}).val || 0, nT: (fToday[o.t] || {}).n || 0 })).sort((a, b) => b.val - a.val);
    const hist = settled20.map((d) => {
      let vv = 0, net = 0, nf = 0; const ff = {};
      for (const x of shares) { const r = x.s.px.get(d); if (!r) continue; vv += r.val || 0; const c = x.s.ct.get(d); if (exact(c)) { net += c.buyI - c.sellI; nf++; } }
      for (const x of funds) { const c = x.s.ct.get(d); if (!exact(c) || !x.s.px.get(d)) continue; const k = FT[x.w.ftype] ? x.w.ftype : 'other'; ff[k] = (ff[k] || 0) + c.buyI - c.sellI; }
      return [d, vv, net, nf, ff.fixed || 0, (ff.gold || 0) + (ff.silver || 0), (ff.equity || 0) + (ff.lev || 0) + (ff.index || 0) + (ff.sector || 0) + (ff.mixed || 0)];
    });
    money = { date: Ds, jdate: jstr(Ds), today: Ds === D, shares: { nFlow: nF, val: v, bi: bI, si: sI, net: bI - sI, bic: AC ? bc : null, sic: AC ? sc : null, nCount: AC ? nC : 0,
      pcb: AC && bc ? Math.round(bIc / bc) : null, pcs: AC && sc ? Math.round(sIc / sc) : null, pw: AC && bc && sc && sIc ? r4((bIc / bc) / (sIc / sc)) : null }, funds: fundList, hist };
  }
  // today's individual buyers and sellers in shares (counts only: TSETMC gives counts and volumes while the session runs)
  const crowdRows = rows.filter((r) => r.bic0 != null);
  const crowd = crowdRows.length ? { n: crowdRows.length, buyers: sum(crowdRows.map((r) => r.bic0)), sellers: sum(crowdRows.map((r) => r.sic0)),
    biv: sum(crowdRows.map((r) => r.biv0)), siv: sum(crowdRows.map((r) => r.siv0)), vol: sum(crowdRows.map((r) => r.vol)) } : null;
  if (crowd) crowd.pwv = crowd.buyers && crowd.sellers && crowd.siv ? r4((crowd.biv / crowd.buyers) / (crowd.siv / crowd.sellers)) : null;
  // the order book rows TSETMC publishes with the market watch (up to three per share): value of all bids and of all asks
  const book = { bv: sum(rows.map((r) => r.bv)), av: sum(rows.map((r) => r.av)) };

  // ---------- sectors ----------
  const secMap = new Map();
  for (const r of rows) { const o = secMap.get(r.ind) || { name: r.ind, cs: r.cs, rows: [] }; o.rows.push(r); secMap.set(r.ind, o); }
  const sectors = [...secMap.values()].filter((o) => o.rows.length >= 2).map((o) => {
    const R = o.rows, best = (k) => R.filter((r) => r[k] != null).sort((a, b) => b[k] - a[k])[0];
    const bd = best('c'), bm = best('m1'), fl = R.filter((r) => r.sv);
    return { name: o.name, cs: o.cs, n: R.length, up: R.filter((r) => r.c > EPS).length, down: R.filter((r) => r.c < -EPS).length,
      med: r4(median(R.map((r) => r.c))), m1: r4(median(R.map((r) => r.m1))), val: sum(R.map((r) => r.v)), mcap: sum(R.map((r) => r.mcap || 0)),
      net: fl.length ? sum(fl.map((r) => r.net)) : null, bd: bd ? [bd.s, bd.c] : null, bm: bm ? [bm.s, bm.m1] : null };
  }).sort((a, b) => b.val - a.val);

  // ---------- ranked lists ----------
  const pick = (r) => ({ s: r.s, n: r.n, ind: r.ind, p: r.p, c: r.c, m1: r.m1, v: r.v, vol: r.vol, tr: r.tr, net: r.net, pw: r.pw, qv: r.qv, mcap: r.mcap, ni: r.ni });
  const top = (f, k, dir, n = 15) => rows.filter(f).sort((a, b) => dir * (b[k] - a[k])).slice(0, n).map(pick);
  const liq = (r) => r.v >= 1e9;                                                       // at least 100 million toman traded: one tiny trade is not a move
  const lists = {
    up: top((r) => liq(r), 'c', 1), down: top((r) => liq(r), 'c', -1),
    mUp: top((r) => r.m1 != null, 'm1', 1), mDown: top((r) => r.m1 != null, 'm1', -1),
    val: top(() => true, 'v', 1), trades: top(() => true, 'tr', 1), mcap: top((r) => r.mcap != null, 'mcap', 1),
    bq: top((r) => r.q === 1, 'qv', 1), sq: top((r) => r.q === -1, 'qv', 1),
    // today's individual net volume as a share of the traded volume (exact: TSETMC publishes the individual volumes live)
    niIn: top((r) => r.ni != null && r.v >= 1e10 && r.ni > 0, 'ni', 1, 10), niOut: top((r) => r.ni != null && r.v >= 1e10 && r.ni < 0, 'ni', -1, 10)
  };
  // the best share of each industry: by today's change and by the one-month change
  const bestOf = (k, f) => { const by = new Map(); for (const r of rows) { if (r[k] == null || !f(r)) continue; const o = by.get(r.ind); if (!o || r[k] > o[k]) by.set(r.ind, r); } return [...by.values()].sort((a, b) => b[k] - a[k]).map(pick); };
  lists.secDay = bestOf('c', liq); lists.secMonth = bestOf('m1', () => true);
  if (money) {
    // the settled session's own list: every share with settled values on that session, whether or not it trades today
    const fl = [];
    sharesOn(Ds, (x, c) => { const r = x.s.px.get(Ds); const p = r.last > 0 ? r.last : r.close; fl.push({ s: x.sym, n: x.w.name || '', ind: x.w.csName || x.w.sector || 'سایر', p, c: r.yclose > 0 && p > 0 ? r4(p / r.yclose - 1) : null, v: r.val || 0, vol: r.vol || null, net: c.buyI - c.sellI }); });
    lists.inflow = fl.filter((r) => r.net > 0).sort((a, b) => b.net - a.net).slice(0, 10);
    lists.outflow = fl.filter((r) => r.net < 0).sort((a, b) => a.net - b.net).slice(0, 10);
    lists.power = top((r) => r.pw != null && r.vS >= 1e10, 'pw', 1);                  // at least 1 billion toman traded on that settled session
  }

  // 30 closing prices for every symbol in a list (29 finished sessions and today), so a tapped row can show its line
  const sp = {}, cal29 = cal.slice(-29), bySym = new Map(rows.map((r) => [r.s, r]));
  for (const L of Object.values(lists)) for (const r of L) if (!sp[r.s]) { const s = all[r.s]; const c = cal29.map((d) => { const x = s && s.px.get(d); return x && x.close > 0 ? x.close : null; }).concat(bySym.has(r.s) ? [bySym.get(r.s).p] : []); if (c.filter((v) => v != null).length >= 5) sp[r.s] = c; }

  // ---------- notes: sources and what is not shown ----------
  const notes = [];
  notes.push(open ? `بازار در لحظهٔ خواندن داده باز بود (ساعت ${time || '—'})؛ عددهای امروز تا همان لحظه است.` : `دادهٔ امروز پس از پایان معاملات خوانده شده است (ساعت ${time || '—'}).`);
  notes.push('قیمت، ارزش، حجم و تعداد معاملات، سقف و کف مجاز قیمت، دفتر سفارش، تعداد سهام، شاخص‌ها و ارزش بازار همگی عدد منتشرشدهٔ TSETMC در همان لحظه‌اند.');
  if (money) notes.push(money.today ? 'ارزش ورود و خروج پول حقیقی، سرانه‌ها و قدرت خریدار، ارقام قطعی TSETMC برای جلسهٔ امروز است.'
    : `TSETMC در طول جلسه ارزش ریالی خرید و فروش حقیقی را منتشر نمی‌کند، فقط حجم و تعداد را؛ برای همین بخش پول حقیقی، ارقام قطعی آخرین جلسهٔ تسویه‌شده (${jstr(Ds)}) را نشان می‌دهد و تخمینی برای امروز نمی‌سازد.`);
  if (money && !AC) notes.push(`تعداد قطعی خریداران و فروشندگان حقیقی جلسهٔ ${jstr(Ds)} در بایگانی روزانه نیست؛ سرانه‌ها و قدرت خریدار نشان داده نمی‌شوند.`);
  if (!money) notes.push('ارقام قطعی پول حقیقی هیچ جلسه‌ای از ده جلسهٔ اخیر هنوز در دادهٔ منتشرشده کامل نیست؛ بخش پول حقیقی نشان داده نمی‌شود.');
  if (fixedIdx.length) notes.push('در سابقهٔ ذخیره‌شدهٔ ' + fixedIdx.join('، ') + ' عددهایی ده برابر کوچک‌تر از مقدار واقعی ثبت شده بود؛ این ردیف‌ها به مقیاس درست برگردانده شدند تا بازده هفته و ماه درست حساب شود.');
  const unTraded = shares.length - rows.length; if (unTraded > 0) notes.push(`${unTraded.toLocaleString('en')} سهم امروز معامله نشده و در شمارش‌ها نیامده است.`);
  if (boards) notes.push(`${boards.toLocaleString('en')} نماد بازار بلوکی و عمده (مثل فولاد3) جداگانه شمرده نشده تا هر شرکت یک بار حساب شود.`);
  if (!live.ct) notes.push('تعداد خریداران و فروشندگان حقیقی امروز در این خواندن نرسید.');

  // ---------- every share, for the watch, the market map, the filters and the ranking (market/data/all.json) ----------
  // One row per share in the published list, traded today or not. Columns are named in `k`; a missing figure is null.
  //   p last traded price today (or the last close when it did not trade), c day change, v / vol / tr today's value, volume, trades,
  //   mcap market value, m1 one-month change (20 sessions chained), a20 / a50 1 when the price is above its 20 / 50 session
  //   average close, v20 average traded value over the last 20 finished sessions, hi20 / lo20 highest / lowest close of those 20,
  //   ni today's individual net volume ÷ volume, bic / sic today's individual buyer / seller counts, biv / siv their volumes,
  //   net / pw settled session's individual net money and buying power, q queue (1 buy, −1 sell), qv its value, up / lo price limits
  const byRow = new Map(rows.map((r) => [r.s, r]));
  const AK = ['ins', 's', 'n', 'ind', 'mk', 'p', 'c', 'v', 'vol', 'tr', 'mcap', 'm1', 'a20', 'a50', 'v20', 'hi20', 'lo20', 'ni', 'bic', 'sic', 'biv', 'siv', 'net', 'pw', 'q', 'qv', 'up', 'lo', 'td'];
  const allRows = [];
  for (const x of shares) {
    const m = x.m || {}, r = byRow.get(x.sym), past = prev20.map((d) => x.s.px.get(d)).filter((q) => q && q.close > 0);
    const v20 = past.length >= 10 ? Math.round(sum(past.map((q) => q.val || 0)) / past.length) : null;
    const closes = past.map((q) => q.close);
    const p = r ? r.p : (m.close > 0 ? m.close : (past.length ? past[past.length - 1].close : null));
    if (!(p > 0)) continue;
    allRows.push([String(x.w.insCode), x.sym, x.w.name || '', x.w.csName || x.w.sector || 'سایر', x.w.market || '', p, r ? r.c : null,
      r ? r.v : 0, r ? r.vol : 0, r ? r.tr : 0, m.shares > 0 ? m.shares * p : null, r ? r.m1 : null, r ? r.ma20 : null, r ? r.ma50 : null,
      v20, closes.length ? Math.max(...closes) : null, closes.length ? Math.min(...closes) : null, r ? r.ni : null,
      r ? r.bic0 : null, r ? r.sic0 : null, r ? r.biv0 : null, r ? r.siv0 : null, r ? r.net : null, r ? r.pw : null, r ? r.q : 0, r ? r.qv : 0,
      m.upper || null, m.lower || null, r ? 1 : 0]);
  }

  return {
    version: 2, builtAt: new Date().toISOString(),
    asOf: { date: D, jdate: jstr(D), time, open, state: ov1.stateFa || null, src: 'TSETMC', read: live.at || null, history: tail.head.publishedAt || null },
    coverage: { shares: shares.length, traded: rows.length, funds: funds.length, fundsTraded: funds.filter((x) => liveRow(x.m)).length },
    idx, market: Object.assign(market, { book }), breadth, money, crowd, sectors, top: lists, sp, notes,
    all: { date: D, time, open, k: AK, r: allRows }
  };
}

if (process.argv[1] && process.argv[1].endsWith('build.mjs')) {
  let live = null, out;
  try { live = JSON.parse(fs.readFileSync(LIVE, 'utf8')); } catch { console.error('market platform file not built: no live read at ' + LIVE + ' (the previous file is kept)'); process.exit(0); }
  try { out = build(live); } catch (e) { console.error('market platform file not built: ' + (e.message || e) + ' (the previous file is kept)'); process.exit(0); }
  const allOut = out.all; delete out.all;
  const s = JSON.stringify(out);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, s);
  fs.writeFileSync(path.join(path.dirname(OUT), 'all.json'), JSON.stringify(Object.assign({ builtAt: out.builtAt, asOf: out.asOf }, allOut)));
  console.log(`market platform: session ${out.asOf.date} ${out.asOf.time || ''}, ${out.coverage.traded} shares, ${out.idx.length} indices, ${out.sectors.length} sectors, money ${out.money ? out.money.date : 'none'}, ${(s.length / 1024).toFixed(0)} KB → ${OUT}; ${allOut.r.length} rows → all.json`);
}
