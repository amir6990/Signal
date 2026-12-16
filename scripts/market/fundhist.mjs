// دیده‌بان بازار · Codal history → point-in-time trailing EPS per company (market/data/fundhist.json).
//
// Input: one or more .ndjson.gz files that Market Watch writes with «بازخوانی صورت‌های مالی کدال › ذخیرهٔ فایل برای ارسال»
// (market-desktop/history.js): a first line describing the run, then one line per statement letter, each with the income
// statement page's rows as Codal wrote them. Several files (an early one and the final one) are merged; a letter is kept once.
//
// For every letter the trailing-twelve-month EPS is worked out AGAIN here, from the stored rows, with Finance Hub's own eps()
// (hub/js/core/codal.js, the same code the app ran): the rows are rebuilt into the page shape eps() reads. A fix to eps() is then
// applied to the whole history without reading Codal again. Where the app also wrote its result, the two are compared and the
// count of disagreements is reported (they should be 0 unless eps() changed).
//
// Output per company: the letters in publishing order, each {d: Gregorian publish date yyyymmdd, t: time, use: first Gregorian
// day the figure may be used (the next day: a letter published during or after a session is not known before it), end: period
// end (Jalali yyyymmdd), m: months, c: consolidated, ttm, cur}. Nothing is estimated: a letter whose EPS could not be read is
// left out of the series and counted, with eps()'s own reason, in the summary.
// Usage: node scripts/market/fundhist.mjs --in a.ndjson.gz [--in b.ndjson.gz] [--out market/data/fundhist.json]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const J = require(path.join(ROOT, 'market', 'jcal.js'));

// Finance Hub's Codal reader, loaded the way the browser loads it (only eps() is used; no network)
export function hubCodal() {
  const ctx = { console, URL };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'hub', 'js', 'core', 'codal.js'), 'utf8'), ctx);
  return ctx.Hub.codal;
}

const FD = '۰۱۲۳۴۵۶۷۸۹';
const digits = (s) => String(s == null ? '' : s).replace(/[۰-۹]/g, (c) => FD.indexOf(c));
const jslash = (k) => (k ? `${Math.floor(k / 1e4)}/${String(Math.floor(k / 100) % 100).padStart(2, '0')}/${String(k % 100).padStart(2, '0')}` : '');

// "1404/07/29 18:00:00" → {d: 20251021, t: '18:00', use: 20251022}
export function pubDate(pub) {
  const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/.exec(digits(pub));
  if (!m) return null;
  const jd = J.jd(`${m[1]}/${m[2]}/${m[3]}`); if (jd == null) return null;
  return { d: J.toG(jd), t: m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : null, use: J.toG(jd + 1) };
}

// the app's compact page → the page shape eps() reads
export function rebuild(p) {
  if (!p || !Array.isArray(p.rows)) return null;
  const tables = [];
  for (const [ti, row, label, vals] of p.rows) {
    const T = (tables[ti] ||= { cells: [] });
    if (label) T.cells.push({ rowSequence: row, columnSequence: 1, value: label });
    for (const [end, v, col] of vals || []) T.cells.push({ rowSequence: row, columnSequence: col || 2, value: v, periodEndToDate: jslash(end) });
  }
  return { period: p.period, periodEndToDate: jslash(p.end), yearEndToDate: jslash(p.yearEnd), isConsolidated: !!p.cons, isAudited: !!p.aud, title_Fa: p.title || '', sheets: [{ tables: tables.map((t) => t || { cells: [] }) }] };
}

export function readFiles(files) {
  const head = [], recs = new Map();
  for (const f of files) {
    const lines = zlib.gunzipSync(fs.readFileSync(f)).toString('utf8').split('\n');
    for (const [i, line] of lines.entries()) {
      if (!line.trim()) continue;
      let x; try { x = JSON.parse(line); } catch { continue; }
      if (i === 0 && x.kind === 'codal-history') { head.push(x); continue; }
      const k = String(x.tn ?? x.url);
      const cur = recs.get(k);
      if (!cur || (!cur.ok && x.ok)) recs.set(k, x);          // a later read that opened replaces one that did not
    }
  }
  return { head, recs: [...recs.values()] };
}

export function build(recs, codal) {
  const sum = { letters: recs.length, opened: 0, noPage: 0, eps: 0, epsMissing: 0, why: {}, appDisagree: 0, companies: 0 };
  const by = {};
  for (const r of recs) {
    if (!r.ok || !r.page) { sum.noPage++; continue; }
    sum.opened++;
    const e = codal.eps(rebuild(r.page), r.title);
    if (r.eps && e.ok && (r.eps.ttm !== e.ttm || r.eps.cur !== e.cur)) sum.appDisagree++;
    if (!e.ok) { sum.epsMissing++; sum.why[e.why] = (sum.why[e.why] || 0) + 1; continue; }
    const P = pubDate(r.pub); if (!P) { sum.epsMissing++; sum.why['تاریخ انتشار خوانده نشد'] = (sum.why['تاریخ انتشار خوانده نشد'] || 0) + 1; continue; }
    sum.eps++;
    (by[r.sym] ||= []).push({ d: P.d, t: P.t, use: P.use, end: r.page.end || r.end || null, m: e.months, c: !!e.cons, ttm: e.ttm, cur: e.cur, tn: r.tn ?? null });
  }
  for (const s of Object.keys(by)) by[s].sort((a, b) => a.d - b.d || String(a.t).localeCompare(String(b.t)));
  sum.companies = Object.keys(by).length;
  return { by, sum };
}

// what was known on Gregorian day D: the newest letter usable by D (separate statements preferred, as Finance Hub's P/E uses them)
export function knownOn(series, D, cons) {
  let best = null;
  for (const x of series || []) { if (x.use > D) break; if (cons != null && x.c !== cons) continue; if (!best || x.end >= best.end) best = x; }
  return best;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), ins = [];
  argv.forEach((a, i) => { if (a === '--in') ins.push(path.resolve(argv[i + 1])); });
  const oi = argv.indexOf('--out'), OUT = path.resolve(oi >= 0 ? argv[oi + 1] : path.join(ROOT, 'market', 'data', 'fundhist.json'));
  if (!ins.length) { console.error('usage: node scripts/market/fundhist.mjs --in file.ndjson.gz [--in …] [--out …]'); process.exit(2); }
  const { head, recs } = readFiles(ins);
  const { by, sum } = build(recs, hubCodal());
  fs.writeFileSync(OUT, JSON.stringify({ v: 1, at: new Date().toISOString(), runs: head.map((h) => ({ app: h.app, at: h.at, phase: h.status && h.status.phase, read: h.status && h.status.read, statements: h.status && h.status.statements })), sum, by }));
  console.log(JSON.stringify(sum, null, 1));
}
