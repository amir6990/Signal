// Altis data relay (market-desktop/relay.js) against a fake TSETMC, TGJU and GitHub: no network, no Electron.
// The answers are WRITTEN FOR THIS TEST in the field layout the cloud engine already reads (fetch-recent.mjs and ref.mjs);
// they are not copies of live answers.
// Usage: node tests/relay.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const R = require('../relay.js');

// a fake "now": 2026-12-17 15:00 Tehran = 11:30 UTC
let NOW = Date.UTC(2026, 11, 17, 11, 30);
const SESSION = 20261217;
const day = (d, c) => ({ dEven: d, priceFirst: c, priceMax: c + 10, priceMin: c - 10, pClosing: c, pDrCotVal: c, priceYesterday: c - 5, qTotTran5J: 1000, qTotCap: 1e7, zTotTran: 30 });
const calls = [], uploads = [], deleted = [], dispatched = [];
let tseUp = true, released = true, putRace = 0; const repoFiles = {};
function res(status, body) { return { ok: status >= 200 && status < 300, status, json: async () => body }; }
async function fakeFetch(url, o) {
  o = o || {}; calls.push({ url, auth: !!(o.headers && o.headers.Authorization), method: o.method || 'GET' });
  const u = new URL(url);
  if (u.hostname === 'cdn.tsetmc.com') {
    if (!tseUp) throw new Error('net::ERR_CONNECTION_RESET');
    if (/GetMarketOverview/.test(url)) return res(200, { marketOverview: { marketActivityDEven: SESSION } });
    // the market read (live.mjs's requests): answered with the shapes TSETMC gives
    if (/GetIndexB1LastAll|GetIndexB1LastDay/.test(url)) return res(200, { indexB1: [] });
    if (/GetMarketWatch/.test(url)) return res(200, { marketwatch: [{ insCode: '11111', pcl: 1100, py: 1000, ztt: 30 }] });
    if (/GetClientTypeAll/.test(url)) return res(200, { clientTypeAllDto: [] });
    if (/GetIndexB2History/.test(url)) return res(200, { indexB2: [{ dEven: 20261216, xNivInuClMresIbs: 4000000 }, { dEven: SESSION, xNivInuClMresIbs: 4010000 }] });
    const m = /GetClosingPriceDailyList\/(\d+)\/(\d+)$/.exec(url);
    if (m) { if (m[1] === '33333') return res(500, {}); return res(200, { closingPriceDaily: [day(SESSION, 1100), day(20261216, 1000), { dEven: 20261215, pClosing: 0, priceMax: 0 }] }); }
  }
  if (u.hostname === 'api.tgju.org') {
    if (/geram18/.test(url)) return res(200, { data: [['1', '1', '1', '<span>12,500,000</span>', '', '', '1405/09/26', '2026/12/17']] });
    return res(200, { data: [] });
  }
  if (u.hostname === 'api.accessban.com') return res(200, { data: [] });
  if (u.hostname === 'github.com' && /codes\.json$/.test(url)) return res(200, { last: 20261208, codes: ['11111', '22222', '33333', 'bad'] });
  if (u.hostname === 'amir6990.github.io') return res(200, { k: ['ins', 's'], r: [['22222', 'الف'], ['44444', 'ب']] });
  if (u.hostname === 'api.github.com') {
    if (u.pathname === '/repos/amir6990/Signal') return res(o.headers.Authorization === 'Bearer github_pat_' + 'x'.repeat(30) ? 200 : 401, {});
    if (/releases\/tags\/altis-relay$/.test(u.pathname)) return released ? res(200, { id: 7, assets: [{ id: 1, name: 'relay-20261216-x.json.gz' }, { id: 2, name: 'other.txt' }] }) : res(404, {});
    if (/releases\/assets\/(\d+)$/.test(u.pathname) && o.method === 'DELETE') { deleted.push(+RegExp.$1); return res(204, null); }
    if (/dispatches$/.test(u.pathname)) { dispatched.push(JSON.parse(o.body)); return res(204, null); }
    if (/\/contents\/hub\/data\//.test(u.pathname)) {
      const f = decodeURIComponent(u.pathname.split('/contents/')[1]);
      if (expired) return res(401, {});
      if ((o.method || 'GET') === 'GET') return repoFiles[f] ? res(200, { sha: repoFiles[f].sha }) : res(404, {});
      const b = JSON.parse(o.body); if (putRace > 0) { putRace--; return res(409, {}); }
      if (repoFiles[f] && b.sha !== repoFiles[f].sha) return res(409, {});
      repoFiles[f] = { sha: 's' + Object.keys(repoFiles).length + Date.now(), text: Buffer.from(b.content, 'base64').toString('utf8'), branch: b.branch, msg: b.message }; return res(201, {});
    }
  }
  if (u.hostname === 'uploads.github.com') { uploads.push({ name: u.searchParams.get('name'), size: o.body.length, body: o.body }); return res(201, { id: 9 }); }
  return res(404, {});
}
let expired = false;
const safe = { available: () => true, encrypt: (s) => Buffer.from('enc:' + Buffer.from(s).toString('base64')), decrypt: (b) => Buffer.from(String(b).slice(4), 'base64').toString() };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-'));
const mk = () => R.create({ fetch: fakeFetch, dir, version: '1.0.99', safe, now: () => NOW, gap: 0, quick: false });   // the quick read has its own test (quick.test.js)

(async () => {
  // 1. parsing, in the engine's order
  const d = R.parseDaily({ closingPriceDaily: [day(SESSION, 1100), day(20261216, 1000), { dEven: 20261215, pClosing: 0 }] });
  ok(d.length === 2 && d[0][0] === 20261216 && d[1][4] === 1100 && d[1][6] === 1095 && d[1][9] === 30, 'daily rows: oldest first, no-close rows dropped, fields in fetch-recent order');
  ok(JSON.stringify(R.parseTgju({ data: [['', '', '', '<b>1,234</b>', '', '', '1405/09/26', '2026/12/17']] })) === '[[20261217,1234]]', 'TGJU row: gregorian date and close, tags and commas removed');
  ok(R.depthFor(20261208, SESSION) === 14 && R.depthFor(20261216, SESSION) === 10 && R.depthFor(20260101, SESSION) === 60 && R.depthFor(null, SESSION) === 60,
    'rows asked per name: the days after the engine\'s last session and 5 more, 10 to 60; the full 60 when that session is unknown');
  ok(R.tehran(Date.UTC(2026, 11, 17, 9, 0)).min === 12 * 60 + 30 && R.tehran(Date.UTC(2026, 11, 17, 21, 0)).ymd === 20261218, 'Tehran clock is UTC+03:30, date rolls over at 20:30 UTC');

  // 2. nothing happens without a token
  let r = mk();
  await r.cycle();
  ok(!calls.length && r.status().why, 'no token: no request at all');

  // 3. the token: a bad one is refused and not kept; a good one is kept encrypted
  await assert.rejects(r.setToken('hello'), /github_pat_/); n++; console.log('PASS a text that is not a token is refused');
  await assert.rejects(r.setToken('github_pat_' + 'y'.repeat(30)), /۴۰۱/); n++; console.log('PASS a token GitHub refuses is not kept');
  ok(!r.hasToken(), 'nothing stored after refusals');
  const noSafe = R.create({ fetch: fakeFetch, dir, safe: { available: () => false }, now: () => NOW, gap: 0 });
  await assert.rejects(noSafe.setToken('github_pat_' + 'x'.repeat(30)), /رمزگذاری/); n++; console.log('PASS without OS encryption the token is not kept at all');
  await r.setToken('github_pat_' + 'x'.repeat(30));
  const raw = fs.readFileSync(path.join(dir, 'token.bin'), 'utf8');
  ok(r.hasToken() && raw.indexOf('github_pat_') < 0, 'token kept, not in plain text');
  ok(fs.readFileSync(path.join(dir, 'status.json'), 'utf8').indexOf('github_pat_') < 0, 'token not in the status file');

  // 4. before 13:00 Tehran on the session day nothing is read
  NOW = Date.UTC(2026, 11, 17, 8, 0); calls.length = 0;
  let out = await r.cycle();
  ok(/بسته نشده/.test(out.skipped) && !calls.some((c) => /ClosingPrice/.test(c.url)), 'session still open: no prices read');

  // 5. after the close: read, store, send, remove the older relay file, start the engine
  NOW = Date.UTC(2026, 11, 17, 11, 30); calls.length = 0;
  out = await r.cycle();
  const st = r.status();
  ok(st.read && st.read.session === SESSION && st.read.asked === 4 && st.read.ok === 3 && st.read.failed === 1, 'codes from codes.json and all.json (invalid code dropped), one name failed');
  ok(!st.read.complete, 'a read with a failed name is not complete, so the next cycle reads again');
  ok(uploads.length === 1 && /^relay-20261217-\d{8}T\d{6}\.json\.gz$/.test(uploads[0].name), 'one file uploaded, named by session and time');
  const B = JSON.parse(zlib.gunzipSync(uploads[0].body));
  ok(B.session === SESSION && B.px['11111'].length === 2 && B.px['11111'][1][0] === SESSION && B.fail['33333'] && B.atSession === 3, 'bundle: rows per name, the failure, names at the session');
  ok(B.index.length === 2 && B.tgju.geram18[0][1] === 12500000 && !B.tgju.ons, 'bundle: total index and the TGJU series that answered');
  ok(deleted.length === 1 && deleted[0] === 1, 'older relay file removed after the new one is up; other files kept');
  ok(dispatched.length === 1 && dispatched[0].ref === 'claude/iran-stock-signals-excel-guqwon' && dispatched[0].inputs.via === 'altis-relay', 'cloud engine started on the default branch');
  ok(out.sent && !st.pending, 'nothing left waiting');
  const tokCalls = calls.filter((c) => c.auth).map((c) => new URL(c.url).hostname);
  ok(tokCalls.length && tokCalls.every((h) => h === 'api.github.com' || h === 'uploads.github.com'), 'the token goes only to api.github.com and uploads.github.com');

  const dq = calls.filter((c) => /GetClosingPriceDailyList/.test(c.url));
  ok(new Set(dq.map((c) => c.url)).size === 4 && dq.every((c) => /\/14$/.test(c.url)), 'only the new sessions are asked: 14 rows per name (engine holds up to 2026-12-08), not 60');
  ok(st.progress && st.progress.market && st.progress.market.of === 4 && st.progress.market.done === 4 && st.progress.market.step === 'sent', 'progress: every name counted, the last step shown');
  ok(fs.existsSync(path.join(dir, 'part.json')), 'what was read is kept on this computer');

  // 5b. the next cycle of the same session reads only the name that failed; the three it already has are kept
  calls.length = 0; uploads.length = 0;
  out = await r.cycle();
  const dq2 = calls.filter((c) => /GetClosingPriceDailyList/.test(c.url));
  ok(dq2.length && dq2.every((c) => /\/33333\//.test(c.url)), 'same session again: only the missing name is read, not all of them from the start');
  const B2 = JSON.parse(zlib.gunzipSync(uploads[0].body));
  ok(B2.px['11111'] && B2.px['44444'] && B2.kept === 3 && B2.ok === 3 && r.status().progress.market.kept === 3, 'the names already read are in the new file and counted as kept');

  // 6. store and forward: GitHub not ready → the file waits; next time it is sent
  released = false; uploads.length = 0;
  out = await r.cycle();
  ok(out.sendErr && /altis-relay/.test(out.sendErr) && r.status().pending, 'release missing: the new read waits on this computer');
  released = true;
  out = await r.cycle();
  ok(uploads.length >= 1 && !r.status().pending, 'sent once GitHub is ready');

  // 7. TSETMC unreachable (VPN on, or outside Iran): an error, nothing sent, nothing lost
  tseUp = false; uploads.length = 0;
  out = await r.cycle();
  ok(out.readErr && !uploads.length && r.status().read.session === SESSION, 'TSETMC down: error kept, previous read kept, nothing sent');

  // 7b. a complete read made by a version that did not read the option watch is read again; a complete read with it is not
  tseUp = true; const sf = path.join(dir, 'status.json'), saved = JSON.parse(fs.readFileSync(sf, 'utf8'));
  fs.writeFileSync(sf, JSON.stringify(Object.assign({}, saved, { read: { session: SESSION, complete: true, ok: 3, asked: 3 } })));
  calls.length = 0; out = await mk().readNow();
  ok(!out.skipped && calls.some((c) => /ClosingPrice/.test(c.url)), 'old read without options: the session is read again');
  fs.writeFileSync(sf, JSON.stringify(Object.assign({}, saved, { read: { session: SESSION, complete: true, ok: 3, asked: 3, options: 0 } })));
  calls.length = 0; out = await mk().readNow();
  ok(!out.skipped && calls.some((c) => /GetMarketWatch/.test(c.url)), 'old read without the market read (live): the session is read again, with the market watch');
  ok(!!out.read.live === !!JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, out.read.file)))).live, 'the market read is in the file the cloud receives (bundle.live) when TSETMC answered it');
  fs.writeFileSync(sf, JSON.stringify(Object.assign({}, saved, { read: { session: SESSION, complete: true, ok: 3, asked: 3, options: 0, live: true } })));
  calls.length = 0; out = await mk().readNow();
  ok(/قبلاً کامل/.test(out.skipped) && !calls.some((c) => /ClosingPrice/.test(c.url)), 'complete read with the option watch and the market read: not read again');
  fs.writeFileSync(sf, JSON.stringify(saved));

  // 8. clearing the token stops everything
  tseUp = true; r.clearToken(); calls.length = 0;
  await r.cycle();
  ok(!r.hasToken() && !calls.length, 'token cleared: no more requests');

  // putFile: only the two Codal files, through the Contents API on the branch, retried when another commit moved the file
  {
    const RP = mk();
    await assert.rejects(RP.putFile('hub/data/actiondesk.json', '{}'), /منتشر نمی‌شود/); n++; console.log('PASS putFile refuses any other file');
    await RP.setToken('github_pat_' + 'x'.repeat(30));
    await RP.putFile('hub/data/codal.json', '{"a":"کدال"}', 'data: codal from Altis');
    ok(repoFiles['hub/data/codal.json'] && JSON.parse(repoFiles['hub/data/codal.json'].text).a === 'کدال' && repoFiles['hub/data/codal.json'].branch === 'claude/iran-stock-signals-excel-guqwon', 'putFile writes the file on the platform branch');
    putRace = 1; await RP.putFile('hub/data/codal.json', '{"a":2}');
    ok(JSON.parse(repoFiles['hub/data/codal.json'].text).a === 2, 'putFile reads the new version and tries again after a conflict');
  }
  // a token GitHub no longer accepts (expired): the app is told at once, the status keeps it, a good send clears it
  {
    const told = [];
    const RA = R.create({ fetch: fakeFetch, dir, version: '1.0.99', safe, now: () => NOW, gap: 0, onAuthFail: (why, st) => told.push(st) });
    await RA.setToken('github_pat_' + 'x'.repeat(30));
    expired = true;
    await assert.rejects(RA.putFile('hub/data/codal.json', '{"a":3}'), /HTTP 401/);
    ok(told.length === 1 && told[0] === 401 && RA.status().authErr && RA.status().authErr.status === 401, 'an expired token: onAuthFail is called and the status keeps the reason');
    expired = false; await RA.putFile('hub/data/codal.json', '{"a":4}');
    ok(!RA.status().authErr, 'a send that works again clears the token error');
  }
  // a private file of a draft release: found by its tag in the list, taken through GitHub's redirect, the token never sent to the file store
  {
    const seen = [], tk = 'github_pat_' + 'x'.repeat(30); let store = 'https://release-assets.githubusercontent.com/x?sig=1', draft = true, asks = 0;
    const f = async (url, o) => { const u = new URL(url), auth = o && o.headers && o.headers.Authorization; seen.push([u.hostname, !!auth]);
      if (u.hostname === 'release-assets.githubusercontent.com') return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
      if (/releases\/77$/.test(u.pathname)) { asks++; return res(200, { id: 77, tag_name: 'codal-private', assets: [{ id: 5, name: 'codal-list.json.gz' }] }); }
      if (/releases$/.test(u.pathname)) return res(200, draft ? [{ id: 1, tag_name: 'other' }, { id: 77, tag_name: 'codal-private', draft: true, assets: [{ id: 5, name: 'codal-list.json.gz' }] }] : []);
      return fakeFetch(url, o); };
    const dirP = fs.mkdtempSync(path.join(os.tmpdir(), 'priv-')), red = [], P = R.create({ fetch: f, redirect: async (u, h) => { red.push([u, h.Authorization]); return store; }, dir: dirP, safe, now: () => NOW, gap: 0, quick: false });
    await assert.rejects(P.privateFile('codal-private', 'codal-list.json.gz'), /توکن/); await P.setToken(tk);
    const b1 = await P.privateFile('codal-private', 'codal-list.json.gz'); await P.privateFile('codal-private', 'codal-list.json.gz');
    ok(Buffer.isBuffer(b1) && b1.length === 3 && asks === 1 && red.every((x) => /releases\/assets\/5$/.test(x[0]) && x[1] === 'Bearer ' + tk) && seen.every(([h, a]) => h !== 'release-assets.githubusercontent.com' || !a), 'private file: from the draft release, and the token goes to GitHub only');
    ok(await P.privateFile('codal-private', 'nope.gz') === null, 'private file: not there yet is not an error');
    store = 'https://evil.example/x'; await assert.rejects(P.privateFile('codal-private', 'codal-list.json.gz'), /ناشناخته/); ok(true, 'private file: any other address is refused');
    fs.rmSync(dirP, { recursive: true, force: true });
  }
  console.log('\n' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
