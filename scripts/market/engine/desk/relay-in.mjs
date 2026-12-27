// Daily desk job, step 1b: when TSETMC does not answer the runner, use the latest sessions that the Altis app read in Iran.
// Since 2026-12-16 19:44 UTC TSETMC and TGJU have not answered GitHub's runners; they do answer a computer in Iran. The Altis
// desktop app (market-desktop/relay.js) reads the same TSETMC lists as fetch-recent.mjs there and uploads them as
// relay-<session>-<time>.json.gz to the release "altis-relay".
// A session read from BrsApi by brs-in.mjs (by: 'brsapi', since 2026-12-17) comes in the same layout as a phone's quick read; since 2026-12-26 it is
// tried first and the files sent from Iran are the second source.
// Since 2026-12-25 a phone also sends a quick read (relayw-<session>-<time>.json.gz, kind 'watch': the market watch without daily lists).
// Usage: node relay-in.mjs <state.json> <rec dir with fetch-recent's output> [brsapi.json.gz] [relay.json.gz] [relayw.json.gz] [brs-report.json]
// The first file that is usable is used. brs-report.json: when no file has a new session and BrsApi says there is none, the run ends quietly.
// The direct read always wins. The relay file is used only when the direct read failed (no market overview, a stop other than
// "no session after the panel", or more than 5% of the names failed) AND the relay holds a closed session after the panel's last
// one AND it was read in the last 5 days. Then rec/px is rewritten from the relay for the panel's own names, and
// fetch-report.json counts every panel name the relay lacks as failed, so check.py applies the same coverage, session and
// history checks to it as to a direct read. Nothing here touches the repository.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { watch, MWK } from '../../live.mjs';

const K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
const MAX_AGE_DAYS = 5;
export function directOk(rep) {
  if (!rep || !rep.session) return false;
  if (rep.stopped && !/^no session after/.test(rep.stopped)) return false;
  return !(rep.asked && rep.failed > rep.asked * 0.05);
}
const ymd = (ms) => { const d = new Date(ms); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
// a bundle is usable when it is shaped as relay.js writes it, recent, and its session is a real past-or-today date
export function relayUsable(b, panelLast, nowMs) {
  if (!b || b.v !== 1 || (b.by !== 'altis' && b.by !== 'brsapi')) return 'not an Altis relay or BrsApi file';
  // brs-in.mjs proved continuity against one panel only: its file is for that panel and no other
  if (b.by === 'brsapi' && Number(b.indexPrev) !== Number(panelLast)) return 'BrsApi file was checked against panel ' + b.indexPrev + ', not ' + panelLast;
  if (JSON.stringify(b.k) !== JSON.stringify(K)) return 'unexpected row layout';
  const s = Number(b.session), at = Date.parse(b.at);
  if (!(s > 19000000 && s <= ymd(nowMs + 864e5))) return 'session date out of range: ' + b.session;
  if (!Number.isFinite(at) || nowMs - at > MAX_AGE_DAYS * 864e5 || at - nowMs > 36e5) return 'read too long ago: ' + b.at;
  if (s <= Number(panelLast)) return 'no session after ' + panelLast + ' in the relay (it has ' + s + ')';
  return null;
}
/* Today's row from the market watch (2026-12-21). TSETMC's per-name daily list (ClosingPrice/GetClosingPriceDailyList) does not
 * hold a session's row on the afternoon of that session: the relays read at 17:00 on 1405/09/28 and at 14:02 on 1405/09/30 had
 * no row for their own session in any name, so every run from 2026-12-19 on stopped at "session-mismatch" and the desk stayed at
 * 1405/09/25. The market watch (ClosingPrice/GetMarketWatch, bundle.live.mw, read in the same minute) holds the session's final
 * numbers for every name once trading has closed: the same fields as the daily list (open, high, low, close, last, yesterday's
 * close, volume, value, trades). A name without a row for the session gets it from there, only when:
 *   - the read was made after 13:00 Tehran on the session day, or on a later day (the overview still naming that session);
 *   - the market watch is from that session: its yesterday's close equals the name's last earlier close in the daily list for
 *     at least 90% of the names that can be compared (a watch left from the session before would fail this);
 *   - the name traded (trades > 0, close, high and yesterday's close > 0).
 * check.py then applies every check (coverage, session date, unchanged history) exactly as to a direct read. */
const TEHRAN_MIN = 210, CLOSED = 13 * 60, AGREE = 0.9;
const tehran = (ms) => { const d = new Date(ms + TEHRAN_MIN * 60e3); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
/* The quick read a phone sends (kind: 'watch', market/phonecore.js, 2026-12-25) has no daily lists. Its rows are the market watch, plus one
 * row for each followed name the watch leaves out (px; those that had not traded are listed in idle),
 * and the test that it continues the stored history is made against the panel itself (`close`, the panel's closes of its last session,
 * from state.py): yesterday's close in the watch must equal the panel's last close for at least 90% of the names that can be compared.
 * A session missing in between fails that test (most prices moved on the missing day), so the panel is never extended across a hole. */
export function watchRows(bundle, codes, close) {
  const L = bundle && bundle.live, s = Number(bundle && bundle.session);
  if (!L || !L.mw) return { rows: {}, why: 'no market watch in the relay file' };
  const ovd = Number(L.o1 && L.o1.marketOverview && L.o1.marketOverview.marketActivityDEven);
  if (ovd !== s) return { rows: {}, why: 'the market watch was read with session ' + ovd + ', not ' + s };
  const t = tehran(Date.parse(L.at || bundle.at));
  if (!(t.ymd > s || (t.ymd === s && t.min >= CLOSED))) return { rows: {}, why: 'the market watch was read before the session closed' };
  const ix = Object.fromEntries(MWK.map((k, i) => [k, i])), mw = new Map();
  for (const r of watch(L.mw)) mw.set(String(r[ix.ins]), r);
  let cmp = 0, agree = 0; const rows = {}, quick = bundle.kind === 'watch';
  for (const code of codes) {
    const m = mw.get(String(code)); if (!m) continue;
    const old = ((bundle.px || {})[code] || []).filter((r) => Array.isArray(r) && r[0] < s).sort((a, b) => a[0] - b[0]);
    const prev = quick ? (close && close[code] > 0 ? [0, 0, 0, 0, close[code]] : null) : old[old.length - 1];
    if (prev && prev[4] > 0 && m[ix.yclose] > 0) { cmp++; if (Math.abs(m[ix.yclose] / prev[4] - 1) <= (quick ? 0.005 : 0.001)) agree++; }
    const has = ((bundle.px || {})[code] || []).some((r) => r[0] === s);
    if (has || !(m[ix.trades] > 0 && m[ix.close] > 0 && m[ix.high] > 0 && m[ix.yclose] > 0)) continue;
    rows[code] = [s, m[ix.open], m[ix.high], m[ix.low], m[ix.close], m[ix.last], m[ix.yclose], m[ix.vol], m[ix.val], m[ix.trades]];
  }
  if (cmp < Math.min(50, Math.ceil(codes.length / 2)) || agree < AGREE * cmp) return { rows: {}, why: 'the market watch does not continue the daily lists (' + agree + ' of ' + cmp + ' yesterday closes agree)' + (quick ? '; a session is missing in between' : ''), cmp, agree };
  return { rows, why: null, cmp, agree, listed: mw };
}

const goodRow = (r, s) => Array.isArray(r) && r.length === 10 && r.every((x) => typeof x === 'number' && Number.isFinite(x)) && r[0] > 19000000 && r[0] <= s && r[4] > 0 && r[2] > 0;

// → {used, why, report} ; writes rec/px and rec/fetch-report.json only when used
export function ingest(st, recDir, bundle, asset, nowMs = Date.now()) {
  let direct = null; try { direct = JSON.parse(fs.readFileSync(path.join(recDir, 'fetch-report.json'), 'utf8')); } catch {}
  if (directOk(direct)) return { used: false, why: 'direct TSETMC read is fine' };
  if (!bundle) return { used: false, why: 'no Altis relay file' };
  const bad = relayUsable(bundle, st.last, nowMs);
  if (bad) return { used: false, why: bad };
  const s = Number(bundle.session), px = path.join(recDir, 'px'), quick = bundle.kind === 'watch';
  const W = watchRows(bundle, st.codes, st.close);
  // a quick read is all or nothing: without usable watch rows there is nothing in it (the next file, or a full read, brings the session)
  // (a BrsApi file carries the session's rows in px already, so none is taken from the watch; the watch still has to pass its test)
  const carried = quick && Object.values(bundle.px || {}).some((L) => (L || []).some((r) => Array.isArray(r) && r[0] === s));
  if (quick && (W.why || !(carried || Object.keys(W.rows).length))) return { used: false, why: 'quick read not used: ' + (W.why || 'no name traded') };
  fs.rmSync(px, { recursive: true, force: true }); fs.mkdirSync(px, { recursive: true });
  const fail = {}, latest = {}, keep = {}, idle = new Set((bundle.idle || []).map(String)); let ok = 0;
  for (const code of st.codes) {
    const rows = ((bundle.px || {})[code] || []).concat(W.rows[code] ? [W.rows[code]] : []).filter((r) => goodRow(r, s)).sort((a, b) => a[0] - b[0]);
    // in a quick read a name that is in the watch without a trade, or that was asked for on its own and had not traded (idle), was read:
    // it has no row because it did not trade that day
    if (!rows.length && quick && (W.listed.has(String(code)) || idle.has(String(code)))) { ok++; continue; }
    if (!rows.length) { fail[code] = (bundle.fail && bundle.fail[code]) ? 'relay: ' + String(bundle.fail[code]).slice(0, 100) : 'not in the Altis relay'; continue; }
    keep[code] = rows;
    const d = rows[rows.length - 1][0]; latest[d] = (latest[d] || 0) + 1; ok++;
  }
  /* When the file has no row for its own session in (almost) any name and no usable market watch (an Altis app from before
   * the market-watch read), its rows end at the session before. Those rows are complete, so the desk is built through the last
   * session that most names reached, and the report says so; check.py then holds the data to that date instead of the session.
   * The next file brings the missing session, from the daily list (published by then) or from its market watch. */
  const atS = latest[s] || 0; let through = null, throughWhy = null;
  if (atS <= ok * 0.02) {
    const d = Object.keys(latest).map(Number).filter((x) => x < s && x > Number(st.last) && latest[x] >= ok * 0.5).sort((a, b) => b - a)[0];
    if (d) { through = d; throughWhy = 'TSETMC had not yet published the daily rows of session ' + s + ' when the file was read (' + bundle.at + ')' + (W.why ? '; market watch not used: ' + W.why : '') + '; published through ' + d; }
  }
  // rows after `through` (the few names that had one) are left out, so no thin session is appended after it
  for (const [code, rows] of Object.entries(keep)) {
    const r = through ? rows.filter((x) => x[0] <= through) : rows;
    fs.writeFileSync(path.join(px, code + '.json.gz'), zlib.gzipSync(JSON.stringify({ insCode: code, k: K, r })));
  }
  // a closed day (1405/10/01 shutdown, 10/02 holiday): TSETMC's overview names the day as its session with no trade at all,
  // so no name can have a row for it; check.py then treats it as no new session, not as missing data
  const O = bundle.live && bundle.live.o1 && bundle.live.o1.marketOverview;
  const closedDay = !!(O && Number(O.marketActivityDEven) === s && Number(O.marketActivityZTotTran) === 0 && atS <= ok * 0.02);
  const src = bundle.by === 'brsapi' ? 'brsapi' : 'altis-relay';
  const report = { at: new Date(nowMs).toISOString(), source: src, relay: { asset: asset || null, readAt: bundle.at, app: bundle.app || null, codesFrom: bundle.codesFrom || null },
    direct: direct ? { session: direct.session, overviewError: direct.overviewError, stopped: direct.stopped, asked: direct.asked, failed: direct.failed } : null,
    panelLast: st.last, session: s, overviewError: null, stopped: null, asked: st.codes.length, ok, failed: Object.keys(fail).length, failures: fail, latestRowDates: latest,
    watch: { used: Object.keys(W.rows).length, why: W.why, compared: W.cmp || 0, agree: W.agree || 0 }, through, throughWhy, closedDay };
  fs.writeFileSync(path.join(recDir, 'fetch-report.json'), JSON.stringify(report, null, 1));
  return { used: true, why: 'TSETMC did not answer the runner; using the ' + (src === 'brsapi' ? 'BrsApi read' : 'Altis relay read') + ' at ' + bundle.at, report };
}

/* Nothing newer can exist: BrsApi names the panel's own last session as the market's latest, or the panel already has today's session. TSETMC does not
 * answer the runner, so without this every evening run after a finished desk was reported as a failure (1405/10/05: five times). */
export function quietReport(st, rep, recDir, nowMs = Date.now()) {
  const f = path.join(recDir, 'fetch-report.json'); let d = null; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const named = !!rep && rep.ok === true && rep.code === 'no-new' && Number(rep.session) === Number(st.last), today = tehran(nowMs).ymd === Number(st.last);
  // the morning runs: BrsApi names today, whose session is not over, so the desk of the last closed one is the current one (check.py: session-open)
  const open = !!rep && rep.ok === true && rep.code === 'open' && Number(rep.session) === tehran(nowMs).ymd && Number(rep.session) > Number(st.last);
  if (directOk(d) || !(named || today || open)) return null;
  const S = open ? Number(rep.session) : Number(st.last), out = { at: new Date(nowMs).toISOString(), source: named || open ? 'brsapi' : 'panel', direct: d ? { session: d.session, overviewError: d.overviewError, stopped: d.stopped } : null, panelLast: st.last, session: S, overviewError: null, stopped: open ? 'session ' + S + ' is not closed yet' : 'no session after ' + st.last, asked: 0, ok: 0, failed: 0, failures: {}, latestRowDates: {} };
  fs.writeFileSync(f, JSON.stringify(out, null, 1)); return out;
}

async function main() {
  const [, , STATE, REC, ...FILES] = process.argv, NOW = process.env.RELAY_IN_NOW ? Date.parse(process.env.RELAY_IN_NOW) : Date.now();
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  // the file with the newest session first; for the same session a full read (daily lists) before a quick one
  const key = (f) => { const m = /^(relayw?)-(\d{8})-(\S+)\.json\.gz$/.exec(path.basename(f)); return m ? m[2] + (m[1] === 'relay' ? '1' : '0') + m[3] : ''; };
  // (since 2026-12-26 a BrsApi file is the first one, whatever the others hold: brs-in.mjs writes it only for the session right after the panel's last)
  const brs = (f) => /^brsapi/.test(path.basename(f)), REPORT = FILES.find((f) => f && path.basename(f) === 'brs-report.json');
  const files = FILES.filter((f) => f && f !== REPORT && fs.existsSync(f)).sort((a, b) => brs(b) - brs(a) || (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0)); let r = null;
  if (!files.length) files.push('');
  for (const FILE of files) {
    let b = null; if (FILE) { try { b = JSON.parse(zlib.gunzipSync(fs.readFileSync(FILE))); } catch (e) { console.log(path.basename(FILE), 'unreadable:', e.message); } }
    // RELAY_IN_NOW (ISO time) is for the tests only, so a fixed test file does not age past MAX_AGE_DAYS
    r = ingest(st, REC, b, FILE ? path.basename(FILE) : null, NOW);
    console.log(FILE ? path.basename(FILE) + ':' : '', r.used ? 'USED' : 'not used', '-', r.why);
    if (r.used || r.why === 'direct TSETMC read is fine') break;
  }
  if (!r.used) { let rep = null; try { rep = JSON.parse(fs.readFileSync(REPORT, 'utf8')); } catch { /* BrsApi was not asked */ } const q = quietReport(st, rep, REC, NOW); if (q) console.log(q.stopped + ' (' + q.source + ')'); }
  if (r.used) console.log('session', r.report.session, 'asked', r.report.asked, 'ok', r.report.ok, 'failed', r.report.failed, 'latest rows', JSON.stringify(r.report.latestRowDates),
    'market watch rows', r.report.watch.used, r.report.watch.why || '', r.report.through ? 'through ' + r.report.through : '');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
