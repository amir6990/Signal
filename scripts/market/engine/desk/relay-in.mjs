// Daily desk job, step 1b: when TSETMC does not answer the runner, use the latest sessions that the Altis app read in Iran.
// Since 2026-12-16 19:44 UTC TSETMC and TGJU have not answered GitHub's runners; they do answer a computer in Iran. The Altis
// desktop app (market-desktop/relay.js) reads the same TSETMC lists as fetch-recent.mjs there and uploads them as
// relay-<session>-<time>.json.gz to the release "altis-relay".
// Since 2026-12-17 the same goes for a session read from BrsApi by brs-in.mjs (by: 'brsapi'), which is tried after the relay.
// Usage: node relay-in.mjs <state.json> <rec dir with fetch-recent's output> [relay.json.gz] [brsapi.json.gz]
// The first file that is usable is used.
// The direct read always wins. The relay file is used only when the direct read failed (no market overview, a stop other than
// "no session after the panel", or more than 5% of the names failed) AND the relay holds a closed session after the panel's last
// one AND it was read in the last 5 days. Then rec/px is rewritten from the relay for the panel's own names, and
// fetch-report.json counts every panel name the relay lacks as failed, so check.py applies the same coverage, session and
// history checks to it as to a direct read. Nothing here touches the repository.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';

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
const goodRow = (r, s) => Array.isArray(r) && r.length === 10 && r.every((x) => typeof x === 'number' && Number.isFinite(x)) && r[0] > 19000000 && r[0] <= s && r[4] > 0 && r[2] > 0;

// → {used, why, report} ; writes rec/px and rec/fetch-report.json only when used
export function ingest(st, recDir, bundle, asset, nowMs = Date.now()) {
  let direct = null; try { direct = JSON.parse(fs.readFileSync(path.join(recDir, 'fetch-report.json'), 'utf8')); } catch {}
  if (directOk(direct)) return { used: false, why: 'direct TSETMC read is fine' };
  if (!bundle) return { used: false, why: 'no Altis relay file' };
  const bad = relayUsable(bundle, st.last, nowMs);
  if (bad) return { used: false, why: bad };
  const s = Number(bundle.session), px = path.join(recDir, 'px');
  fs.rmSync(px, { recursive: true, force: true }); fs.mkdirSync(px, { recursive: true });
  const fail = {}, latest = {}; let ok = 0;
  for (const code of st.codes) {
    const rows = ((bundle.px || {})[code] || []).filter((r) => goodRow(r, s)).sort((a, b) => a[0] - b[0]);
    if (!rows.length) { fail[code] = (bundle.fail && bundle.fail[code]) ? 'relay: ' + String(bundle.fail[code]).slice(0, 100) : 'not in the Altis relay'; continue; }
    fs.writeFileSync(path.join(px, code + '.json.gz'), zlib.gzipSync(JSON.stringify({ insCode: code, k: K, r: rows })));
    const d = rows[rows.length - 1][0]; latest[d] = (latest[d] || 0) + 1; ok++;
  }
  const src = bundle.by === 'brsapi' ? 'brsapi' : 'altis-relay';
  const report = { at: new Date(nowMs).toISOString(), source: src, relay: { asset: asset || null, readAt: bundle.at, app: bundle.app || null, codesFrom: bundle.codesFrom || null },
    direct: direct ? { session: direct.session, overviewError: direct.overviewError, stopped: direct.stopped, asked: direct.asked, failed: direct.failed } : null,
    panelLast: st.last, session: s, overviewError: null, stopped: null, asked: st.codes.length, ok, failed: Object.keys(fail).length, failures: fail, latestRowDates: latest };
  fs.writeFileSync(path.join(recDir, 'fetch-report.json'), JSON.stringify(report, null, 1));
  return { used: true, why: 'TSETMC did not answer the runner; using the ' + (src === 'brsapi' ? 'BrsApi read' : 'Altis relay read') + ' at ' + bundle.at, report };
}

async function main() {
  const [, , STATE, REC, ...FILES] = process.argv;
  const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const files = FILES.filter((f) => f && fs.existsSync(f)); let r = null;
  if (!files.length) files.push('');
  for (const FILE of files) {
    let b = null; if (FILE) { try { b = JSON.parse(zlib.gunzipSync(fs.readFileSync(FILE))); } catch (e) { console.log(path.basename(FILE), 'unreadable:', e.message); } }
    r = ingest(st, REC, b, FILE ? path.basename(FILE) : null);
    console.log(FILE ? path.basename(FILE) + ':' : '', r.used ? 'USED' : 'not used', '-', r.why);
    if (r.used || r.why === 'direct TSETMC read is fine') break;
  }
  if (r.used) console.log('session', r.report.session, 'asked', r.report.asked, 'ok', r.report.ok, 'failed', r.report.failed, 'latest rows', JSON.stringify(r.report.latestRowDates));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
