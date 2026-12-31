// Altis: follows every session from its close to the published list, and does the step that was missed (market-chain.yml).
//
// Why (Amir, 2026-12-26): the list of a session depended on a chain nobody watched. The Windows app or the phone sends the session's file and
// asks the engine to run; if that request failed, or the engine refused the file, nothing happened until the engine's evening slots, the option
// orders waited for their own evening slot, and the page could only show 0. This job looks every two minutes, from 12:35 to midnight
// Tehran and again before the next open:
//   - a session's file is there and the engine has not run on it        → starts market-engine.yml (up to 3 times, 10 minutes apart)
//   - the list is built but the option orders are of an earlier session → starts opt-features.yml
//   - everything is built                                               → checks the published files (market/chain.js, check) and the files the
//                                                                          page really serves; asks GitHub to build the page again when they lag
//   - the device in Iran reported a closed day                          → records it, so no list is awaited for that day
//   - the desk is new but the published page data is of an older one     → starts market-forecast.yml, which builds forecast.json again from the
//                                                                          newest files (2026-12-29: another job had put the old list back)
// It writes what it sees to market/data/chain.json: the page, the Windows app and the bot show that stage instead of a bare 0, and warn when
// the list is late (18:00, and from 07:30 before the next open). No check of the engine is loosened: a refused file stays refused.
// It cannot make a session's prices appear. Since 2026-12-26 the engine reads them from BrsApi by itself; when BrsApi fails, the Windows app or the phone
// has to be online once, because TSETMC answers only a device in Iran.
//
//   node scripts/market/chain.mjs            follow the day (CHAIN_BUDGET_MIN, default 330)
//   node scripts/market/chain.mjs --once     one look, print the decision, start nothing, write nothing
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { asBuilt } from './forecast.mjs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const C = require(path.join(ROOT, 'market', 'chain.js')), J = require(path.join(ROOT, 'market', 'jcal.js'));
const BR = 'claude/iran-stock-signals-excel-guqwon', DATA = 'altis-relay-data', OUT = 'market/data/chain.json', MIN = 6e4;
// what a new build of forecast.json from the published desk can put right
const REBUILD = new Set(['no-file', 'old-list', 'count']);
export const TRIES = 3, GAP = 10 * MIN, GRACE = 1 * MIN;

// relay-20261226-20261226T100512.json.gz → {name, kind, session, at (ms)}
export function parseName(name) {
  const m = /^(relayw?)-(\d{8})-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)\.json\.gz$/.exec(name || ''); if (!m) return null;
  return { name, kind: m[1], session: +m[2], at: Date.UTC(+m[3], m[4] - 1, +m[5], +m[6], +m[7], +m[8]) };
}

/* the state of the chain → the stage and what to do. Pure.
 * s = {files: [parseName + up (ms the file arrived)], desk: yyyymmdd, status: desk-status.json, cal, opt: yyyymmdd of the option orders, runs: [{id, status,
 *      conclusion, at}] of the engine, replay: chain-replay.json (the nightly test), optRuns, pageRuns (market-forecast.yml), closed: [yyyymmdd], prev: chain.json before, problems: [] | null (null = not checked yet)}
 * → {j: the next chain.json, act: ['engine' | 'options' | 'verify' | 'page']} */
export function decide(s, now) {
  // a day a device reported as closed is not closed once a file of that day is here: the prices win
  const traded = new Set((s.files || []).filter(Boolean).map((f) => f.session).concat(s.desk || []));
  const closed = [...new Set([...((s.prev && s.prev.closed) || []), ...(s.closed || [])])].filter((d) => J.gd(d) != null && !traded.has(d)).sort((a, b) => a - b).slice(-30);
  const base = { now, cal: s.cal, closed }, k = C.due(base), due = J.toG(k), act = [];
  const j = { v: 1, at: new Date(now).toISOString(), due, desk: s.desk || null, opt: s.opt || null, stage: 'wait', file: null, run: null, why: null, problems: [], closed, replay: s.replay ? { ok: s.replay.ok !== false, at: s.replay.at, why: s.replay.why || null } : null };
  const F = (s.files || []).filter((f) => f && f.session > (s.desk || 0)).sort((a, b) => b.session - a.session || (b.up || b.at) - (a.up || a.at))[0] || null;
  if (s.desk && s.desk >= due) {
    j.stage = 'ready';
    if (!(s.opt >= s.desk)) {
      const R = (s.optRuns || []).filter((r) => r.at > now - 3 * 36e5), live = R.some((r) => r.status !== 'completed'), last = Math.max(0, ...R.map((r) => r.end || r.at));
      if (!live && R.filter((r) => r.mine !== false).length < 6 && now - last > GAP) act.push('options');
    }
    if (s.problems == null) act.push('verify'); else { j.problems = s.problems; if (s.problems.some((p) => p.code !== 'options' && p.code !== 'page')) { j.stage = 'bad'; j.why = s.problems.map((p) => p.why).join('؛ '); }
      if (s.problems.some((p) => REBUILD.has(p.code))) {
        const R = (s.pageRuns || []).filter((r) => r.at > now - 3 * 36e5), last = Math.max(0, ...R.map((r) => r.end || r.at));
        if (!R.some((r) => r.status !== 'completed') && R.length < 6 && now - last > GAP / 2) act.push('page');
      } }
    return { j, act };
  }
  if (!F) {
    // no file from Iran is needed when the engine reads the session from BrsApi itself (desk/brs-in.mjs, started by brsclose.mjs): market/data/brs.json
    // names the closed session it accepted, and its run is going, so the page says «being built» and does not ask for a device
    const here = !!(s.brs && s.brs.ok && s.brs.session === due);
    const r = here && (s.runs || []).find((x) => x.status !== 'completed'); if (r) { j.stage = 'build'; j.run = { id: r.id, at: new Date(r.at).toISOString(), n: 1 }; }
    return { j, act };
  }
  const up = F.up || F.at, R = (s.runs || []).filter((r) => r.at >= up - 30e3).sort((a, b) => b.at - a.at), live = R.find((r) => r.status !== 'completed'), ended = R.filter((r) => r.status === 'completed');
  j.file = { name: F.name, session: F.session, at: new Date(F.at).toISOString() };
  const st = s.status || {}, told = Date.parse(st.at) > up && st.ok === false;
  if (live) { j.stage = 'build'; j.run = { id: live.id, at: new Date(live.at).toISOString(), n: R.length }; return { j, act }; }
  const last = ended[0] ? (ended[0].end || ended[0].at) : 0;
  // the engine reads its files at the start of a run: a run that was already going when the file arrived may have missed it, so it does not count
  if (!ended.length ? now - up >= GRACE : ended.length < TRIES && now - last >= GAP) act.push('engine');
  if (ended.length) { j.stage = act.length ? 'build' : 'refused'; j.run = { id: ended[0].id, at: new Date(act.length ? now : ended[0].at).toISOString(), n: ended.length };
    j.why = told ? String(st.fa || st.why || '').replace(/^میز اقدام امروز منتشر نشد: /, '') : 'موتور اجرا شد ولی فهرست این جلسه را نساخت'; }
  else { j.stage = 'build'; j.run = { id: null, at: new Date(now).toISOString(), n: 0 }; }
  return { j, act };
}
// what makes a new commit worth it: everything the reader sees, not the hour of the last look
export const keyOf = (j) => JSON.stringify([j.due, j.desk, j.opt, j.stage, j.file && j.file.name, j.run && [j.run.id, j.run.n], j.why, j.problems, j.closed, j.replay]);
// the day's work is finished: nothing to follow until the next close
export function finished(j, now) { return j.stage === 'ready' && j.opt >= j.desk && !j.problems.length && !(C.sessions({ closed: j.closed }).is(C.tn(now).jdn) && C.tn(now).min >= 12 * 60 + 20 && C.tn(now).min < C.CLOSED); }

/* ---------- the job ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'pipe'] });
const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return null; } };
async function main() {
  const repo = process.env.GITHUB_REPOSITORY || 'amir6990/Signal', token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN, once = process.argv.includes('--once');
  const t0 = Date.now(), budget = (+process.env.CHAIN_BUDGET_MIN || 330) * MIN, say = (t) => console.log(new Date().toISOString().slice(11, 19) + 'Z ' + t);
  const api = async (m, p, body) => {
    const r = await fetch('https://api.github.com/repos/' + repo + '/' + p, { method: m, signal: AbortSignal.timeout(30e3), headers: Object.assign({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, token ? { Authorization: 'Bearer ' + token } : {}, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404) return null; if (!r.ok) throw new Error(m + ' ' + p + ' → HTTP ' + r.status); return r.status === 204 ? {} : r.json();
  };
  const runsOf = async (wf) => (((await api('GET', 'actions/workflows/' + wf + '/runs?per_page=15')) || {}).workflow_runs || []).map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, at: Date.parse(r.created_at), end: Date.parse(r.updated_at) }));
  const text = async (p) => { const f = await api('GET', 'contents/' + p + '?ref=' + DATA); try { return f && JSON.parse(Buffer.from(f.content || '', 'base64').toString('utf8')); } catch { return null; } };
  let checked = null, built = 0;
  async function look() {
    const now = Date.now(); if (!once) { git('fetch', '-q', '--depth', '1', 'origin', BR); git('reset', '-q', '--hard', 'FETCH_HEAD'); }
    const rel = await api('GET', 'releases/tags/altis-relay'), dir = await api('GET', 'contents/relay?ref=' + DATA), prev = rd(OUT);
    const files = ((rel && rel.assets) || []).map((a) => Object.assign(parseName(a.name) || {}, { up: Date.parse(a.updated_at) })).filter((f) => f.name).concat((Array.isArray(dir) ? dir : []).map((f) => parseName(f.name)).filter(Boolean));
    const F = rd('market/data/forecast.json'), L = rd('market/data/optledger.json'), desk = rd('market/data/engine/actiondesk.json'), A = desk && desk.stores && desk.stores['hub.actiondesk.v1'];
    const cd = await text('phone/closed.json'), closed = cd ? (cd.days || [cd.day]).filter(Boolean) : [];
    const day = C.ymd(A && A.meta && A.meta.asOf), opt = C.ymd(L && L.asOf);
    const S = { files, desk: day, status: rd('market/data/engine/desk-status.json'), cal: F && F.cal, opt, runs: await runsOf('market-engine.yml'), optRuns: await runsOf('opt-features.yml'), closed, prev, problems: null, brs: rd('market/data/brs.json'), replay: rd('market/data/chain-replay.json') };
    let D = decide(S, now);
    if (D.act.includes('verify')) {
      const P = C.check({ F: asBuilt(F), L, desk }, day), key = day + '|' + (F && F.builtAt) + '|' + opt;
      if (!P.length || P.every((p) => p.code === 'options')) { if (!checked || checked.key !== key || !checked.ok) checked = { key, ok: await served(F, L, now), t: checked && checked.key === key ? checked.t : now }; if (!checked.ok) P.push({ code: 'page', why: 'فایل تازه هنوز روی صفحه نرسیده است' }); }
      S.problems = P; if (P.length) S.pageRuns = await runsOf('market-forecast.yml'); D = decide(S, now); D.act = D.act.filter((a) => a !== 'verify');
    }
    return Object.assign(D, { prev });
  }
  // the page itself: the files GitHub Pages serves, not the ones in the repository. A build that lags ten minutes is asked for again
  async function served(F, L, now) {
    try {
      const g = async (f) => { const r = await fetch('https://amir6990.github.io/Signal/market/data/' + f + '?t=' + Date.now(), { signal: AbortSignal.timeout(30e3), cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
      const a = await g('forecast.json'), b = await g('optledger.json');
      if (a.src.desk.dataThrough === F.src.desk.dataThrough && a.orders.length === F.orders.length && b.asOf === L.asOf) return true;
      say('the page still serves ' + a.src.desk.dataThrough + ' / options ' + b.asOf);
    } catch (e) { say('page not read: ' + e.message); }
    if (checked && now - checked.t > 10 * MIN && now - built > 10 * MIN && !once) { built = now; try { await api('POST', 'pages/builds', {}); say('asked GitHub Pages to build again'); } catch (e) { say('page build: ' + e.message); } }
    return false;
  }
  async function start(wf, inputs) { await api('POST', 'actions/workflows/' + wf + '/dispatches', Object.assign({ ref: BR }, inputs && { inputs })); say('started ' + wf); }
  function publish(j) {
    fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify(j) + '\n'); git('add', OUT);
    git('-c', 'user.name=market-chain', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-q', '-m', 'data: list of ' + j.due + ' ' + j.stage + ' [skip ci]');
    for (let i = 0; i < 4; i++) { try { git('push', '-q', 'origin', 'HEAD:' + BR); return true; } catch { try { git('fetch', '-q', '--depth', '20', 'origin', BR); git('rebase', '-q', '-X', 'theirs', 'FETCH_HEAD'); } catch { try { git('rebase', '--abort'); } catch { /* none */ } return false; } } }
    return false;
  }
  for (;;) {
    let j = null;
    try {
      const D = await look(); j = D.j; say(j.stage + ' · due ' + j.due + ' · desk ' + j.desk + ' · options ' + j.opt + (j.file ? ' · file ' + j.file.name : '') + (D.act.length ? ' · ' + D.act.join(', ') : '') + (j.why ? ' · ' + j.why : '') + (j.problems.length ? ' · ' + j.problems.map((p) => p.code).join(', ') : ''));
      if (once) { console.log(JSON.stringify(j, null, 1)); return; }
      for (const a of D.act) { try { if (a === 'engine') await start('market-engine.yml', { via: 'market-chain' }); if (a === 'options') await start('opt-features.yml', { via: 'market-chain' }); if (a === 'page') await start('market-forecast.yml'); } catch (e) { say('NOT started (' + a + '): ' + e.message); } }
      if (!D.prev || keyOf(D.prev) !== keyOf(j)) say(publish(j) ? 'published ' + j.stage : 'chain.json not pushed; tried again at the next look');
    } catch (e) { say('look failed: ' + String(e.message || e).slice(0, 300)); if (once) { process.exitCode = 1; return; } }
    if (j && finished(j, Date.now())) { say('nothing left to follow'); return; }
    const t = C.tn(Date.now()); if (Date.now() - t0 > budget || (t.min >= OPEN_MIN && t.min < 12 * 60)) { say('end of this leg'); return; }
    await sleep(2 * MIN);
  }
}
const OPEN_MIN = 9 * 60;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
