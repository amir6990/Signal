// The list of Codal letters for Altis, taken from BrsApi (since 2026-12-27).
//
// Why (Amir: «این محدودیت ها را هر جور که میشه باید رفع کنی. چه با کد brspi که داده بودم یا هر روش دیگر»): Codal answers only inside Iran and
// refuses an address that asks too often. On 2026-12-27 his computer spent 17 of its last 20 requests on the list of the whole market (19 pages of
// letters a day, read again after every hour the PC was off) and read 2 statements. BrsApi's Codal service gives that list, and the link of
// every letter, to a job on GitHub. With it the computer asks Codal for statement pages only.
//
// What BrsApi does NOT give is the figures of a statement: EPS still comes from Codal's own page, read on his computer.
//
// Its rules forbid passing its service on to others, and this repository is public. So the list is kept in a DRAFT release (codal-private,
// scripts/market/store.sh), which only an account with write access can see; Altis downloads it with the GitHub token saved on his computer.
// No row, link or key is printed here or written to the repository.
//
// First run: every income statement since about six months ago (some 440 pages) and every letter of the last ten days (some 190 pages).
// Later runs: the newest pages until the letters of the last run are met (1 to 4 pages an hour). A failed run leaves the old file as it is.
// Usage: BRSAPI_KEY=... node scripts/codal/list.mjs <codal-list.json.gz>       reads the file if it is there, writes the new one in its place
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.Hub = globalThis.Hub || {}; const codal = require(path.join(ROOT, 'market-desktop/vendor/codal.js')), { jms } = require(path.join(ROOT, 'market-desktop/codalread.js'));
const API = 'https://api.brsapi.ir/Codal/v2/Announcement.php', DAY = 864e5, H = 36e5;
export const CFG = { days: 10, back: 190, keepStat: 4, overlap: 3 * H, full: 8 * DAY, gap: 350, maxPages: 900 };
const STAT = 'صورت‌های مالی', digits = (v) => String(v == null ? '' : v).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));

export const jalali = (ms, sep = '-') => { const p = {}; new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
  return [parseInt(p.year, 10), String(p.month).padStart(2, '0'), String(p.day).padStart(2, '0')].join(sep); };

/* one BrsApi row → [symbol, title, code, 'yyyy/mm/dd hh:mm:ss', tracing number, link], or null: no symbol, no Codal link, or a letter about a
 * subsidiary, which Codal's own search leaves out too (Childs=false): its figures are not the parent's */
export function rowOf(x) {
  const s = String((x && x.l18) || '').trim(), title = String((x && x.title) || '').trim(), link = String((x && x.link) || '').replace(/^http:/, 'https:').replace('://www.codal.ir', '://codal.ir');
  const at = (digits(x && (x.date_publish || x.date_send)) + ' ' + (digits(x && (x.time_publish || x.time_send)) || '00:00:00')).replace(/-/g, '/');
  if (!s || !title || !/^https:\/\/codal\.ir\//.test(link) || !jms(at)) return null;
  if (/\(\s*شرکت/.test(title) || (/صورت.{0,6}مالی/.test(title) && /شرکت/.test(title))) return null;
  return [s, title, String(x.code || ''), at, Number(x.tracing_no) || String(x.tracing_no || ''), link];
}
const asLetter = (r) => ({ title: r[1], code: r[2], t: r[3], tn: r[4], url: r[5] });

/* rows of any age → the file's rows: every letter of the last CFG.days, and of each company the newest statements; newest first */
export function pack(rows, now, cfg = CFG) {
  const by = new Map(), seen = new Set(), from = now - cfg.days * DAY, out = [];
  for (const r of rows) { if (!r || seen.has(String(r[4]))) continue; seen.add(String(r[4])); const k = codal._norm(r[0]); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  for (const L of by.values()) { const keep = new Set(codal._statements(L.map(asLetter)).slice(0, cfg.keepStat).map((l) => String(l.tn))); for (const r of L) if (keep.has(String(r[4])) || jms(r[3]) >= from) out.push(r); }
  return out.sort((a, b) => (a[3] < b[3] ? 1 : a[3] > b[3] ? -1 : 0));
}

/* read(params) → {rows: [BrsApi rows], pages}. Returns the new file, or throws: a list with a hole in it is never written */
export async function build(old, read, now, cfg = CFG) {
  const ok = old && old.v === 1 && Array.isArray(old.r) && old.at > 0 && now - old.at < cfg.full, got = []; let pages = 0;
  async function walk(q, until) {
    for (let p = 1, m = 1; p <= m; p++) {
      if (++pages > cfg.maxPages) throw new Error('more than ' + cfg.maxPages + ' pages');
      const a = await read(Object.assign({}, q, { page: p })); m = Math.max(1, a.pages || 1); const R = a.rows || []; if (!R.length) { if (p === 1 || p < m) throw new Error('an empty page inside the list'); break; }
      let last = Infinity; R.forEach((x) => { const t = jms(digits(x.date_publish || x.date_send).replace(/-/g, '/') + ' ' + digits(x.time_publish || x.time_send)); if (t) last = Math.min(last, t); const r = rowOf(x); if (r) got.push(r); });
      if (until && last < until) return;
    }
  }
  if (ok) await walk({}, old.at - cfg.overlap);
  else { await walk({ title: STAT, date_start: jalali(now - cfg.back * DAY) }); await walk({ date_start: jalali(now - cfg.days * DAY) }); }
  const r = pack(got.concat(ok ? old.r : []), now, cfg), first = Math.max(ok ? old.from : 0, now - cfg.days * DAY);
  // «from»: every letter published after it is in the file. «at»: up to when the list was read
  return { f: { v: 1, at: now, from: first, r }, info: { mode: ok ? 'newest' : 'full', pages, read: got.length, kept: r.length, companies: new Set(r.map((x) => codal._norm(x[0]))).size, withStatement: new Set(r.filter((x) => codal._statements([asLetter(x)]).length).map((x) => codal._norm(x[0]))).size } };
}

export function reader(key, cfg = CFG, f = fetch) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  return async (q) => {
    const u = new URL(API); u.searchParams.set('key', key); for (const k in q) u.searchParams.set(k, q[k]);
    for (let i = 0; ; i++) {
      await wait(i ? 5000 * i : cfg.gap); let why;
      try {
        const r = await f(u, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', accept: 'application/json' }, signal: AbortSignal.timeout(40e3) }), j = await r.json().catch(() => null);
        if (r.status === 200 && j && Array.isArray(j.data)) return { rows: j.data, pages: Number(j.count_page) || 1 };
        why = 'HTTP ' + r.status + (j && j.message_error ? ': ' + String(j.message_error).slice(0, 160) : ''); if (r.status === 401 || r.status === 403) i = 9;
      } catch (e) { why = e.name || 'no answer'; }
      if (i >= 3) throw new Error('BrsApi: ' + why.split(key).join('***'));       // the address holds the key: only the kind of error is ever said
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2], key = process.env.BRSAPI_KEY || ''; if (!file || !key) { console.error('usage: BRSAPI_KEY=... list.mjs <codal-list.json.gz>'); process.exit(2); }
  let old = null; try { old = JSON.parse(zlib.gunzipSync(fs.readFileSync(file))); } catch { /* first run */ }
  try { const { f, info } = await build(old, reader(key), Date.now()); fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(f), { level: 9 })); console.log(JSON.stringify(Object.assign(info, { bytes: fs.statSync(file).size }))); }
  catch (e) { console.error('::error::' + String(e.message || e)); process.exit(1); }
}
