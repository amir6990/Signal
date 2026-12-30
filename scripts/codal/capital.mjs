// The letters around a capital increase and the annual assembly (docs/ASSEMBLY_RUNUP.md), from BrsApi's Codal list: symbol, kind, time and tracing number only,
// kept in the draft release codal-private like the assembly letters (scripts/codal/meetings.mjs). Counts are printed, never a row.
//   BRSAPI_KEY=... node capital.mjs history <out.json.gz> <from yyyy-mm-dd (Jalali)> [most requests]
//   node capital.mjs merge <store.json.gz> <codal-list.json.gz>
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { reader } from './list.mjs'; import { pack } from './meetings.mjs';
const norm = (s) => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim(), lat = (v) => String(v == null ? '' : v).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
export const TITLES = ['پیشنهاد هیئت مدیره به مجمع عمومی فوق العاده در خصوص افزایش سرمایه', 'اظهارنظر حسابرس و بازرس قانونی نسبت به گزارش توجیهی', 'مدارک و مستندات درخواست افزایش سرمایه', 'آگهی ثبت افزایش سرمایه', 'دعوت به مجمع عمومی عادی سالیانه'];
/* p: the board proposes a capital increase · a: the auditor's opinion on it · m: the request for the permit · r: registered · y: invitation to the annual assembly;
 * the same letter in capitals when it corrects an earlier one. Anything else: null */
export function kindOf(title) {
  const t = norm(title).replace(/أ|إ/g, 'ا'), fix = /اصلاحیه/.test(t); if (/صندوق/.test(t) || /^لغو/.test(t) || /^افشای/.test(t)) return null;
  const k = /^پیشنهاد هیئت مدیره به مجمع عمومی فوق ?العاده در خصوص افزایش سرمایه/.test(t) ? 'p' : /^اظهارنظر حسابرس.*افزایش سرمایه/.test(t) ? 'a' : /^مدارک و مستندات درخواست افزایش سرمایه/.test(t) ? 'm' : /^آگهی ثبت افزایش سرمایه/.test(t) ? 'r' : /دعوت به مجمع عمومی عادی سالیانه/.test(t) ? 'y' : null;
  return k && (fix ? k.toUpperCase() : k);
}
const load = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), save = (f, r) => fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ v: 1, at: Date.now(), r }), { level: 9 }));
async function history(out, from, most = 1300) {
  const read = reader(process.env.BRSAPI_KEY, { gap: 250 }), all = []; let used = 0; const end = Date.now() + 75 * 6e4;
  for (const title of TITLES) {
    let m = 1, p = 1; for (; p <= m && used < most && Date.now() < end; p++) { const a = await read({ title, date_start: from, page: p }); used++; m = a.pages; for (const x of a.rows) { const k = kindOf(x.title); if (k && x.l18) all.push([norm(x.l18), k, (lat(x.date_publish || x.date_send) + ' ' + (lat(x.time_publish || x.time_send) || '00:00:00')).replace(/-/g, '/'), String(x.tracing_no || '')]); } }
    const c = {}; all.forEach((r) => { c[r[1]] = (c[r[1]] || 0) + 1; }); console.log(TITLES.indexOf(title) + 1, 'pages', p - 1, 'of', m, 'requests', used, JSON.stringify(c)); save(out, pack(all));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , cmd, a, b, c] = process.argv;
  if (cmd === 'history') history(a, b, Number(c) || undefined).catch((e) => { console.error('::error::' + String(e.message || e)); process.exit(1); });
  else if (cmd === 'merge') { let old = []; try { old = load(a).r; } catch { /* first run */ } const L = load(b), n = L.r.map((r) => { const k = kindOf(r[1]); return k ? [norm(r[0]), k, r[3], String(r[4])] : null; }).filter(Boolean), r = pack(old.concat(n)); save(a, r); console.log('capital letters', r.length, 'new', r.length - old.length); }
  else { console.error('usage: capital.mjs history <out> <from> [requests] | merge <store> <list>'); process.exit(2); }
}
