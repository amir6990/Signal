#!/usr/bin/env node
/* =====================================================================
 * MARKET PLATFORM · BONDS — «اوراق و اخزا»: yields of the treasury bills and the fixed-income papers traded on the exchange.
 *
 * Input: the live read of scripts/market/live.mjs (/tmp/marketlive.json), its `fi` table: every fixed-income row of
 * TSETMC's market watch with its long name. Output: market/data/bonds.json.
 *
 * Treasury bills (اسناد خزانهٔ اسلامی, «اخزا») pay nothing until maturity, then 1,000,000 rial per paper. Their maturity is
 * written in the long name, last six digits YYMMDD Shamsi (e.g. «اسنادخزانه-م5بودجه02-050218» matures 1405/02/18).
 * From a price P and the days d from the session to maturity:
 *   yield to maturity (effective annual)  (1,000,000 / P) ^ (365 / d) − 1
 *   simple annual rate                    (1,000,000 / P − 1) × 365 / d
 * computed at the session's closing price, at the best ask (the price a buyer pays now) and at the best bid (what a seller
 * gets now). A bill whose maturity cannot be read from its name, or has passed, or whose price is not below the face value,
 * gets no yield: nothing is estimated.
 *
 * Papers with coupons (مرابحه, اجاره, صکوک, مشارکت, …) need their coupon rate and payment dates to give a yield; the market
 * watch does not publish them, so for these the file holds the market figures only (price, change, value, trades).
 *
 *   node scripts/market/bonds.mjs [--live /tmp/marketlive.json] [--out market/data/bonds.json]
 * ===================================================================== */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const J = require('../../market/jcal.js');

export const FACE = 1e6;
const fa2en = (s) => String(s == null ? '' : s).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
const norm = (s) => fa2en(s).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‍‎‏]/g, '');

export function isAkhza(sym, name) { const a = norm(sym), b = norm(name).replace(/\s+/g, ''); return /^اخزا/.test(a) || /اسنادخزانه/.test(b); }
// maturity of a treasury bill from its long name: the last group of six digits, YYMMDD in the 1400s
export function maturity(name) {
  const m = norm(name).match(/(\d{6})\D*$/); if (!m) return null;
  const y = 1400 + +m[1].slice(0, 2), mo = +m[1].slice(2, 4), d = +m[1].slice(4, 6);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || (mo > 6 && d > 30)) return null;
  const s = y + '/' + String(mo).padStart(2, '0') + '/' + String(d).padStart(2, '0');
  return J.jd(s) == null ? null : s;
}
export function ytm(p, days) { return p > 0 && p < FACE && days > 0 ? Math.pow(FACE / p, 365 / days) - 1 : null; }
export function simple(p, days) { return p > 0 && p < FACE && days > 0 ? (FACE / p - 1) * 365 / days : null; }
const r6 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 1e6) / 1e6);

const KINDS = [['مرابحه', /مرابح/], ['اجاره', /اجاره/], ['صکوک', /صکوک/], ['مشارکت', /مشارکت/], ['منفعت', /منفعت/], ['سلف', /سلف/], ['گام', /گام/], ['رهنی', /رهنی/], ['استصناع', /استصناع/]];
export function kind(sym, name) { const t = norm(sym) + ' ' + norm(name); for (const [k, re] of KINDS) if (re.test(t)) return k; return 'سایر'; }

export function build(live, now) {
  const fi = live && live.fi, ov = live && live.ov && live.ov[1];
  if (!fi || !Array.isArray(fi.r) || !Array.isArray(fi.k)) throw new Error('no fixed-income rows in the live read');
  const date = ov && ov.date; if (!(date > 20000000)) throw new Error('session date missing');
  const day = J.gd(date), jdate = J.toJ(day), K = fi.k, at = (r, k) => r[K.indexOf(k)];
  const akhza = [], other = [];
  for (const r of fi.r) {
    const sym = at(r, 'sym'), name = at(r, 'name');
    if (!sym) continue;
    const close = at(r, 'close'), last = at(r, 'last'), yc = at(r, 'yclose');
    const base = { ins: at(r, 'ins'), sym, name, close: close > 0 ? close : null, last: last > 0 ? last : null, chg: close > 0 && yc > 0 ? r6(close / yc - 1) : null,
      vol: at(r, 'vol') || 0, val: at(r, 'val') || 0, trades: at(r, 'trades') || 0, bp: at(r, 'bp') > 0 ? at(r, 'bp') : null, ap: at(r, 'ap') > 0 ? at(r, 'ap') : null };
    if (isAkhza(sym, name)) {
      const mat = maturity(name); if (!mat) continue;
      const days = J.jd(mat) - day; if (!(days > 0)) continue;
      const y = ytm(base.close, days); if (y == null) continue;
      akhza.push(Object.assign(base, { mat, days, ytm: r6(y), simple: r6(simple(base.close, days)), ytmAsk: r6(ytm(base.ap, days)), ytmBid: r6(ytm(base.bp, days)) }));
    } else if (base.close) {
      other.push(Object.assign(base, { kind: kind(sym, name) }));
    }
  }
  akhza.sort((a, b) => a.days - b.days || a.sym.localeCompare(b.sym));
  other.sort((a, b) => b.val - a.val || a.sym.localeCompare(b.sym));
  return { v: 1, builtAt: (now || new Date()).toISOString(), src: 'TSETMC · ClosingPrice/GetMarketWatch', session: { date, jdate, hEven: ov.hEven || null, state: ov.stateFa || '' },
    face: FACE, akhza, other };
}

if (process.argv[1] && process.argv[1].endsWith('bonds.mjs')) {
  const a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const IN = arg('--live', '/tmp/marketlive.json'), OUT = arg('--out', 'market/data/bonds.json');
  try {
    const out = build(JSON.parse(fs.readFileSync(IN, 'utf8')));
    if (!out.akhza.length && !out.other.length) throw new Error('no priced fixed-income row');
    let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
    if (prev) { const x = Object.assign({}, prev, { builtAt: '' }), y = Object.assign({}, out, { builtAt: '' }); if (JSON.stringify(x) === JSON.stringify(y)) { console.log('bonds.json unchanged'); process.exit(0); } }
    fs.writeFileSync(OUT, JSON.stringify(out));
    console.log(`bonds: session ${out.session.jdate}, ${out.akhza.length} treasury bills with a yield, ${out.other.length} other papers → ${OUT}`);
  } catch (e) { console.error('bonds not built: ' + (e.message || e)); }
}
