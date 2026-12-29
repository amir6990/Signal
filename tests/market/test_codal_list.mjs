// scripts/codal/list.mjs: the list of Codal letters from BrsApi, against a made-up service. No network, no real row. Usage: node tests/market/test_codal_list.mjs
import assert from 'node:assert'; import { build, pack, rowOf, jalali, reader, CFG } from '../../scripts/codal/list.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const DAY = 864e5, H = 36e5, now = Date.UTC(2026, 11, 27, 9), tod = (ms) => new Date(ms + 3.5 * H).toISOString().slice(11, 19);
ok(jalali(now) === '1405-10-06' && jalali(now - 10 * DAY, '/') === '1405/09/26', 'Jalali dates in Tehran time');

const L = []; let tn = 5000;
const add = (sym, title, ms, x) => { L.push(Object.assign({ tracing_no: tn++, l18: sym, title, code: 'ن-۱۰', date_publish: jalali(ms), time_publish: tod(ms), link: 'https://www.codal.ir/Reports/Decision.aspx?LetterSerial=q' + tn + '&rt=0&let=6&ct=0&ft=-1', _t: ms }, x)); };
for (let i = 0; i < 130; i++) { const s = 'نماد' + 'ابپتثجچحخد'[i % 10] + 'رزسشصضطظعغفقک'[Math.floor(i / 10)];
  add(s, 'صورت‌های مالی سال مالی منتهی به ۱۴۰۴/۱۲/۲۹ (حسابرسی شده)', now - 150 * DAY - i * H); add(s, 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۵/۰۶/۳۱ (حسابرسی نشده)', now - 60 * DAY - i * H);
  add(s, 'صورت‌های مالی سال مالی منتهی به ۱۴۰۴/۱۲/۲۹ (حسابرسی شده)(شرکت زیرمجموعه)', now - 100 * DAY - i * H); add(s, 'گزارش فعالیت ماهانه', now - 20 * DAY - i * H, { code: 'ن-۳۰' }); add(s, 'افشای اطلاعات', now - i * 1.7 * H, { code: 'ن-۲۰' }); }
let asked = []; const SIZE = 20;
const serve = async (q) => { asked.push(q); const F = L.filter((x) => (!q.title || x.title.includes(q.title)) && (!q.date_start || x.date_publish >= q.date_start)).sort((a, b) => b._t - a._t); return { rows: F.slice((q.page - 1) * SIZE, q.page * SIZE), pages: Math.max(1, Math.ceil(F.length / SIZE)) }; };

const a = await build(null, serve, now), S = a.f.r;
ok(a.info.mode === 'full' && a.info.withStatement === 130 && a.info.companies === 130, 'first run: the statements of every company (' + a.info.pages + ' pages)');
ok(!S.some((r) => /زیرمجموعه/.test(r[1])) && !S.some((r) => /فعالیت ماهانه/.test(r[1])) && S.filter((r) => /افشای/.test(r[1])).length === 130, 'no subsidiary\'s statement, no letter older than ten days but the statements');
ok(S.every((r) => r.length === 6 && /^1405\/|^1404\//.test(r[3]) && /^https:\/\/codal\.ir\//.test(r[5]) && r[4] >= 5000) && S.every((r, i) => !i || S[i - 1][3] >= r[3]), 'rows: symbol, title, code, time, number, Codal link; newest first');
ok(a.f.from <= now - 9.4 * DAY && a.f.from >= now - 10.5 * DAY && a.f.at === now, 'the file says from when and until when it is complete');

asked = []; const t2 = now + H; add('نمادار', 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۹ ماهه منتهی به ۱۴۰۵/۰۹/۳۰ (حسابرسی نشده)', now + 0.5 * H);
const b = await build(a.f, serve, t2);
ok(b.info.mode === 'newest' && asked.length === 1 && b.f.r[0][1].includes('۹ ماهه') && b.f.r.length === S.length + 1, 'an hour later: one page, the new statement first, nothing lost');
const c = await build(b.f, serve, t2 + 9 * DAY); ok(c.info.mode === 'full', 'after more than eight days without a run it starts from the beginning');
ok(pack(b.f.r.concat(b.f.r), t2).length === b.f.r.length, 'a letter seen twice is kept once');
await assert.rejects(build(null, async (q) => (q.page === 2 ? { rows: [], pages: 7 } : serve(q)), now), /empty page/); n++; console.log('PASS a hole in the list: no file at all, the old one stays');
ok(rowOf({ l18: 'فولاد', title: 'x', link: 'https://example.com/a', date_publish: '1405-10-01' }) === null && rowOf({ l18: '', title: 'x', link: 'https://codal.ir/a', date_publish: '1405-10-01' }) === null, 'a row without a symbol or with another site\'s link is dropped');

// the key never reaches an error message
const bad = reader('SECRET123', Object.assign({}, CFG, { gap: 0 }), async (u) => ({ status: 403, json: async () => ({ message_error: 'bad key SECRET123 ' + u }) }));
await bad({ page: 1 }).then(() => assert.fail(), (e) => ok(!/SECRET123/.test(e.message) && /HTTP 403/.test(e.message), 'the key is never in an error text'));
console.log(n + ' checks passed');
