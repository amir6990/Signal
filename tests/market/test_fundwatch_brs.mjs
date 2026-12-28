// The fund watch from BrsApi on GitHub's runner (scripts/market/fundwatch-brs.mjs): BrsApi's shareholder rows in TSETMC's shape, the state read
// back from the published file, a whole watcher round with «نمک» and «وسبحان», and a quota fault that stops the read. No network.
import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { stateOf, rowsFromBrs, makeFetch } from '../../scripts/market/fundwatch-brs.mjs';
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
const C = { get: async (file, q) => { calls++; assert.strictEqual(file, 'Shareholder.php'); if (quota) throw Object.assign(new Error('HTTP 429'), { fault: 'quota' }); return JSON.stringify(lists[q.l18] || []); }, count: () => calls };
let fault = null; const fetchFn = makeFetch({ C, all, session: 20261228, siteFetch: async () => ({ ok: true, status: 200, text: async () => '<table></table>' }), onFault: (e) => { fault = e; } });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fwb-')), file = path.join(dir, 's.json'); fs.writeFileSync(file, JSON.stringify(stateOf({}, seed)));
let clock = Date.parse('2026-12-28T06:30:00Z');   // Sunday 10:00 Tehran
const W = FW.create({ fetch: fetchFn, file, seed, gap: 0, now: () => clock, version: 'BrsApi test', source: 'server', catchUp: 20, publish: async () => true });
await W.tick();
let st = W.state();
ok(st.status.scan && st.status.scan.ok === 5 && st.holdings.sobhan.rows['35425587644337450'].pct === 1.5 && st.holdings.namak.rows['26014913469567886'].shares === 2e8 && st.holdings.ahrom.rows['35425587644337450'] && st.events.length === 0, 'first run: a full read of every name, «وسبحان» and «نمک» found, a baseline with no event');
calls = 0; clock += 2 * 36e5; lists['فملی'][1] = { name: 'شرکت سرمایه گذاری سبحان', volume: 3.6e8, percent: 1.8 }; await W.tick(); st = W.state();
const buy = st.events.find((e) => e.t === 'sobhan');
ok(calls === 2 && buy && buy.kind === 'add' && buy.pctPrev === 1.5 && buy.pct === 1.8 && buy.s === 'فملی' && st.status.watch, 'next run: only the companies where a holder is listed are re-read (2 requests), Sobhan\'s rise in فملی is a buy');
calls = 0; clock += 2 * 36e5; quota = true; await W.tick();
ok(fault && fault.fault === 'quota' && calls === 1 && st.events.length === W.state().events.length && W.state().status.watch.err, 'a full quota stops the read after the first refusal, nothing is taken as a sale');
fs.rmSync(dir, { recursive: true, force: true });
console.log('\nfund watch (BrsApi): ' + n + ' checks passed');
