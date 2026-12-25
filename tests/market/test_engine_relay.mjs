// The cloud engine's use of the Altis relay (scripts/market/engine/desk/relay-in.mjs), end to end with the real extend.py and
// check.py on a small panel built for this test. No network. The panel and the relay file are WRITTEN FOR THIS TEST.
// Usage: node tests/market/test_engine_relay.mjs   (needs python3 with numpy)
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { ingest, directOk, relayUsable } from '../../scripts/market/engine/desk/relay-in.mjs';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const ENG = 'scripts/market/engine/desk';
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'relayin-'));
const NOW = Date.parse('2026-12-17T12:00:00Z');   // 15:30 Tehran

// a panel of 40 names through 20261208, every name trading every day
const CODES = Array.from({ length: 40 }, (_, i) => String(10000 + i));
const DATES = [20261124, 20261125, 20261126, 20261129, 20261130, 20261201, 20261202, 20261203, 20261206, 20261207, 20261208,
  20261117, 20261118, 20261119, 20261120, 20261121, 20261122, 20261123, 20261115, 20261116, 20261114, 20261113].sort();
execFileSync('python3', ['-I', '-c', `
import numpy as np, sys
codes = np.array(sys.argv[2].split(','), dtype=object); dates = np.array([int(x) for x in sys.argv[3].split(',')], dtype=np.int64)
T, N = len(dates), len(codes); c = np.full((T, N), 1000, np.float32)
np.savez_compressed(sys.argv[1], dates=dates, codes=codes, ret=np.zeros((T, N), np.float32), close=c, op=c, hi=c + 5, lo=c - 5, val=np.full((T, N), 1e7, np.float32))
`, path.join(W, 'panel.npz'), CODES.join(','), DATES.join(',')]);
const st = JSON.parse(execFileSync('python3', ['-I', path.join(ENG, 'run/state.py'), path.join(W, 'panel.npz')], { encoding: 'utf8' }));
ok(st.last === 20261208 && st.codes.length === 40, 'state of the test panel: 40 names through 20261208');

const NEW = [20261209, 20261212, 20261213, 20261214, 20261215, 20261216];
const row = (d, c) => [d, c, c + 10, c - 10, c, c, c - 5, 1000, 1e7, 30];
function bundle(over) {
  const px = {}; for (const c of CODES) px[c] = [row(20261208, 1000), ...NEW.map((d, i) => row(d, 1010 + i))];
  return Object.assign({ v: 1, by: 'altis', app: '1.0.99', at: '2026-12-17T11:00:00Z', session: 20261216, codesFrom: 'market-state', k: ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'], px, fail: {} }, over || {});
}
function rec(report) { const d = fs.mkdtempSync(path.join(W, 'rec-')); fs.mkdirSync(path.join(d, 'px')); fs.writeFileSync(path.join(d, 'fetch-report.json'), JSON.stringify(report)); return d; }
const DOWN = { session: null, overviewError: 'fetch failed', stopped: 'no market overview', asked: 40, ok: 0, failed: 0 };
function check(recDir) {
  execFileSync('python3', ['-I', path.join(ENG, 'run/extend.py'), path.join(W, 'panel.npz'), path.join(recDir, 'px'), path.join(recDir, 'new.npz')]);
  const r = spawnSync('python3', ['-I', path.join(ENG, 'check.py'), 'data', path.join(W, 'panel.npz'), path.join(recDir, 'new.npz'), path.join(recDir, 'fetch-report.json')], { encoding: 'utf8', env: Object.assign({}, process.env, { CHECK_NOW: '202612171530' }) });
  return { code: r.status, out: JSON.parse(r.stdout.trim().split('\n').pop()) };
}

// 1. when to use it
ok(!directOk(DOWN) && !directOk({ session: 20261216, stopped: 'time budget', asked: 40, failed: 0 }) && !directOk({ session: 20261216, asked: 40, failed: 3 }), 'direct read counted failed: no overview, a time stop, more than 5% names failed');
ok(directOk({ session: 20261216, asked: 40, failed: 2 }) && directOk({ session: 20261208, stopped: 'no session after 20261208', asked: 40, failed: 0 }), 'direct read fine: 5% or fewer failed, or simply no new session');
ok(/too long ago/.test(relayUsable(bundle({ at: '2026-12-10T00:00:00Z' }), 20261208, NOW)), 'a relay read more than 5 days ago is not used');
ok(/no session after/.test(relayUsable(bundle({ session: 20261208 }), 20261208, NOW)), 'a relay without a session after the panel is not used');
ok(/out of range/.test(relayUsable(bundle({ session: 20261230 }), 20261208, NOW)), 'a relay dated in the future is not used');
ok(/layout/.test(relayUsable(bundle({ k: ['date'] }), 20261208, NOW)) && /not an Altis/.test(relayUsable({ v: 1 }, 20261208, NOW)), 'a file of another shape is not used');

// 2. direct read fine: the relay is ignored and nothing is rewritten
let d = rec({ session: 20261216, asked: 40, ok: 40, failed: 0 });
let r = ingest(st, d, bundle(), 'x', NOW);
ok(!r.used && JSON.parse(fs.readFileSync(path.join(d, 'fetch-report.json'))).ok === 40, 'direct read wins');

// 3. TSETMC down on the runner, full relay: six sessions appended and every check passes
d = rec(DOWN);
r = ingest(st, d, bundle(), 'relay-20261216-x.json.gz', NOW);
ok(r.used && r.report.source === 'altis-relay' && r.report.asked === 40 && r.report.failed === 0 && r.report.session === 20261216, 'relay used: report in fetch-recent shape, marked as from the Altis relay');
let c = check(d);
ok(c.code === 0 && c.out.ok && JSON.stringify(c.out.new) === JSON.stringify(NEW), 'extend.py + check.py: the six missed sessions appended and accepted: ' + c.out.why);

// 4. the relay lacks 5 of 40 names (12.5%): check.py refuses to publish, as for a partial direct read
const part = bundle(); for (const x of CODES.slice(0, 5)) delete part.px[x]; part.fail[CODES[0]] = 'HTTP 500';
d = rec(DOWN); r = ingest(st, d, part, 'p', NOW);
ok(r.used && r.report.failed === 5 && /relay: HTTP 500/.test(r.report.failures[CODES[0]]) && r.report.failures[CODES[1]] === 'not in the Altis relay', 'missing names counted as failed, with the reason');
c = check(d);
ok(c.code === 1 && c.out.code === 'fetch', 'check.py refuses a relay with too many missing names');

// 5. rows after the relay's own session, or malformed rows, never enter the panel
const odd = bundle(); odd.px[CODES[0]].push(row(20261217, 2000)); odd.px[CODES[1]].push([20261216, 'x', 1, 1, 1, 1, 1, 1, 1, 1]);
d = rec(DOWN); r = ingest(st, d, odd, 'o', NOW);
const z = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(d, 'px', CODES[0] + '.json.gz'))));
ok(z.r[z.r.length - 1][0] === 20261216 && z.insCode === CODES[0], 'a row dated after the relay session is dropped');
c = check(d);
ok(c.code === 0 && c.out.new[c.out.new.length - 1] === 20261216, 'the panel ends at the relay session');

// 6. a relay naming an old session over a down runner is not used, so check.py still reports the failure honestly
d = rec(DOWN); r = ingest(st, d, bundle({ session: 20261208 }), 'old', NOW);
ok(!r.used && JSON.parse(fs.readFileSync(path.join(d, 'fetch-report.json'))).session === null, 'stale relay: the direct report stays, nothing invented');

// 5. 2026-12-21: the daily lists had no row for the file's own session (read at 14:02 Tehran on 1405/09/30)
// the same file, rows only through 20261215, session 20261216
const early = () => { const b = bundle(); for (const c of CODES) b.px[c] = b.px[c].filter((x) => x[0] < 20261216); return b; };
// TSETMC's market watch, as GetMarketWatch answers (the fields live.mjs reads): yesterday's close py = the name's 20261215 close (1014)
const watchOf = (over) => ({ marketwatch: CODES.map((c, i) => Object.assign({ insCode: c, lva: 'n' + i, csv: '', pf: 1016, pmx: 1030, pmn: 1010, pcl: 1020, pdv: 1021, py: 1014, qtj: 5000, qtc: 5.1e6, ztt: 40, pMax: 1060, pMin: 960, ztd: 1e9, blDs: [] }, over ? over(c, i) : {})) });
const liveAt = (at, mw, ovd) => ({ at, o1: { marketOverview: { marketActivityDEven: ovd || 20261216 } }, mw });
d = rec(DOWN); r = ingest(st, d, Object.assign(early(), { live: liveAt('2026-12-17T11:00:00Z', watchOf()) }), 'mw', NOW); c = check(d);
ok(r.used && r.report.watch.used === 40 && !r.report.through && c.code === 0 && c.out.new.slice(-1)[0] === 20261216, 'the session\'s rows come from the market watch when the daily lists lack them: ' + c.out.why);
const zw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(d, "px", CODES[0] + ".json.gz"))));
ok(JSON.stringify(zw.r[zw.r.length - 1]) === JSON.stringify([20261216, 1016, 1030, 1010, 1020, 1021, 1014, 5000, 5.1e6, 40]), 'the row from the market watch: open, high, low, close, last, yesterday, volume, value, trades');
d = rec(DOWN); r = ingest(st, d, early(), 'old-app', NOW); c = check(d);
ok(r.used && r.report.through === 20261215 && c.code === 0 && c.out.new.slice(-1)[0] === 20261215 && c.out.behind && c.out.behind.session === 20261216, 'no market watch (an older app): published through the last complete session, and said so');
d = rec(DOWN); r = ingest(st, d, Object.assign(early(), { live: liveAt('2026-12-17T11:00:00Z', watchOf(() => ({ py: 1009 }))) }), 'stale-mw', NOW);
ok(r.report.watch.used === 0 && /does not continue/.test(r.report.watch.why) && r.report.through === 20261215, 'a market watch whose yesterday closes do not match the daily lists is not used');
d = rec(DOWN); r = ingest(st, d, Object.assign(early(), { at: '2026-12-16T08:00:00Z', live: liveAt('2026-12-16T08:00:00Z', watchOf()) }), 'open', NOW);
ok(r.report.watch.used === 0 && /before the session closed/.test(r.report.watch.why), 'a market watch read before 13:00 Tehran on the session day is not used');
d = rec(DOWN); r = ingest(st, d, Object.assign(early(), { live: liveAt('2026-12-17T11:00:00Z', watchOf((c, i) => (i < 30 ? { ztt: 0 } : {}))) }), 'thin', NOW); c = check(d);
ok(r.report.watch.used === 10 && c.code === 1 && c.out.code === 'coverage', 'a session that only a few names traded in the market watch still fails the coverage check');

// a closed day (1405/10/01): the overview names the day as its session with no trade at all; the panel already has the last
// day that traded, so this is no new session (3), not missing data
{
  const st2 = Object.assign({}, st, { last: 20261216 });
  const closed = bundle({ session: 20261217, at: '2026-12-17T11:00:00Z', live: { o1: { marketOverview: { marketActivityDEven: 20261217, marketActivityZTotTran: 0 } } } });
  const dd = rec(DOWN); const rr = ingest(st2, dd, closed, 'closed', NOW);
  ok(rr.used && rr.report.closedDay === true, 'a relay read on a closed day is marked closedDay');
  const op = bundle({ session: 20261217, at: '2026-12-17T11:00:00Z', live: { o1: { marketOverview: { marketActivityDEven: 20261217, marketActivityZTotTran: 12345 } } } });
  ok(ingest(st2, rec(DOWN), op, 'open', NOW).report.closedDay === false, 'a day with trades is not marked closed');
}
{ // a run with no new session replaces an earlier failure note (status.mjs quiet), in Jalali dates
  const Q = path.join(W, 'quiet'); fs.mkdirSync(Q, { recursive: true });
  const say = why => { fs.writeFileSync(path.join(Q, 'check-data.json'), JSON.stringify({ ok: false, code: why ? 'no-new-session' : 'session-open', why: why || 'open' })); return JSON.parse(execFileSync('node', ['scripts/market/engine/desk/status.mjs', 'quiet', Q], { encoding: 'utf8' })); };
  let q = say('TSETMC lists 20261222 as its session but nothing traded that day (market closed); the desk from 20261221 stays current');
  ok(q.ok === true && q.code === 'no-new-session' && /۱۴۰۵\/۱۰\/۰۱/.test(q.fa) && /بازار بسته/.test(q.fa), 'a closed day: status ok, with the closed date in Jalali');
  q = say('no session after 20261221 (TSETMC latest session 20261221)'); ok(q.ok === true && /اعلام نشده/.test(q.fa), 'no session yet: status ok, the desk is still the latest');
  q = say(null); ok(q.ok === true && q.code === 'session-open', 'session still open: status ok');
}
fs.rmSync(W, { recursive: true, force: true });
console.log('\nengine relay: ' + n + ' checks passed');
