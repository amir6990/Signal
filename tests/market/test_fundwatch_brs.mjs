// The fund watch from BrsApi on GitHub's runner (scripts/market/fundwatch-brs.mjs): BrsApi's shareholder rows in TSETMC's shape, the state read
// back from the published file, a whole watcher round with «نمک» and «وسبحان», and a quota fault that stops the read. No network.
import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { stateOf, rowsFromBrs, makeFetch, mergeLatest } from '../../scripts/market/fundwatch-brs.mjs';
const FW = createRequire(import.meta.url)('../../market-desktop/fundwatch.js');
const seed = JSON.parse(fs.readFileSync(new URL('../../market-desktop/fundwatch-seed.json', import.meta.url), 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

const R = rowsFromBrs(JSON.stringify([{ id: 1, name: 'شرکت سرمایه گذاری سبحان -سهامی عام-', volume: 5e8, percent: 2.31, change: 0 }]), '111');
ok(R.length === 1 && R[0].shareHolderName.includes('سبحان') && R[0].cIsin === '111' && R[0].numberOfShares === 5e8 && R[0].perOfShares === 2.31 && FW.holderRow(R[0]), 'a BrsApi row becomes a TSETMC row, keyed by the company\'s code');
assert.throws(() => rowsFromBrs('{"message":"bad"}', '1')); n++; console.log('PASS an answer that is not a list is an error');

const old = { holdings: { moj: { asOf: 1, at: 'x', rows: [{ cIsin: 'IRO1SHGS0003', s: 'شگستر', shares: 1, pct: 1 }] }, ahrom: { asOf: 1, at: 'x', rows: [{ cIsin: '35425587644337450', s: 'فملی', n: 'مس', shares: 4e8, pct: 2.1 }] } }, events: [{ id: 'e' }], status: { scan: { at: '2026-12-28T14:00:00Z' } } };
const S = stateOf(old, seed);
ok(!S.holdings.moj && S.holdings.ahrom.rows['35425587644337450'].shares === 4e8 && S.isin['35425587644337450'].s === 'فملی' && S.holdings.ahrom.sig === FW.sigFor(seed.targets[0]) && S.events.length === 1, 'state from the published file: rows keyed by code are carried over, a holder still keyed by ISIN starts again');

// a fake market of three companies; BrsApi spells names its own way
const all = { r: [['35425587644337450', 'فملی', 'مس'], ['26014913469567886', 'وغدیر', 'غدیر'], ['59345957997866018', 'نمک', 'نمک'], ['11111111111111111', 'الف', 'الف'], ['22222222222222222', 'ب', 'ب']] };
let lists = { 'فملی': [{ name: 'صندوق سرمایه گذاری سهامی اهرمی کاریزما', volume: 4e8, percent: 2.1 }, { name: 'شرکت سرمایه گذاری سبحان', volume: 3e8, percent: 1.5 }], 'وغدیر': [{ name: 'صندوق سرمایه گذاری بخشی گستره فیروزه -ذژنمک', volume: 2e8, percent: 1.2 }], 'نمک': [], 'الف': [], 'ب': [] };
let calls = 0, quota = false;
const C = { get: async (file, q) => { calls++; if (file === 'Index.php') return JSON.stringify({ date: '1405/10/08', index: 3500000, time: '12:30' }); assert.strictEqual(file, 'Shareholder.php'); if (quota) throw Object.assign(new Error('HTTP 429'), { fault: 'quota' }); return JSON.stringify(lists[q.l18] || []); }, count: () => calls };
let fault = null; const fetchFn = makeFetch({ C, all, session: 20261228, siteFetch: async () => ({ ok: true, status: 200, text: async () => '<table></table>' }), onFault: (e) => { fault = e; } });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fwb-')), file = path.join(dir, 's.json'); fs.writeFileSync(file, JSON.stringify(stateOf({}, seed)));
let clock = Date.parse('2026-12-28T06:30:00Z');   // Sunday 10:00 Tehran
const W = FW.create({ fetch: fetchFn, file, seed, gap: 0, now: () => clock, version: 'BrsApi test', source: 'server', catchUp: 20, publish: async () => true });
await W.tick();
let st = W.state();
ok(st.status.scan && st.status.scan.ok === 5 && st.status.scan.session === 20261229 && st.holdings.namak.asOf === 20261229 && st.holdings.sobhan.rows['35425587644337450'].pct === 1.5 && st.holdings.namak.rows['26014913469567886'].shares === 2e8 && st.holdings.ahrom.rows['35425587644337450'] && st.events.length === 0, 'first run: a full read of every name, «وسبحان» and «نمک» found, a baseline with no event');
calls = 0; clock += 2 * 36e5; lists['فملی'][1] = { name: 'شرکت سرمایه گذاری سبحان', volume: 3.6e8, percent: 1.8 }; await W.tick(); st = W.state();
const buy = st.events.find((e) => e.t === 'sobhan');
ok(calls === 2 && buy && buy.dEven === 20261229 && buy.kind === 'add' && buy.pctPrev === 1.5 && buy.pct === 1.8 && buy.s === 'فملی' && st.status.watch, 'next run: only the companies where a holder is listed are re-read (2 requests), Sobhan\'s rise in فملی is a buy');
calls = 0; clock += 2 * 36e5; quota = true; await W.tick();
ok(fault && fault.fault === 'quota' && calls === 1 && st.events.length === W.state().events.length && W.state().status.watch.err, 'a full quota stops the read after the first refusal, nothing is taken as a sale');
fs.rmSync(dir, { recursive: true, force: true });

// the session's date is BrsApi's index date, not the date of Altis's last list (2026-12-28 evening run said 20261227)
const merged = JSON.parse(mergeLatest(JSON.stringify({ events: [{ id: 'a', seen: '2026-12-29T07:00:00Z' }] }), { events: [{ id: 'a', seen: 'x' }, { id: 'b', seen: '2026-12-29T06:00:00Z' }] }));
ok(merged.events.map((e) => e.id).join() === 'b,a', 'an event the Altis app published during the run is kept, the same change once');
ok(FW.cleanTitle('class="cssGridItem"> صورت وضعیت پرتفوی ماهانه منتهی به') === 'صورت وضعیت پرتفوی ماهانه منتهی به', 'a report title read before the fix loses the page markup');
const RP = FW.parseReports('<table><tr class="cssGridItem"><td>صورت وضعیت پرتفوی ماهانه منتهی به 1405/09/30</td><td>1405/10/06</td><td><a href="/Download/DownloadPDFByAttachmentId?attachmentId=1763">دانلود</a></td></tr></table>', 'https://x');
ok(RP.length === 1 && RP[0].title === 'صورت وضعیت پرتفوی ماهانه منتهی به 1405/09/30', 'a new report title has no markup and keeps its period end: ' + (RP[0] && RP[0].title));

// the Altis app open beside the cloud run: it takes over the cloud's newer file, keeps reading, and its next find is published
{
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'fwa-')), f2 = path.join(d2, 's.json');
  const cloud = { src: 'server', holdings: { sobhan: { asOf: 20261229, at: '2026-12-29T06:50:00Z', rows: [{ cIsin: '35425587644337450', s: 'فملی', n: 'مس', shares: 3.6e8, pct: 1.8 }] } },
    events: [{ id: 'sobhan:35425587644337450:add:360000000', t: 'sobhan', kind: 'add', s: 'فملی', seen: '2026-12-29T06:50:00Z' }], status: { lastOk: '2026-12-29T06:50:00Z' } };
  let shown = [], pubs = 0, clk = Date.parse('2026-12-29T07:00:00Z');
  const A = FW.create({ fetch: async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' }), file: f2, seed, gap: 0, now: () => clk, remote: async () => cloud, onEvents: (L) => { shown = shown.concat(L); }, publish: async () => { pubs++; return true; } });
  const took = await A.adopt();
  const S2 = A.state();
  ok(took === 1 && S2.holdings.sobhan.rows['35425587644337450'].pct === 1.8 && S2.events.length === 1 && shown.length === 1 && S2.status.adopted.lastOk === '2026-12-29T06:50:00Z', 'Altis takes over the cloud file: its holdings, its event, and a Windows notification for the fresh buy');
  ok((await A.adopt()) === 0 && shown.length === 1, 'the same cloud file is not taken twice');
  fs.rmSync(d2, { recursive: true, force: true });
}
console.log('\nfund watch (BrsApi): ' + n + ' checks passed');
