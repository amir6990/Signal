#!/usr/bin/env node
/* =====================================================================
 * MARKET DASHBOARD FILE — hub/data/marketdash.json, read by the iPhone app's «داشبورد بازار» page (hub/m/, #/market).
 *
 * A picture of the whole Tehran market for one session, built only from the published stock snapshots
 * (hub/data/stocks*.json, the same base + tail merge as pack.mjs). Nothing here is a model output, a signal or an order:
 * prices, traded values and individual/institutional flows, counted and ranked.
 *
 *   idx      headline indices: value, change, 1 week / 1 month / 3 months / since 1 Farvardin, 60-session line
 *   breadth  shares up / down / unchanged, estimated buy and sell queues, share of names above their 20 and 50 session averages,
 *            and the same counts for the last 20 sessions
 *   money    shares: traded value, volume, trades, individual buy and sell value, net individual money, per-capita buy and sell,
 *            individual buying power; funds by type (fixed income, gold, equity …) with their net individual money; 20-session history
 *   sectors  each industry: members, up / down, median day change, median one-month change, traded value, net individual money
 *   top      ranked lists (day and month return, individual inflow and outflow, value, trades, buying power, queues)
 *   notes    what is estimated or missing, in plain words
 *
 * Definitions (the page repeats them):
 *   day change   last traded price against the previous session's close (yclose, already adjusted by TSETMC for capital
 *                increases and dividends). Breadth counts use it too.
 *   month change 20 sessions chained as close / yclose, so a capital increase or a dividend does not read as a fall.
 *   flow value   TSETMC reports flows as volumes; value = volume × closing price, the usual market convention.
 *   queues       estimated from the first row of the order book in the snapshot: no seller and the best bid at the day's
 *                high and at least 2% above yesterday = buy queue; the mirror image = sell queue. The exact daily price limit
 *                is not in the published data.
 *
 *   node scripts/mobile/marketdash.mjs [--data hub/data] [--out hub/data/marketdash.json]
 * ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DATA = opt('--data', 'hub/data'), OUT = opt('--out', path.join(DATA, 'marketdash.json'));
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

// headline indices shown as cards, in this order (TSETMC instrument codes)
const HEAD = [
  ['32097828799138957', 'شاخص کل'], ['67130298613737946', 'شاخص کل هم‌وزن'], ['43685683301327984', 'شاخص کل فرابورس'],
  ['46342955726788357', 'شاخص ۵۰ شرکت فعال'], ['10523825119011581', 'شاخص ۳۰ شرکت بزرگ'], ['8384385859414435', 'شاخص قیمت هم‌وزن'],
  ['49579049405614711', 'شاخص آزاد شناور'], ['62752761908615603', 'شاخص بازار اول'], ['71704845530629737', 'شاخص بازار دوم'], ['43754960038275285', 'شاخص صنعت']
];
const FT = { fixed: 'درآمد ثابت', equity: 'سهامی', gold: 'طلا', silver: 'نقره', commodity: 'کالایی', lev: 'اهرمی', mixed: 'مختلط', sector: 'بخشی', index: 'شاخصی', other: 'سایر' };

// one share's numbers for session D (null when it did not trade on D or the row looks broken)
function dayRow(s, D) {
  const r = s.px.get(D); if (!r) return null;
  const p = r.last > 0 ? r.last : r.close, yc = r.yclose;
  if (!(p > 1) || !(yc > 1)) return null;
  const chg = p / yc - 1; if (Math.abs(chg) > 0.35) return null;             // a block or opening trade far off the board: not a day move
  return { r, p, yc, chg, cchg: r.close > 0 ? r.close / yc - 1 : chg };
}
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

export function build() {
  const base = shards('stocks-base'), tail = shards('stocks');
  if (!tail.head) throw new Error('hub/data/stocks.json missing');
  const all = { _ext: {} };
  merge(all, base.parts); merge(all, tail.parts);
  const S = tail.head.stores[STORE], meta = S.meta || {}, ses = meta.session || {}, watch = S.watch || [], bl = S.bl || {};
  const ext = all._ext; delete all._ext;

  // the session calendar: the total index's dates
  const tot = ext['32097828799138957'];
  if (!tot || tot.size < 70) throw new Error('total index history too short');
  const cal = [...tot.keys()].sort((a, b) => a - b);
  const D = cal[cal.length - 1];
  const at = (k) => cal[cal.length - 1 - k];                          // k sessions before D
  const last20 = cal.slice(-20), last50 = cal.slice(-50), hist20 = cal.slice(-20);

  const W = new Map(watch.filter((w) => w && w.symbol).map((w) => [w.symbol, w]));
  const shares = [], funds = [];
  for (const [sym, w] of W) { const s = all[sym]; if (!s) continue; (w.ftype || w.cs === '68' ? funds : shares).push({ sym, w, s }); }

  // ---------- indices ----------
  const jy = g2j(D)[0];
  const idx = [], fixedIdx = [];
  for (const [code, name] of HEAD) {
    const m = fixScale(ext[code]); if (!m || !m.size) continue;
    const ds = [...m.keys()].sort((a, b) => a - b), dl = ds[ds.length - 1], l = m.get(dl), p = ds.length > 1 ? m.get(ds[ds.length - 2]) : null;
    const back = (k) => { const d = ds[ds.length - 1 - k]; return d ? m.get(d).close : null; };
    const ys = ds.find((d) => g2j(d)[0] === jy), y0 = ys ? (ds.indexOf(ys) > 0 ? m.get(ds[ds.indexOf(ys) - 1]).close : m.get(ys).close) : null;
    const ch = (b) => b ? r4(l.close / b - 1) : null;
    if (m.fixed) fixedIdx.push(name + ' (' + m.fixed + ' روز)');
    idx.push({ id: code, name, val: l.close, date: dl, live: l.live ? 1 : 0, chg: p ? Math.round((l.close - p.close) * 10) / 10 : null, chgP: p ? ch(p.close) : null,
      w1: ch(back(5)), m1: ch(back(20)), m3: ch(back(60)), ytd: ch(y0), hi: l.high || null, lo: l.low || null, spark: ds.slice(-60).map((d) => m.get(d).close) });
  }

  // ---------- shares: today, month, averages ----------
  const rows = [];
  for (const x of shares) {
    const t = dayRow(x.s, D); if (!t) continue;
    const ct = x.s.ct.get(D) || null;
    const m1 = chain(x.s, last20), a20 = avgClose(x.s, last20), a50 = avgClose(x.s, last50);
    const ob = bl.by && bl.by[x.sym], b0 = ob && ob[0];
    let q = 0;
    if (b0 && bl.date === D) {
      const [bp, bq, ap, aq] = b0;
      if (bp > 0 && bq > 0 && !(aq > 0) && bp >= (t.r.high || bp) && bp >= t.yc * 1.02) q = 1;
      else if (ap > 0 && aq > 0 && !(bq > 0) && ap <= (t.r.low || ap) && ap <= t.yc * 0.98) q = -1;
    }
    const qv = q === 1 ? b0[0] * b0[1] : q === -1 ? b0[2] * b0[3] : 0;
    const ok = ct && ct.buyIc >= 20 && ct.sellIc >= 20 && ct.sellI > 0;            // buying power needs a crowd on both sides
    rows.push({
      s: x.sym, n: x.w.name || '', cs: x.w.cs || '', ind: x.w.csName || x.w.sector || 'سایر', mk: x.w.market || '',
      p: t.p, c: r4(t.chg), cc: r4(t.cchg), v: t.r.val || 0, vol: t.r.vol || 0, tr: t.r.trades || 0, live: t.r.live ? 1 : 0,
      m1: r4(m1), ma20: a20 ? (t.p > a20 ? 1 : 0) : null, ma50: a50 ? (t.p > a50 ? 1 : 0) : null,
      bi: ct ? ct.buyI || 0 : null, si: ct ? ct.sellI || 0 : null, bic: ct ? ct.buyIc || 0 : null, sic: ct ? ct.sellIc || 0 : null,
      net: ct ? (ct.buyI || 0) - (ct.sellI || 0) : null, pw: ok ? r4((ct.buyI / ct.buyIc) / (ct.sellI / ct.sellIc)) : null,
      pcb: ok ? Math.round(ct.buyI / ct.buyIc) : null, q, qv
    });
  }
  if (rows.length < 100) throw new Error('only ' + rows.length + ' shares traded on ' + D);

  // ---------- breadth ----------
  const EPS = 0.0005;
  const up = rows.filter((r) => r.c > EPS).length, down = rows.filter((r) => r.c < -EPS).length;
  const with20 = rows.filter((r) => r.ma20 != null), with50 = rows.filter((r) => r.ma50 != null);
  const bhist = hist20.map((d) => {
    let u = 0, dn = 0, n = 0;
    for (const x of shares) { const t = dayRow(x.s, d); if (!t) continue; n++; if (t.chg > EPS) u++; else if (t.chg < -EPS) dn++; }
    return [d, u, dn, n];
  });
  const breadth = { n: rows.length, up, down, flat: rows.length - up - down, bq: rows.filter((r) => r.q === 1).length, sq: rows.filter((r) => r.q === -1).length,
    bqv: sum(rows.filter((r) => r.q === 1).map((r) => r.qv)), sqv: sum(rows.filter((r) => r.q === -1).map((r) => r.qv)),
    obAt: bl.date === D ? bl.time || null : null, obN: bl.date === D ? Object.keys(bl.by || {}).length : 0,
    ma20: with20.length ? r4(with20.filter((r) => r.ma20).length / with20.length) : null, ma20n: with20.length,
    ma50: with50.length ? r4(with50.filter((r) => r.ma50).length / with50.length) : null, ma50n: with50.length, hist: bhist };

  // ---------- money ----------
  const fl = rows.filter((r) => r.bi != null);
  const bI = sum(fl.map((r) => r.bi)), sI = sum(fl.map((r) => r.si)), bc = sum(fl.map((r) => r.bic)), sc = sum(fl.map((r) => r.sic));
  const shareMoney = { n: rows.length, nFlow: fl.length, val: sum(rows.map((r) => r.v)), vol: sum(rows.map((r) => r.vol)), tr: sum(rows.map((r) => r.tr)),
    bi: bI, si: sI, net: bI - sI, bic: bc, sic: sc, pcb: bc ? Math.round(bI / bc) : null, pcs: sc ? Math.round(sI / sc) : null,
    pw: bc && sc && sI ? r4((bI / bc) / (sI / sc)) : null };
  const fType = {}; let fN = 0;
  for (const x of funds) {
    const t = dayRow(x.s, D); if (!t) continue; fN++;
    const ct = x.s.ct.get(D), k = FT[x.w.ftype] ? x.w.ftype : 'other';
    const o = (fType[k] ||= { t: k, name: FT[k], n: 0, val: 0, net: 0, nFlow: 0 });
    o.n++; o.val += t.r.val || 0; if (ct) { o.net += (ct.buyI || 0) - (ct.sellI || 0); o.nFlow++; }
  }
  const fundList = Object.values(fType).sort((a, b) => b.val - a.val);
  // 20-session history of shares' value and net individual money, and funds' net individual money by type
  const mhist = hist20.map((d) => {
    let v = 0, net = 0, nf = 0; const ff = {};
    for (const x of shares) { const t = dayRow(x.s, d); if (!t) continue; v += t.r.val || 0; const ct = x.s.ct.get(d); if (ct) { net += (ct.buyI || 0) - (ct.sellI || 0); nf++; } }
    for (const x of funds) { const ct = x.s.ct.get(d); if (!ct || !x.s.px.get(d)) continue; const k = FT[x.w.ftype] ? x.w.ftype : 'other'; ff[k] = (ff[k] || 0) + (ct.buyI || 0) - (ct.sellI || 0); }
    return [d, v, net, nf, ff.fixed || 0, (ff.gold || 0) + (ff.silver || 0), (ff.equity || 0) + (ff.lev || 0) + (ff.index || 0) + (ff.sector || 0) + (ff.mixed || 0)];
  });

  // ---------- sectors ----------
  const secMap = new Map();
  for (const r of rows) { const o = secMap.get(r.ind) || { name: r.ind, cs: r.cs, rows: [] }; o.rows.push(r); secMap.set(r.ind, o); }
  const sectors = [...secMap.values()].filter((o) => o.rows.length >= 2).map((o) => {
    const R = o.rows, best = (k, dir) => R.filter((r) => r[k] != null).sort((a, b) => dir * (b[k] - a[k]))[0];
    const bd = best('c', 1), bm = best('m1', 1);
    return { name: o.name, cs: o.cs, n: R.length, up: R.filter((r) => r.c > EPS).length, down: R.filter((r) => r.c < -EPS).length,
      med: r4(median(R.map((r) => r.c))), m1: r4(median(R.map((r) => r.m1))), val: sum(R.map((r) => r.v)), net: sum(R.map((r) => r.net || 0)),
      bd: bd ? [bd.s, bd.c] : null, bm: bm ? [bm.s, bm.m1] : null };
  }).sort((a, b) => b.val - a.val);

  // ---------- ranked lists ----------
  const pick = (r) => ({ s: r.s, n: r.n, ind: r.ind, p: r.p, c: r.c, m1: r.m1, v: r.v, tr: r.tr, net: r.net, pw: r.pw, qv: r.qv });
  const top = (f, k, dir, n = 15) => rows.filter(f).sort((a, b) => dir * (b[k] - a[k])).slice(0, n).map(pick);
  const liq = (r) => r.v >= 1e9;                                                       // at least 100 million toman traded: one tiny trade is not a move
  const lists = {
    up: top((r) => r.c != null && liq(r), 'c', 1), down: top((r) => r.c != null && liq(r), 'c', -1),
    mUp: top((r) => r.m1 != null, 'm1', 1), mDown: top((r) => r.m1 != null, 'm1', -1),
    inflow: top((r) => r.net != null && r.net > 0, 'net', 1), outflow: top((r) => r.net != null && r.net < 0, 'net', -1),
    val: top(() => true, 'v', 1), trades: top(() => true, 'tr', 1),
    power: top((r) => r.pw != null && r.v >= 1e10 && r.q === 0, 'pw', 1),             // buying power where at least 1 billion toman traded, queues left out (one side is empty there)
    bq: top((r) => r.q === 1, 'qv', 1), sq: top((r) => r.q === -1, 'qv', 1)
  };

  // 30 closing prices for every symbol in a list, so a tapped row can show its line
  const sp = {}, cal30 = cal.slice(-30);
  for (const L of Object.values(lists)) for (const r of L) if (!sp[r.s]) { const s = all[r.s]; const c = cal30.map((d) => { const x = s && s.px.get(d); return x && x.close > 1 ? x.close : null; }); if (c.filter((v) => v != null).length >= 5) sp[r.s] = c; }

  // ---------- notes ----------
  const notes = [];
  const nL = rows.filter((r) => r.live).length;
  if (ses.open) notes.push(`بازار در لحظهٔ این عکس باز بود (${ses.time || '—'})؛ عددها تا آن لحظه است و پایانی روز نیست.`);
  notes.push('ارزش ورود و خروج پول حقیقی از حجم معاملات حقیقی ضرب در قیمت پایانی به دست آمده است؛ همان روش معمول بازار.');
  if (breadth.obN) notes.push(`صف خرید و فروش از ردیف اول دفتر سفارش ${breadth.obN.toLocaleString('en')} نماد در ساعت ${breadth.obAt} تخمین زده شده است؛ سقف و کف دقیق قیمت مجاز روز در دادهٔ منتشرشده نیست.`);
  else notes.push('دفتر سفارش این جلسه در دادهٔ منتشرشده نیست؛ صف‌ها شمرده نشده‌اند.');
  if (fixedIdx.length) notes.push('در سابقهٔ ' + fixedIdx.join('، ') + ' عددهایی ده برابر کوچک‌تر از مقدار واقعی ثبت شده بود که هنگام ساخت این صفحه به مقیاس درست برگردانده شد.');
  if (!fundList.some((f) => f.t === 'gold')) notes.push('صندوق‌های طلا و نقره در بورس کالا معامله می‌شوند و دادهٔ امروزشان هنوز در فایل منتشرشده نیست؛ در بخش صندوق‌ها نیامده‌اند.');
  notes.push('ارزش کل بازار (ارزش روز شرکت‌ها) در دادهٔ منتشرشده نیست و نشان داده نمی‌شود.');
  const unTraded = shares.length - rows.length; if (unTraded > 0) notes.push(`${unTraded.toLocaleString('en')} سهم در این جلسه معامله نشده یا داده‌اش نرسیده و در شمارش‌ها نیامده است.`);

  return {
    version: 1, builtAt: new Date().toISOString(),
    asOf: { date: D, jdate: jstr(D), time: ses.date === D ? ses.time || null : null, open: ses.date === D ? !!ses.open : false, src: meta.source || 'TSETMC', published: tail.head.publishedAt || null },
    coverage: { shares: shares.length, traded: rows.length, live: nL, funds: funds.length, fundsTraded: fN },
    idx, breadth, money: { shares: shareMoney, funds: fundList, hist: mhist }, sectors, top: lists, sp, notes
  };
}

if (process.argv[1] && process.argv[1].endsWith('marketdash.mjs')) {
  let out;
  try { out = build(); } catch (e) { console.error('market dashboard not built: ' + (e.message || e) + ' (the previous file is kept)'); process.exit(0); }
  const s = JSON.stringify(out);
  fs.writeFileSync(OUT, s);
  console.log(`market dashboard: session ${out.asOf.date} ${out.asOf.time || ''}, ${out.coverage.traded} shares, ${out.idx.length} indices, ${out.sectors.length} sectors, ${(s.length / 1024).toFixed(0)} KB → ${OUT}`);
}
