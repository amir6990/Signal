// Which companies have called a shareholders' assembly (docs/LOCK_RISK.md): the exchange closes a symbol one working day before it, so a share on a buy
// list with an open invitation will be locked soon. The letters come from BrsApi's Codal list (scripts/codal/list.mjs says why) and stay in the draft
// release codal-private: symbol, kind, time and tracing number only. Nothing of them or of the key is printed.
//   BRSAPI_KEY=... node meetings.mjs history <out.json.gz> <from yyyy-mm-dd (Jalali)> [most pages]     once: every such letter since then
//   node meetings.mjs merge <codal-meetings.json.gz> <codal-list.json.gz>                              every hour: the letters of the last ten days, no request
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { reader } from './list.mjs';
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
const load = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), save = (f, r) => fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ v: 1, at: Date.now(), r }), { level: 9 }));
async function history(out, from, most = 1800) {
  const read = reader(process.env.BRSAPI_KEY, { gap: 250 }), all = []; let used = 0;
  for (const title of TITLES) {
    let m = 1, p = 1; for (; p <= m && used < most; p++) { const a = await read({ title, date_start: from, page: p }); used++; m = a.pages; for (const x of a.rows) { const k = kindOf(x.title); if (k && x.l18) all.push([norm(x.l18), k, (lat(x.date_publish || x.date_send) + ' ' + (lat(x.time_publish || x.time_send) || '00:00:00')).replace(/-/g, '/'), String(x.tracing_no || '')]); } }
    const c = {}; all.forEach((r) => { c[r[1]] = (c[r[1]] || 0) + 1; }); console.log(TITLES.indexOf(title) + 1, 'pages', p - 1, 'of', m, 'requests', used, JSON.stringify(c)); save(out, pack(all));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , cmd, a, b, c] = process.argv;
  if (cmd === 'history') history(a, b, Number(c) || undefined).catch((e) => { console.error('::error::' + String(e.message || e)); process.exit(1); });
  else if (cmd === 'merge') { let old = []; try { old = load(a).r; } catch { /* first run */ } const r = pack(old.concat(fromList(load(b)))); save(a, r); console.log('assembly letters', r.length, 'new', r.length - old.length); }
  else { console.error('usage: meetings.mjs history <out> <from> [pages] | merge <store> <list>'); process.exit(2); }
}
