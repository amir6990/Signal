// Which companies have called a shareholders' assembly (docs/LOCK_RISK.md): the exchange closes a symbol one working day before it, so a share on a buy
// list with an open invitation will be locked soon. The letters come from BrsApi's Codal list (scripts/codal/list.mjs says why) and stay in the draft
// release codal-private: symbol, kind, time and tracing number only. Nothing of them or of the key is printed.
//   BRSAPI_KEY=... node meetings.mjs history <out.json.gz> <from yyyy-mm-dd (Jalali)> [most pages] [title 1-3] [its first page]     once: every such letter since then; with a title, that one only, added to the file
//   node meetings.mjs merge <codal-meetings.json.gz> <codal-list.json.gz>                              every hour: the letters of the last ten days, no request
//   node meetings.mjs flags <codal-meetings.json.gz> <meet.json>                                       the page's flag per symbol: which assembly is still ahead, and since when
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
  else if (cmd === 'flags') { const o = flags(load(a).r); let p = {}; try { p = JSON.parse(fs.readFileSync(b, 'utf8')); } catch { /* first run */ } const same = JSON.stringify(p.o) === JSON.stringify(o); if (!same) fs.writeFileSync(b, JSON.stringify({ v: 1, at: new Date().toISOString().slice(0, 16) + 'Z', o })); console.log('flags', Object.keys(o).length, same ? 'unchanged' : 'written'); }
  else { console.error('usage: meetings.mjs history <out> <from> [pages] | merge <store> <list> | flags <store> <meet.json>'); process.exit(2); }
}
