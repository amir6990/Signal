/* IPO Desk: the readers of the day's figures (ipo-desk/source/live.js), the daily job's calculation (ipo-desk/cloud/daily.mjs) and the
 * presentation file's data. No network: every source is a stand-in with the source's own field names. Run: node tests/ipo/test_ipo_feed.mjs */
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process'; import os from 'node:os';
import { row, run, nz, halted, g2j } from '../../ipo-desk/cloud/daily.mjs';
const A = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ipo-desk'), J = (p) => JSON.parse(fs.readFileSync(path.join(A, p), 'utf8'));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); }, near = (a, b, e) => Math.abs(a - b) <= e;

/* --- the page's readers --- */
const calls = [], store = {}; let answer = () => ({ status: 404, body: '' });
const C = { Promise, Date, Math, JSON, Error, String, Number, isFinite, encodeURIComponent, setTimeout: (f, t) => setTimeout(f, t > 5000 ? t : 0), clearTimeout, location: { protocol: 'file:', pathname: '/x.html' },
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  fetch: async (u, o) => { calls.push([u, o]); const a = answer(u); return { status: a.status, ok: a.status === 200, text: async () => a.body }; } };
vm.createContext(C); vm.runInContext(fs.readFileSync(path.join(A, 'source/live.js'), 'utf8'), C); const L = C.IPOLIVE;
ok(L.j2g('1405-10-08') === 20261229 && L.j2g('۱۴۰۵/۰۱/۰۱') === 20260321 && L.j2g('1403/12/30') === 20250320, 'Jalali to Gregorian, a leap year too');
const all = [{ l18: 'وفيروزه', pc: 9750, py: 9750, tno: 0, z: 18e9, id: 1 }, { l18: 'شیفته', pc: '30,000', py: 29000, tno: 12, z: 24e8, id: 2 }]; for (let i = 0; i < 120; i++) all.push({ l18: 'پر' + i, pc: 1000, py: 1000, tno: 1, z: 1e6, id: i });
answer = (u) => (!/key=GOOD/.test(u) ? { status: 400, body: '{}' } : /Index/.test(u) ? { status: 200, body: JSON.stringify([{ date: '1405-10-08', index: '11595398.3', state: 'بسته' }]) } : { status: 200, body: JSON.stringify(all) });
const code = (p) => p.then(() => 'ok', (e) => e.code);
ok(await code(L.brs()) === 'nokey' && calls.length === 0, 'no key: BrsApi is not called');
ok(await code(L.brs('BAD')) === 'key', 'a refused key is told apart');
const o = await L.brs('GOOD'); ok(o.g === 20261229 && o.index === 11595398.3 && !o.open, 'BrsApi: session and index');
ok(o.rows['شیفته'].p === 30000 && !o.rows[nz('وفیروزه')], 'a name that did not trade keeps its last known session');
ok(calls.every(([u, x]) => /^https:\/\/Api\.BrsApi\.ir\//.test(u) && x.credentials === 'omit' && x.referrerPolicy === 'no-referrer'), 'the key goes to BrsApi only, with no cookie and no referrer');
answer = (u) => (/ipo-live/.test(u) ? { status: 200, body: JSON.stringify({ session: 20261229, at: '2026-12-29T10:00:00Z', rows: { x: { g: 1, m: 2 } } }) } : /all\.json/.test(u) ? { status: 200, body: JSON.stringify({ k: ['s', 'cl', 'mcap'], asOf: { date: 20261227 }, r: [['شیفته', 28010, 28010 * 24e8]] }) } : { status: 404, body: '' }); calls.length = 0;
ok((await L.cloud()).g === 20261229 && (await L.altis()).rows['شیفته'].sh === 24e8, 'the daily file and Altis read');
ok(!calls.some(([u]) => /GOOD|key=/.test(u)), 'the key is not sent to them'); ok(L.keySet(' K ') && L.keyGet() === 'K' && L.keySet('') && L.keyGet() === '', 'the key is kept and deleted on this device');
answer = () => ({ status: 429, body: '' }); ok(await code(L.brs('GOOD')) === 'quota' && /سهمیه/.test(L.say({ code: 'quota' })), 'a full quota has its own message');

/* --- the daily job --- */
const base = { toG: 20261227, last: 1000, ev: [{ p: 2000, r: 1000 }], sh: 1e9 }, H = [{ g: 20261227, c: 1000, y: 990, n: 5 }, { g: 20261228, c: 1050, y: 1000, n: 5 }];
let r = row({ base, off: 800, H, snap: { pc: 1100, py: 1050, n: 3, z: 1e9 }, session: 20261229 }); ok(r.g === 20261229 && near(r.m, 1100 / 400, 1e-4) && r.t.length === 2 && !r.ev && !r.halt && r.mc === 0.11, 'growth = price ÷ (offering price × events)');
r = row({ base, off: 800, H, snap: { pc: 560, py: 525, n: 3, z: 2e9 }, session: 20270102 }); ok(r.ev.length === 1 && r.ev[0].f === 0.5 && near(r.m, 560 / 200, 1e-4) && r.sh === 2e9, 'a halved reference price after a halt is a capital increase, not a loss');
r = row({ base, off: 800, H: H.slice(0, 1), snap: { pc: 0, py: 0, n: 0, z: 0 }, session: 20261229 }); ok(r.halt === 1 && r.g === 20261227 && r.m === 2.5, 'a name without a trade keeps its last session and is marked');
let threw = false; try { row({ base, off: 800, H: [{ g: 20261227, c: 900, y: 1, n: 1 }], snap: null, session: 20261229 }); } catch { threw = true; } ok(threw, 'another history for the same day is refused');
ok(halted(20261223, 20261226) === 0 && halted(20261219, 20261221) === 1 && g2j(20261229) === '1405/10/08', 'a weekend is not a halt');
const stub = { get: async (e) => (e === 'Index.php' ? JSON.stringify([{ date: '1405-10-08', index: 1 }]) : JSON.stringify(all)), hide: String, count: () => 0 };
ok((await run({ C: stub, rows: [], adj: {}, det: {}, snapF: { rows: {} }, now: Date.parse('2026-12-29T08:30:00Z'), say: () => {} })).ok === false, 'nothing is published while the market is open');

/* --- what is published and what the presentation carries --- */
const live = J('data/ipo-live.json'), rows = J('data/ipo-data.json').rows;
ok(rows.every((x) => live.rows[x.sym] && live.rows[x.sym].m > 0), 'the daily file has every offering'); ok(Object.values(live.rows).every((x) => !['p', 'pc', 'pl', 'vol', 'tval'].some((k) => k in x)), 'no price or volume of BrsApi in the published file');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-present-')), 'p.html'); execFileSync('python3', [path.join(A, 'source/present_build.py'), out]); const h = fs.readFileSync(out, 'utf8'), P = JSON.parse(h.split('id="PD">')[1].split('</script>')[0]);
ok(P.rows.length === rows.length && !/\/\*(DATA|FMT|FONT|LIVE-MODULE)\*\//.test(h) && !/<(script|link|img)[^>]+(src|href)=/i.test(h), 'one file: data, fonts and readers inside, nothing loaded from elsewhere');
const D = J('data/ipo-detail.json').rows; ok(P.rows.every((x) => { const a = D[x.s].adj; if (!a) return true; const z = x.t[x.t.length - 1]; return z[0] === a.toG && near(z[1], a.last / (x.off * a.ev.reduce((k, e) => k * e.r / e.p, 1)), 5e-4); }), 'its growth lines end at the record\'s last close');
ok(P.rows.every((x) => Object.entries(x.q).every(([k, i]) => P.src[i] && x[k] !== undefined)), 'every figure points to a source');
ok(!fs.existsSync(path.join(A, 'present.html')), 'the presentation is not published with the app');
console.log(fail ? 'FAILED ' + fail : 'ipo live: all passed'); process.exit(fail ? 1 : 0);
