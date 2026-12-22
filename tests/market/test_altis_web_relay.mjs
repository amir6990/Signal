// The Altis page's data relay (market/relaycore.js, used by market/relay.js on an iPhone or any browser in Iran) and the branch
// the cloud engine reads it from (scripts/market/engine/desk/relay-branch.mjs). No network: TSETMC, TGJU and GitHub are faked.
// The page's file is run through the engine's own relay-in.mjs, extend.py and check.py on a small panel WRITTEN FOR THIS TEST.
// Usage: node tests/market/test_altis_web_relay.mjs   (needs python3 with numpy)
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ingest } from '../../scripts/market/engine/desk/relay-in.mjs';
import { setup, getNewest, BRANCH } from '../../scripts/market/engine/desk/relay-branch.mjs';
const C = createRequire(import.meta.url)('../../market/relaycore.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const ENG = 'scripts/market/engine/desk';
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'webrelay-'));
const NOW = Date.parse('2026-12-17T12:00:00Z');   // 15:30 Tehran
const TOKEN = 'github_pat_' + 'A'.repeat(40);

// a panel of 40 names through 20261208 (as in test_engine_relay.mjs)
const CODES = Array.from({ length: 40 }, (_, i) => String(10000 + i));
const DATES = [20261113, 20261114, 20261115, 20261116, 20261117, 20261118, 20261119, 20261120, 20261121, 20261122, 20261123,
  20261124, 20261125, 20261126, 20261129, 20261130, 20261201, 20261202, 20261203, 20261206, 20261207, 20261208];
execFileSync('python3', ['-I', '-c', `
import numpy as np, sys
codes = np.array(sys.argv[2].split(','), dtype=object); dates = np.array([int(x) for x in sys.argv[3].split(',')], dtype=np.int64)
T, N = len(dates), len(codes); c = np.full((T, N), 1000, np.float32)
np.savez_compressed(sys.argv[1], dates=dates, codes=codes, ret=np.zeros((T, N), np.float32), close=c, op=c, hi=c + 5, lo=c - 5, val=np.full((T, N), 1e7, np.float32))
`, path.join(W, 'panel.npz'), CODES.join(','), DATES.join(',')]);
const st = JSON.parse(execFileSync('python3', ['-I', path.join(ENG, 'run/state.py'), path.join(W, 'panel.npz')], { encoding: 'utf8' }));
ok(st.last === 20261208 && st.codes.length === 40, 'state of the test panel: 40 names through 20261208');

// ---- fakes: TSETMC and TGJU as they answer a page in Iran; GitHub's contents and dispatch API
const NEW = [20261209, 20261212, 20261213, 20261214, 20261215, 20261216];
const DAYS = [20261208, ...NEW];
const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body), arrayBuffer: async () => Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) });
function market(over) {
  const o = Object.assign({ session: 20261216, broken: [], tgjuDown: false }, over || {});
  const seen = [];
  return { seen, fetch: async (url) => {
    seen.push(url); const u = new URL(url);
    if (u.hostname === 'cdn.tsetmc.com') {
      if (/GetMarketOverview/.test(u.pathname)) return resp(200, { marketOverview: { marketActivityDEven: o.session } });
      const m = /GetClosingPriceDailyList\/(\d+)\/60/.exec(u.pathname);
      if (m) {
        if (o.broken.includes(m[1])) return resp(500, {});
        return resp(200, { closingPriceDaily: DAYS.filter((d) => d <= o.session).map((d, i) => ({ dEven: d, priceFirst: 1000 + i, priceMax: 1010 + i, priceMin: 990 + i, pClosing: 1000 + i, pDrCotVal: 1000 + i, priceYesterday: 999 + i, qTotTran5J: 1000, qTotCap: 1e7, zTotTran: 30 })).reverse() });
      }
      if (/GetInstrumentOptionMarketWatch/.test(u.pathname)) return resp(200, { instrumentOptMarketWatch: [{ uaInsCode: CODES[0], strikePrice: 1000, endDate: '20270120', insCode_C: '9001', pMeDem_C: 40, other: 1 }, { uaInsCode: '777000', strikePrice: 900, endDate: '20270120', insCode_P: '9002' }] });
      if (/GetIndexB2History/.test(u.pathname)) return resp(200, { indexB2: DAYS.map((d, i) => ({ dEven: d, xNivInuClMresIbs: 3000000 + i * 1000 })) });
    }
    if (u.hostname === 'api.tgju.org' || u.hostname === 'api.accessban.com') {
      if (o.tgjuDown) throw new Error('fetch failed');
      return resp(200, { data: [['', '', '', '1,200,000', '', '', '', '2026/12/16'], ['', '', '', '1,190,000', '', '', '', '2026/12/15']] });
    }
    return resp(404, {});
  } };
}
function github(files) {
  const store = Object.assign({}, files || {}), calls = [];
  return { store, calls, fetch: async (url, init) => {
    const u = new URL(url), m = init && init.method || 'GET', p = u.pathname.replace('/repos/amir6990/Signal/', '');
    calls.push({ m, p, auth: init && init.headers && init.headers.Authorization, body: init && init.body ? JSON.parse(init.body) : null, ref: u.searchParams.get('ref') });
    if (u.hostname !== 'api.github.com') return resp(400, {});
    if (m === 'GET' && p === '') return resp(200, { full_name: 'amir6990/Signal' });
    if (m === 'GET' && p === 'contents/codes.json') return store['codes.json'] ? resp(200, store['codes.json']) : resp(404, {});
    if (m === 'PUT' && p.startsWith('contents/relay/')) { if (!('branch' in store)) return resp(404, {}); store[p.slice(9)] = { sha: 's' + calls.length, b64: JSON.parse(init.body).content }; return resp(201, {}); }
    if (m === 'GET' && p === 'contents/relay') return resp(200, Object.keys(store).filter((k) => k.startsWith('relay/')).map((k) => ({ type: 'file', name: k.slice(6), sha: store[k].sha })));
    if (m === 'DELETE' && p.startsWith('contents/relay/')) { delete store[p.slice(9)]; return resp(200, {}); }
    if (m === 'POST' && p === 'actions/workflows/market-engine.yml/dispatches') return resp(204, {});
    return resp(404, {});
  } };
}
const both = (mk, gh) => (url, init) => (new URL(url).hostname === 'api.github.com' ? gh.fetch(url, init) : mk.fetch(url, init));

// 1. reading in the page: names from the engine's codes.json plus the platform's list, same row layout as the Windows app
let mk = market(), gh = github({ branch: 1, 'codes.json': JSON.stringify({ last: 20261208, codes: CODES.slice(0, 30) }) });
let R = C.create({ fetch: both(mk, gh), now: () => NOW, token: TOKEN, gap: 0, workers: 4, allCodes: CODES.slice(25) });
let out = await R.read();
let b = out.bundle;
ok(out.name === C.fileName(20261216, NOW) && /^relay-20261216-20261217T120000\.json\.gz$/.test(out.name), 'file named relay-<session>-<time>.json.gz like the Windows app');
ok(b.asked === 40 && b.ok === 40 && b.failed === 0 && b.atSession === 40 && out.complete && b.codesFrom === 'engine+all.json', '40 names read: 30 from the engine list, 10 more from the platform list');
ok(JSON.stringify(b.k) === JSON.stringify(C.K) && b.px[CODES[0]][0][0] === 20261208 && b.px[CODES[0]].length === 7, 'rows in date order in the engine\'s layout');
ok(b.index.length === 7 && b.tgju.geram18 && b.tgju.price_dollar_rl[0][0] === 20261215, 'total index and TGJU series read too');
ok(b.opt && b.opt.rows.length === 2 && JSON.stringify(b.opt.k) === JSON.stringify(C.OPT_K) && b.opt.rows[0][C.OPT_K.indexOf('pMeDem_C')] === 40 && Object.keys(b.opt.ua).join() === '777000' && b.opt.ua['777000'].length === 7,
  'the option market watch is in the file, with closes for an underlying the read above did not cover');
ok(gh.calls.every((c) => c.auth === 'Bearer ' + TOKEN) && mk.seen.every((u) => !/github/.test(u)), 'the token goes only to api.github.com');

// 2. that file through the cloud engine: relay-in.mjs, extend.py and check.py accept the six missed sessions
const DOWN = { session: null, overviewError: 'fetch failed', stopped: 'no market overview', asked: 40, ok: 0, failed: 0 };
function rec(report) { const d = fs.mkdtempSync(path.join(W, 'rec-')); fs.mkdirSync(path.join(d, 'px')); fs.writeFileSync(path.join(d, 'fetch-report.json'), JSON.stringify(report)); return d; }
function check(recDir) {
  execFileSync('python3', ['-I', path.join(ENG, 'run/extend.py'), path.join(W, 'panel.npz'), path.join(recDir, 'px'), path.join(recDir, 'new.npz')]);
  const r = spawnSync('python3', ['-I', path.join(ENG, 'check.py'), 'data', path.join(W, 'panel.npz'), path.join(recDir, 'new.npz'), path.join(recDir, 'fetch-report.json')], { encoding: 'utf8', env: Object.assign({}, process.env, { CHECK_NOW: '202612171530' }) });
  return { code: r.status, out: JSON.parse(r.stdout.trim().split('\n').pop()) };
}
let d = rec(DOWN), r = ingest(st, d, JSON.parse(JSON.stringify(b)), out.name, NOW);
ok(r.used && r.report.source === 'altis-relay' && r.report.relay.app === 'altis-web' && r.report.failed === 0, 'relay-in.mjs uses the page\'s file when TSETMC does not answer the runner');
let c = check(d);
ok(c.code === 0 && JSON.stringify(c.out.new) === JSON.stringify(NEW), 'extend.py + check.py accept the six sessions from the page: ' + c.out.why);

// 3. sending: the gzip in the PUT decodes back to the same file; older files beyond five are removed; the engine is started
const old = {}; for (let i = 0; i < 6; i++) old['relay/relay-2026121' + i + '-20261210T10000' + i + '.json.gz'] = { sha: 'o' + i };
gh = github(Object.assign({ branch: 1 }, old));
R = C.create({ fetch: both(mk, gh), now: () => NOW, token: TOKEN, gap: 0 });
const gz = zlib.gzipSync(JSON.stringify(b));
const sent = await R.send(out.name, new Uint8Array(gz));
const put = gh.calls.find((x) => x.m === 'PUT');
ok(put.p === 'contents/relay/' + out.name && put.body.branch === BRANCH && /\[skip ci\]/.test(put.body.message), 'PUT to relay/ on altis-relay-data, marked [skip ci]');
ok(JSON.stringify(JSON.parse(zlib.gunzipSync(Buffer.from(put.body.content, 'base64')))) === JSON.stringify(b), 'base64 in the PUT decodes to the same file');
const left = Object.keys(gh.store).filter((k) => k.startsWith('relay/')).sort();
ok(left.length === 5 && left.includes('relay/' + out.name) && !left.includes('relay/relay-20261210-20261210T100000.json.gz'), 'only the newest five files stay on the branch');
ok(sent.engineStarted && gh.calls.some((x) => x.m === 'POST' && x.body.ref === 'claude/iran-stock-signals-excel-guqwon' && x.body.inputs.via === 'altis-relay'), 'the cloud engine is started after the send');
gh = github({});
R = C.create({ fetch: both(mk, gh), now: () => NOW, token: TOKEN, gap: 0 });
await assert.rejects(R.send(out.name, new Uint8Array(gz)), /altis-relay-data/); n++; console.log('PASS before the engine has made the branch, the page says so');
await assert.rejects(R.send('../x.json.gz', new Uint8Array(gz)), /نام فایل/); n++; console.log('PASS an unexpected file name is refused');

// 4. nothing read twice, nothing read before the close
R = C.create({ fetch: both(market({ session: 20261217 }), github({ branch: 1 })), now: () => Date.parse('2026-12-17T08:00:00Z'), token: TOKEN, gap: 0, allCodes: CODES });
out = await R.read();
ok(out.skipped && /۱۳/.test(out.skipped), 'today\'s session is not read before 13:00 Tehran');
mk = market(); R = C.create({ fetch: both(mk, github({ branch: 1 })), now: () => NOW, token: TOKEN, gap: 0, allCodes: CODES, last: { session: 20261216, complete: true, live: true } });
out = await R.read();
ok(out.skipped && mk.seen.length === 1, 'a session already sent complete is not read again');
mk = market(); R = C.create({ fetch: both(mk, github({ branch: 1 })), now: () => NOW, token: TOKEN, gap: 0, allCodes: CODES, last: { session: 20261216, complete: true } });
out = await R.read();
ok(!out.skipped && out.bundle, 'a session sent by a page without the market read is read again, so its own rows reach the cloud');

// 5. partial reads are marked incomplete, and still go through the same coverage check in the cloud
mk = market({ broken: CODES.slice(0, 5), tgjuDown: true });
R = C.create({ fetch: both(mk, github({ branch: 1 })), now: () => NOW, token: TOKEN, gap: 0, allCodes: CODES });
out = await R.read();
ok(!out.complete && out.bundle.failed === 5 && Object.keys(out.bundle.tgju).length === 0 && out.bundle.tgjuErr.geram18, '5 of 40 failed and TGJU down: marked incomplete, failures recorded');
d = rec(DOWN); r = ingest(st, d, out.bundle, out.name, NOW); c = check(d);
ok(r.used && c.code === 1 && c.out.code === 'fetch', 'check.py refuses to publish a partial read from the page');

// 6. the token check before the token is kept on the device
ok(!C.validToken('hello') && !C.validToken('') && C.validToken(TOKEN) && C.validToken('ghp_' + 'a'.repeat(36)), 'only a GitHub token shape is accepted');
const deny = { fetch: async () => resp(401, {}) };
await assert.rejects(C.create({ fetch: deny.fetch, token: TOKEN }).check(), /۴۰۱/); n++; console.log('PASS a token GitHub refuses is not kept');
ok(await C.create({ fetch: github({}).fetch, token: TOKEN }).check(), 'a token that reaches the repository passes');

// 7. the engine side: relay-branch.mjs creates the branch with no parent, updates codes.json, and fetches the newest file
function ghApi(files, hasBranch) {
  const store = Object.assign({}, files), calls = []; let branch = hasBranch;
  const fn = async (method, p, body, accept) => {
    calls.push({ method, p, body, accept });
    if (p === 'git/ref/heads/' + BRANCH) return branch ? resp(200, { object: { sha: 'h' } }) : resp(404, {});
    if (method === 'POST' && p === 'git/blobs') return resp(201, { sha: 'b' + calls.length });
    if (method === 'POST' && p === 'git/trees') return resp(201, { sha: 't1' });
    if (method === 'POST' && p === 'git/commits') return resp(201, { sha: 'c1' });
    if (method === 'POST' && p === 'git/refs') { branch = true; return resp(201, {}); }
    if (method === 'GET' && p === 'contents/codes.json?ref=' + BRANCH) return store['codes.json'] ? resp(200, { sha: 'cs', content: Buffer.from(store['codes.json']).toString('base64') }) : resp(404, {});
    if (method === 'PUT' && p === 'contents/codes.json') { store['codes.json'] = Buffer.from(body.content, 'base64').toString(); return resp(200, {}); }
    if (method === 'GET' && p === 'contents/relay?ref=' + BRANCH) { const l = Object.keys(store).filter((k) => k.startsWith('relay/')); return l.length ? resp(200, l.map((k) => ({ type: 'file', name: k.slice(6) }))) : resp(404, {}); }
    const f = /^contents\/(relay\/[^?]+)\?ref=/.exec(p); if (method === 'GET' && f && store[f[1]]) return resp(200, store[f[1]]);
    return resp(404, {});
  };
  return { fn, calls, store };
}
const CJ = JSON.stringify({ last: 20261208, codes: CODES });
let g = ghApi({}, false);
ok(await setup(g.fn, CJ) === 'created' && g.calls.find((x) => x.p === 'git/commits').body.parents.length === 0 && /skip ci/.test(g.calls.find((x) => x.p === 'git/commits').body.message), 'branch created with no parent commit, so no workflow is ever on it');
ok(g.calls.find((x) => x.p === 'git/trees').body.tree.map((t) => t.path).join() === 'codes.json,README.md' && g.calls.find((x) => x.p === 'git/refs').body.ref === 'refs/heads/' + BRANCH, 'the branch holds codes.json and a README only');
g = ghApi({ 'codes.json': CJ }, true);
ok(await setup(g.fn, CJ) === 'unchanged' && !g.calls.some((x) => x.method === 'PUT'), 'codes.json unchanged: nothing written');
ok(await setup(g.fn, JSON.stringify({ last: 20261216, codes: CODES })) === 'updated' && JSON.parse(g.store['codes.json']).last === 20261216, 'codes.json changed: written to the branch');
g = ghApi({ 'relay/relay-20261215-20261216T100000.json.gz': 'A', 'relay/relay-20261216-20261217T120000.json.gz': 'B', 'relay/notes.txt': 'C' }, true);
const dir = path.join(W, 'got');
const got = await getNewest(g.fn, dir);
ok(path.basename(got) === 'relay-20261216-20261217T120000.json.gz' && fs.readFileSync(got, 'utf8') === 'B' && g.calls.at(-1).accept === 'application/vnd.github.raw+json', 'the newest relay file is downloaded; other files are ignored');
ok(await getNewest(ghApi({}, true).fn, dir) === '', 'no relay folder yet: nothing, no error');

fs.rmSync(W, { recursive: true, force: true });
console.log('\nAltis page relay: ' + n + ' checks passed');
