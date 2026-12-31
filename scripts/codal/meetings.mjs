// Which companies have called a shareholders' assembly (docs/LOCK_RISK.md): the exchange closes a symbol one working day before it, so a share on a buy
// list with an open invitation will be locked soon. The letters come from BrsApi's Codal list (scripts/codal/list.mjs says why) and stay in the draft
// release codal-private: symbol, kind, time and tracing number only. Nothing of them or of the key is printed.
//   BRSAPI_KEY=... node meetings.mjs history <out.json.gz> <from yyyy-mm-dd (Jalali)> [most pages] [title 1-3] [its first page]     once: every such letter since then; with a title, that one only, added to the file
//   node meetings.mjs merge <codal-meetings.json.gz> <codal-list.json.gz>                              every hour: the letters of the last ten days, no request
//   node meetings.mjs flags <codal-meetings.json.gz> <meet.json> [codal-list.json.gz]                  the page's flag per symbol: which assembly is still ahead, and since when;
//                                                                                                      with the list, also why each closed symbol of lock.json is closed (closed below)
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module'; import { reader } from './list.mjs';
const J = createRequire(import.meta.url)('../../market/jcal.js');
const norm = (s) => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim(), lat = (v) => String(v == null ? '' : v).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
export const TITLES = ['دعوت به مجمع عمومی', 'تصمیمات مجمع عمومی', 'آگهی ثبت افزایش سرمایه'];
/* the kind of a letter, or null. i: invitation, e: invitation to an extraordinary general assembly (capital, statutes), x: invitation withdrawn,
 * d: decisions published (the assembly has been held), r: capital increase registered */
export function kindOf(title) {
  const t = norm(title).replace(/أ|إ/g, 'ا'); if (/صندوق/.test(t)) return null;
  if (/دعوت به مجمع عمومی/.test(t)) return /^لغو/.test(t) ? 'x' : /مجمع عمومی فوق ?العاده/.test(t) ? 'e' : 'i';
  if (/تصمیمات مجمع عمومی/.test(t) && !/زمانبندی/.test(t)) return /ثبت تصمیمات/.test(t) ? null : 'd';
  if (/آگهی ثبت افزایش سرمایه/.test(t)) return 'r';
  return null;
}
export const pack = (rows) => { const seen = new Set(), o = []; for (const r of rows) { const k = r[3] + '|' + r[1]; if (!seen.has(k)) { seen.add(k); o.push(r); } } return o.sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)); };
export const fromList = (L) => (L && Array.isArray(L.r) ? L.r : []).map((r) => { const k = kindOf(r[1]); return k ? [norm(r[0]), k, r[3], String(r[4])] : null; }).filter(Boolean);
/* one flag per symbol, for the page: [i or e, day of the invitation] while an assembly is ahead (at most 45 days old, no decisions or withdrawal since: the rule that was
 * tested, desk/lockrisk.py meetings), or [w, day] when the decisions of an extraordinary assembly are out and no registration has followed within 120 days,
 * or [h, day] when the decisions of another assembly came out in the last ten days */
export function flags(rows, now = Date.now()) {
  const day = (s) => J.jd(String(s).slice(0, 10)), t = J.gd(Number(new Date(now + 210 * 6e4).toISOString().slice(0, 10).replace(/-/g, ''))), by = {}, o = {};
  rows.forEach((r) => { if (day(r[2]) != null) (by[norm(r[0])] = by[norm(r[0])] || []).push(r); });
  Object.keys(by).forEach((s) => { let op = null, w = null, h = null; by[s].sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)).forEach((r) => { const k = r[1]; if (k === 'i' || k === 'e') op = r; else if (k === 'x') op = null; else if (k === 'd') { w = op && op[1] === 'e' ? r : w; h = r; op = null; } else if (k === 'r') w = null; });
    if (op && t - day(op[2]) <= 45) o[s] = [op[1], op[2].slice(0, 10)]; else if (w && t - day(w[2]) <= 120) o[s] = ['w', w[2].slice(0, 10)]; else if (h && t - day(h[2]) <= 10) o[s] = ['h', h[2].slice(0, 10)]; });
  return o;
}
/* why a closed symbol is closed, from its letters (2026-12-30: the page said "closed for an assembly" of every closed symbol with an invitation out, so of a share
 * closed one day after the invitation, whose assembly is ten days away). One code per closed symbol of lock.json: [code, day of the letter, day of its last trade, late].
 *   s suspended · w, h held an assembly while closed (w: extraordinary, not registered yet) · r the capital increase is registered · q unclear or corrected important
 *   information (article 16 bis / 12 bis) · c conference after a rise of more than 50% or a fall of more than 30% · A, B important information, group A or B ·
 *   i, e closed for the assembly ahead: only when it can be the next day. A company must call it at least ten days before (Commercial Code, article 98), and of the closures since
 *   1400 whose next session came 10 to 44 days after the invitation 96% had their assembly while closed, of the earlier ones 37% (docs/LOCK_RISK.md).
 * late: 1 when the letter came after the first closed session, so that it does not say why the closure began (q, c, A, B only). The list of letters goes back ten days: an answer found
 * earlier for the same closure is kept (prev). */
export function haltKind(title) {
  const t = norm(title).replace(/أ|إ/g, 'ا');
  if (/^(تداوم )?تعلیق/.test(t)) return 's';
  if (/^توقف نماد معاملاتی/.test(t)) return 'q';
  if (/^ضرورت برگزاری کنفرانس/.test(t)) return 'c';
  const m = /^افشای اطلاعات بااهمیت.*گروه (الف|ب)/.exec(t); return m ? (m[1] === 'ب' ? 'B' : 'A') : null;
}
const gd = (n) => J.gd(Number(n)), nextSession = (d) => { let x = d + 1; while (x % 7 === 3 || x % 7 === 4) x++; return x; };   // Julian day numbers: 0 is a Monday, sessions are Saturday to Wednesday
export function closed(rows, letters, lock, prev = {}) {
  const day = (s) => J.jd(String(s).slice(0, 10)), out = {}, by = {}, put = (s, k, at) => { (by[norm(s)] = by[norm(s)] || []).push([k, String(at).slice(0, 16)]); };
  rows.forEach((r) => put(r[0], r[1], r[2])); letters.forEach((r) => { const k = haltKind(r[1]); if (k) put(r[0], k, r[3]); });
  Object.keys((lock && lock.last) || {}).forEach((sym) => {
    const n = lock.last[sym], L = gd(n), C = nextSession(L), E = (by[norm(sym)] || []).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)), p = prev[sym] && prev[sym][2] === n ? prev[sym] : null;
    const after = E.filter((e) => day(e[1]) > L || (day(e[1]) === L && e[1].slice(11) >= '09:00')); let op = null, opK = null, w = null, h = null, r = null, inf = null, s = null, late = 1;
    E.forEach((e) => { const k = e[0], a = after.includes(e); if (k === 'i' || k === 'e') { if (op == null || k !== opK || day(e[1]) - op > 45) { op = day(e[1]); opK = k; } } else if (k === 'x') op = null; else if (k === 'd') { if (a) { if (opK === 'e') w = w || e; else h = h || e; } op = null; } else if (k === 'r') { if (a) { r = e; w = null; } } });
    after.forEach((e) => { if (e[0] === 's') s = e; else if (/^[qcAB]$/.test(e[0])) inf = e; if (/^[qcAB]$/.test(e[0]) && day(e[1]) <= C) late = 0; });
    if (p && /^[qcAB]$/.test(p[0]) && !p[3]) late = 0;
    const last = [inf && [inf[0], inf[1]], h && ['h', h[1]]].filter(Boolean).sort((a, b) => (a[1] < b[1] ? 1 : -1))[0];
    const x = s ? ['s', s[1]] : r ? ['r', r[1]] : w ? ['w', w[1]] : p && /^[swr]$/.test(p[0]) ? [p[0], p[1]] : last || (op != null && L - op <= 45 && nextSession(C) - op >= 10 ? [opK, J.toJ(op)] : p ? [p[0], p[1]] : null);
    if (x) out[sym] = [x[0], x[1].slice(0, 10), n, /^[qcAB]$/.test(x[0]) ? late : 0];
  });
  return out;
}
const load = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), save = (f, r) => fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ v: 1, at: Date.now(), r }), { level: 9 }));
async function history(out, from, most = 1800, only = 0, first = 1, end = Date.now() + (Number(process.env.MINUTES) || 80) * 6e4) {
  const read = reader(process.env.BRSAPI_KEY, { gap: 250 }); let used = 0, all = []; if (only) { try { all = load(out).r; } catch { /* nothing yet */ } }   // newest first: what is read when the time is up is the latest part
  for (const title of TITLES) {
    if (only && TITLES[only - 1] !== title) continue;
    let p = only ? first : 1, m = p; for (; p <= m && used < most && Date.now() < end; p++) { const a = await read({ title, date_start: from, page: p }); used++; m = a.pages; for (const x of a.rows) { const k = kindOf(x.title); if (k && x.l18) all.push([norm(x.l18), k, (lat(x.date_publish || x.date_send) + ' ' + (lat(x.time_publish || x.time_send) || '00:00:00')).replace(/-/g, '/'), String(x.tracing_no || '')]); } }
    const c = {}; all.forEach((r) => { c[r[1]] = (c[r[1]] || 0) + 1; }); console.log(TITLES.indexOf(title) + 1, 'pages', p - 1, 'of', m, 'requests', used, JSON.stringify(c)); save(out, pack(all));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , cmd, a, b, c, d, e] = process.argv;
  if (cmd === 'history') history(a, b, Number(c) || undefined, Number(d) || 0, Number(e) || 1).catch((e) => { console.error('::error::' + String(e.message || e)); process.exit(1); });
  else if (cmd === 'merge') { let old = []; try { old = load(a).r; } catch { /* first run */ } const r = pack(old.concat(fromList(load(b)))); save(a, r); console.log('assembly letters', r.length, 'new', r.length - old.length); }
  else if (cmd === 'flags') {
    const M = load(a).r, o = flags(M); let p = {}, lock = null; try { p = JSON.parse(fs.readFileSync(b, 'utf8')); } catch { /* first run */ }
    try { lock = JSON.parse(fs.readFileSync(path.join(path.dirname(b), 'lock.json'), 'utf8')); } catch { /* no closed symbols known */ }
    const k = c && lock ? closed(M, load(c).r, lock, p.c || {}) : p.c || {}, n = { v: 1, at: new Date().toISOString().slice(0, 16) + 'Z', o, c: k, cOf: c && lock ? lock.asOf : p.cOf || null };
    const same = ['o', 'c', 'cOf'].every((x) => JSON.stringify(p[x]) === JSON.stringify(n[x])); if (!same) fs.writeFileSync(b, JSON.stringify(n)); console.log('flags', Object.keys(o).length, 'closed with a reason', Object.keys(k).length, 'of', lock ? Object.keys(lock.last).length : '?', same ? 'unchanged' : 'written');
  }
  else { console.error('usage: meetings.mjs history <out> <from> [pages] | merge <store> <list> | flags <store> <meet.json> [codal-list.json.gz]'); process.exit(2); }
}
