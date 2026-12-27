// branch-only: what BrsApi's Codal service answers a runner. Prints counts and field names only, never the key or a row.
import fs from 'node:fs'; import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
globalThis.Hub = { data: {}, util: { store: { get: (k, d) => d, set() {} } } }; const codal = require('../../market-desktop/vendor/codal.js');
const KEY = process.env.BRSAPI_KEY; if (!KEY) { console.log('no key'); process.exit(1); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let n = 0;
async function q(p) { n++; await wait(700); const u = new URL('https://api.brsapi.ir/Codal/v2/Announcement.php'); u.searchParams.set('key', KEY); for (const k in p) u.searchParams.set(k, p[k]);
  try { const r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(40000) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, len: t.length }; }
  catch (e) { return { s: 0, err: e.name }; } }
const show = (l, a) => console.log(l, a.s, a.err || '', a.j ? JSON.stringify({ ok: a.j.successful, st: a.j.status, msg: String(a.j.message_error || '').replaceAll(KEY, '***'), n: a.j.count_announcement, pages: a.j.count_page }) : 'len ' + a.len);
let a = await q({ page: 1 }); show('all', a);
if (a.j) { const c = a.j.account || {}; console.log('account', JSON.stringify({ type: c.type, exp: c.exp, day: [c.usage_today, c.usage_today_limit], five: [c.usage_5min, c.usage_5min_limit] })); console.log('fields', Object.keys((a.j.data || [])[0] || {}).join()); console.log('newest', a.j.data?.[0]?.date_publish, a.j.data?.[0]?.time_publish, 'now', new Date().toISOString()); }
if (a.s !== 200) process.exit(0);
for (const d of ['1405-10-05', '1405-10-06', '1405-09-20', '1405-07-30']) show('day ' + d, await q({ date_start: d, date_end: d }));
let best = null;
for (const [k, t] of Object.entries({ zwnj: 'صورت‌های مالی', space: 'صورت های مالی', joined: 'صورتهای مالی', interim: 'میاندوره', year: 'صورت‌های مالی  سال مالی', audit: 'حسابرسی' })) { const r = await q({ title: t, date_start: '1405-04-01' }); show('title ' + k, r); }
// the statements themselves, newest first
const rows = []; for (const t of ['صورت‌های مالی']) for (let p = 1, m = 1; p <= m && p <= 400; p++) { const r = await q({ title: t, date_start: '1405-04-01', page: p }); if (r.s !== 200 || !r.j) { show('page ' + p, r); if (r.s === 429 || r.s === 402) break; continue; } m = r.j.count_page; rows.push(...(r.j.data || [])); if (p % 50 === 0) console.log('page', p, 'of', m); }
console.log('rows', rows.length, 'requests', n);
const K = codal._norm, j = JSON.parse(fs.readFileSync('market/data/all.json')), iS = j.k.indexOf('s'), iI = j.k.indexOf('ind'), iM = j.k.indexOf('mcap');
const U = j.r.filter((r) => !/صندوق/.test(String(r[iI] || ''))).sort((x, y) => (+y[iM] || 0) - (+x[iM] || 0)).map((r) => String(r[iS]).trim());
const by = {}; rows.forEach((x) => { (by[K(x.l18 || '')] = by[K(x.l18 || '')] || []).push({ title: x.title, t: (String(x.date_publish || x.date_send) + ' ' + (x.time_publish || x.time_send)).replace(/-/g, '/'), url: x.link, code: x.code, tn: x.tracing_no }); });
const S = Object.values(JSON.parse(fs.readFileSync('hub/data/codal.json')).stores)[0].data, have = {}; Object.keys(S).forEach((s) => { have[K(s)] = S[s]; });
let listed = 0, stat = 0, need = 0, newer = 0, sub = 0; const ends = {}, needAt = [];
U.forEach((s, i) => { const L = by[K(s)]; if (!L) return; listed++; const st = codal._statements(L); if (!st.length) return; stat++; const e = codal._endOf(st[0]); ends[e] = (ends[e] || 0) + 1; const h = have[K(s)]; if (!h || !h.eps) { need++; needAt.push(i); } else if (st[0].url !== h.eps.url && st[0].tn != 0) newer++; });
console.log(JSON.stringify({ universe: U.length, listed, withStatement: stat, needFirstPage: need, haveButOtherUrl: newer, firstOfNeed: needAt.slice(0, 10), needInTop200: needAt.filter((x) => x < 200).length, ends: Object.entries(ends).sort((x, y) => y[1] - x[1]).slice(0, 8) }));
const H = {}; rows.forEach((x) => { let u; try { u = new URL(x.link); } catch { H.bad = (H.bad || 0) + 1; return; } const k = u.hostname + u.pathname + ' let=' + u.searchParams.get('let') + ' ct=' + u.searchParams.get('ct') + (u.searchParams.get('LetterSerial') ? '' : ' NOSERIAL'); H[k] = (H[k] || 0) + 1; }); console.log(JSON.stringify(Object.entries(H).sort((x, y) => y[1] - x[1]).slice(0, 10)));
const codes = {}; rows.forEach((x) => { codes[x.code] = (codes[x.code] || 0) + 1; }); console.log('codes', JSON.stringify(codes)); console.log('subsidiary titles', rows.filter((x) => /شرکت/.test(x.title)).length, 'no symbol', rows.filter((x) => !x.l18).length);
let same = 0, diff = 0; Object.keys(have).forEach((k) => { const e = have[k].eps; if (!e || !by[k]) return; const m = by[k].find((x) => String(x.tn) === String((have[k].letters.find((l) => l.url === e.url) || {}).tn)); if (m) { const f = (u) => { try { return new URL(u).searchParams.get('LetterSerial'); } catch { return u; } }; f(m.url) === f(e.url) ? same++ : diff++; } }); console.log('same letter, same serial', same, 'other serial', diff);
