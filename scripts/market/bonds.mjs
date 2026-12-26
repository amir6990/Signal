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
// the arithmetic lives in market/bondcore.js, the same file the page uses when it reads TSETMC itself
const B = require('../../market/bondcore.js');

export const FACE = B.FACE;
export const isAkhza = B.isAkhza, maturity = B.maturity, ytm = B.ytm, simple = B.simple, kind = B.kind;
export function build(live, now) { return B.build(live, now, /^brsapi/.test(live.src || '') ? 'BrsApi · AllSymbols' : undefined); }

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
