// Altis: the whole way from a session's prices to the list on the page, done again every night on the last real session (market-replay.yml).
//
// Why (Amir, 2026-12-26): each part had its own tests, and the list still vanished on the first session after a holiday. This test takes the
// engine's own price panel, removes its last session, and brings that session back the way a phone or the Windows app sends it: quick file →
// relay-in.mjs → extend.py → check.py → scores, calibration, desk → forecast.json. Then it asks what Amir would have seen:
//   - the rebuilt list has exactly the buys that were published for that session
//   - from the close to the rebuild the page says «on its way», never a bare 0; after it the list is valid until 12:30 of the next session,
//     also when one, two or three holidays lie in between, and not a minute longer
//   - with a session missing in between, the quick file is refused (the panel is never extended across a hole)
// The result goes to market/data/chain-replay.json; market-chain.yml passes it on and the bot reports a failure. Nothing it builds is published.
// Usage: node scripts/market/replay.mjs <work dir with panel.npz and relay files> [--light]   (--light: without the models, about a minute)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { execFileSync, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { asBuilt } from './forecast.mjs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const J = require(path.join(ROOT, 'market', 'jcal.js')), C = require(path.join(ROOT, 'market', 'chain.js')), ENG = path.join(ROOT, 'scripts/market/engine/desk');
const W = path.resolve(process.argv[2] || '/tmp/replay'), LIGHT = process.argv.includes('--light');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), done = [], t0 = Date.now();
const step = (t) => { done.push(t); console.log('ok   ' + t + ' (' + Math.round((Date.now() - t0) / 1000) + 's)'); };
const must = (c, t) => { if (!c) throw new Error(t); };
const py = (args, o) => execFileSync('python3', ['-I', ...args], Object.assign({ encoding: 'utf8', maxBuffer: 256e6 }, o));
const tehran = (ymd, min) => Date.UTC(Math.floor(ymd / 1e4), Math.floor(ymd / 100) % 100 - 1, ymd % 100) + (min - 210) * 6e4;

// a session S as a phone sends it, from whatever the archive of sent files holds: the quick file itself, or a full file's own rows of S
export function quickOf(b, S) {
  if (b.kind === 'watch') return b.session === S ? b : null;
  const at = new Date(tehran(S, 13 * 60 + 2)).toISOString(), ov = { marketOverview: { marketActivityDEven: S, marketActivityHEven: 123000, marketActivityZTotTran: 1 } };
  if (b.session === S && b.live && b.live.mw) return Object.assign({}, b, { kind: 'watch', px: {}, idle: Object.keys(b.px || {}) });
  const mw = [], idle = [];
  for (const [c, rows] of Object.entries(b.px || {})) { const r = rows.find((x) => x[0] === S); if (!r) { idle.push(c); continue; }
    mw.push({ insCode: c, lva: c, csv: '27', pf: r[1], pmx: r[2], pmn: r[3], pcl: r[4], pdv: r[5], py: r[6], qtj: r[7], qtc: r[8], ztt: r[9], blDs: [] }); }
  if (mw.length < 300) return null;
  return { v: 1, by: 'altis', app: 'replay', kind: 'watch', at, session: S, k: b.k, px: {}, idle, fail: {}, index: (b.index || []).filter((x) => x[0] === S), tgju: {}, opt: { k: [], rows: [], ua: {} }, live: { at, o1: ov, mw: { marketwatch: mw } } };
}
const cut = (from, to, k) => py(['-c', 'import sys,numpy as np\nZ=np.load(sys.argv[1],allow_pickle=True);n=len(Z["dates"]);k=int(sys.argv[3])\nnp.savez_compressed(sys.argv[2],**{a:(Z[a][:n-k] if Z[a].ndim and Z[a].shape[0]==n else Z[a]) for a in Z.files})\nprint(int(Z["dates"][-1]),int(Z["dates"][n-k-1]))', from, to, String(k)]).trim().split(' ').map(Number);

function main() {
  const panel = path.join(W, 'panel.npz'), R = path.join(W, 'run'); fs.rmSync(R, { recursive: true, force: true }); fs.mkdirSync(path.join(R, 'rec', 'px'), { recursive: true });
  // 1. the panel without its last session, and that session as a quick file
  const [S, P] = cut(panel, path.join(R, 'p1.npz'), 1); cut(panel, path.join(R, 'p2.npz'), 2);
  let q = null; for (const f of fs.readdirSync(W).filter((x) => /^relayw?-.*\.json\.gz$/.test(x)).sort().reverse()) { try { q = quickOf(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(W, f)))), S); } catch (e) { console.log(f + ' unreadable: ' + e.message); } if (q) { console.log('session ' + S + ' from ' + f); break; } }
  if (!q) { console.log('::notice::no sent file holds session ' + S + '; only the page is checked'); page(S, null); return { S, full: false }; }
  const file = path.join(R, 'relayw-' + S + '-x.json.gz'); fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(q))); const now = { RELAY_IN_NOW: q.at };
  const failed = JSON.stringify({ session: null, overviewError: 'replay', asked: 0, failed: 0 });
  const take = (p) => { fs.writeFileSync(path.join(R, 'state.json'), py([path.join(ENG, 'run/state.py'), path.join(R, p)])); fs.writeFileSync(path.join(R, 'rec', 'fetch-report.json'), failed);
    return execFileSync('node', [path.join(ENG, 'relay-in.mjs'), path.join(R, 'state.json'), path.join(R, 'rec'), file], { encoding: 'utf8', env: Object.assign({}, process.env, now) }); };
  must(/not used/.test(take('p2.npz')), 'با یک جلسهٔ جاافتاده، فایل سریع باید رد می‌شد ولی پذیرفته شد'); step('with a session missing in between the quick file is refused');
  const said = take('p1.npz'); must(/: USED/.test(said), 'فایل جلسهٔ ' + S + ' پذیرفته نشد: ' + said.slice(0, 200)); step('the quick file of ' + S + ' is taken after ' + P);
  py([path.join(ENG, 'run/extend.py'), path.join(R, 'p1.npz'), path.join(R, 'rec/px'), path.join(R, 'new.npz')]);
  const ck = spawnSync('python3', ['-I', path.join(ENG, 'check.py'), 'data', path.join(R, 'p1.npz'), path.join(R, 'new.npz'), path.join(R, 'rec/fetch-report.json')], { encoding: 'utf8' });
  must(ck.status === 0, 'وارسی داده رد شد: ' + ck.stdout.slice(0, 200)); step('the engine\'s data checks pass');
  const same = JSON.parse(py(['-c', 'import sys,json,numpy as np\nA=np.load(sys.argv[1],allow_pickle=True);B=np.load(sys.argv[2],allow_pickle=True)\na=A["close"][-1];b=B["close"][-1];m=np.isfinite(A["ret"][-1])|np.isfinite(B["ret"][-1]);d=m&~(np.abs(a-b)<=1e-6*np.abs(a))\nprint(json.dumps({"n":int(m.sum()),"diff":int(d.sum())}))', panel, path.join(R, 'new.npz')]));
  must(same.diff <= 0.01 * same.n, 'قیمت پایانی ' + same.diff + ' نماد از ' + same.n + ' با پنل موتور یکی نیست'); step('closes of the session equal the engine\'s own (' + (same.n - same.diff) + ' of ' + same.n + ')');
  if (LIGHT) { page(S, null); return { S, full: false }; }
  // 2. the models and the desk, exactly as market-engine.yml runs them
  const env = Object.assign({}, process.env, { SCORES_LOCK: path.join(ENG, 'lock.json'), CALIB_LOCK: path.join(ENG, 'lock.json') }); fs.mkdirSync(path.join(R, 'out'));
  fs.writeFileSync(path.join(R, 'scores.log'), py([path.join(ENG, 'run/scores.py'), 'new.npz', 'scores.npz'], { cwd: R, env })); step('scores');
  py([path.join(ENG, 'run/calib.py'), 'new.npz', 'scores.npz', 'calib.npz', 'calib.json'], { cwd: R, env }); py([path.join(ENG, 'check.py'), 'model', 'scores.log', path.join(ENG, 'lock.json'), 'calib.json'], { cwd: R }); step('the rebuilt model is the live champion');
  const log = fs.readFileSync(path.join(ROOT, 'market/data/engine/desk-forecast-log.csv'), 'utf8'); fs.writeFileSync(path.join(R, 'out/forecast_log.csv'), log);
  py([path.join(ENG, 'run/deskbuild.py'), 'new.npz', 'out'], { cwd: R, env: Object.assign({}, process.env, { BOTH: '1', MKREF: path.join(ROOT, 'market/data/engine/ref.json'), MKMON: path.join(ROOT, 'market/data/engine/model-monitor.json') }) }); step('desk');
  page(S, rd(path.join(R, 'out/actiondesk.json'))); return { S, full: true };
}

// 3. what the page shows, at every hour that matters
function page(S, desk) {
  const pub = rd(path.join(ROOT, 'market/data/engine/actiondesk.json')), items = (D) => D.stores['hub.actiondesk.v1'].items.filter((x) => x.kind === 'buy').map((x) => x.sym).sort(), asOf = C.ymd(pub.stores['hub.actiondesk.v1'].meta.asOf);
  if (desk && asOf === S) { const a = items(desk), b = items(pub); must(JSON.stringify(a) === JSON.stringify(b), 'فهرست بازساخته ' + a.length + ' خرید دارد و فهرست منتشرشده ' + b.length + '؛ تفاوت: ' + a.filter((x) => !b.includes(x)).concat(b.filter((x) => !a.includes(x))).slice(0, 8).join('، ')); step('the rebuilt list equals the published one (' + a.length + ' buys)'); }
  const F = rd(path.join(ROOT, 'market/data/forecast.json')), L = rd(path.join(ROOT, 'market/data/optledger.json'));
  const bad = C.check({ F: asBuilt(F), L, desk: pub }, asOf).filter((p) => p.code !== 'options'); must(!bad.length, 'فهرست منتشرشده رد شد: ' + bad.map((p) => p.why).join('؛ ')); step('the published list is new, valid and complete');
  // the clock, over real sessions and with 0 to 3 holidays after the last one
  const s = F.cal.s.filter((x) => x <= asOf), D = J.gd(asOf), prev = s[s.length - 2] || asOf;
  for (let hol = 0; hol <= 3; hol++) {
    let k = D; const closed = []; for (let i = 0; i < hol; i++) { do k++; while (!J.trading(k)); closed.push(J.toG(k)); } let nx = k; do nx++; while (!J.trading(nx));
    const cal = { s, q: closed.map((d) => [J.toG(J.gd(d) - 1), d]) }, at = (day, min) => tehran(J.toG(day), min), v = (day, min, d, chain) => C.view({ now: at(day, min), cal, desk: d, chain });
    const ok = (day, min) => J.entry({ D, C: J.sessions(cal), A: null, now: at(day, min) }).ok, tag = hol + ' holidays: ';
    must(ok(nx, 600) && ok(nx, 749) && !ok(nx, 751), tag + 'مهلت فهرست تا ۱۲:۳۰ جلسهٔ بعد نیست');
    closed.forEach((d) => must(v(J.gd(d), 800, asOf).ready && !C.late({ now: at(J.gd(d), 1100), cal, desk: asOf }), tag + 'در روز تعطیل، فهرست تازه انتظار می‌رفت'));
    must(!v(nx, 781, asOf).ready && v(nx, 781, asOf).t && C.late({ now: at(nx, 1080), cal, desk: asOf }), tag + 'پس از پایان جلسه، نبودن فهرست تازه گفته نمی‌شد');
  }
  must(!C.view({ now: tehran(asOf, 13 * 60 + 5), cal: { s: s.slice(0, -1), q: [] }, desk: prev }).ready && C.view({ now: tehran(asOf, 14 * 60), cal: { s, q: [] }, desk: asOf }).ready, 'بین پایان جلسه و ساخت فهرست، صفحه مرحله را نمی‌گفت');
  step('the page says the stage at every hour, also after one, two and three holidays');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let out; try { const r = main(); out = { v: 1, ok: true, at: new Date().toISOString(), session: r.S, full: r.full, steps: done.length }; }
  catch (e) { const why = String(e.message || e).split('\n')[0].slice(0, 300); console.error('FAIL ' + (e.stderr ? String(e.stderr).slice(-1500) : '') + '\n' + why); out = { v: 1, ok: false, at: new Date().toISOString(), why, steps: done.length }; process.exitCode = 1; }
  fs.writeFileSync(path.join(W, 'chain-replay.json'), JSON.stringify(out) + '\n'); console.log(JSON.stringify(out));
}
