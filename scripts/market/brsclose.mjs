// Altis: starts the day's list by itself after the close, with no device in Iran on (last step of market-live.yml).
//
// Why (Amir, 2026-12-25: «نباید فقط وقتی کامپیوتر روشن میشود دیتا را بگیرد. خودش باید به روز شود»; 2026-12-26: he bought a BrsApi plan): the engine
// reads the session from BrsApi itself (scripts/market/engine/desk/brs-in.mjs), but something has to start it when the prices are final. From
// 13:02 Tehran this asks BrsApi for the date and state of the market (one small request every three minutes) until today's session is closed, then
//   1. starts market-engine.yml when no run is going and the desk is older than today, up to three times, ten minutes apart
//   2. starts opt-features.yml once the desk is there and the option orders are older
// and ends. On a holiday BrsApi keeps the earlier date and nothing is started. If BrsApi refuses the key or the quota is used up, it says so and
// stops: the engine's evening and morning runs, and the files Altis sends from a PC or phone in Iran, stay as they were. Together with
// market-chain.yml it starts nothing twice: a run that is going, or a list that is there, is left alone.
// It writes nothing to the repository. Usage: BRSAPI_KEY=... GH_TOKEN=... node scripts/market/brsclose.mjs [--once]
import { execFileSync } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { client, parseIndex, parseIndexRaw, tehran, FAULT } from './engine/desk/brs-in.mjs';
const MIN = 6e4, BR = 'claude/iran-stock-signals-excel-guqwon', ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FROM = 13 * 60 + 2, HOLIDAY = 14 * 60, END = 14 * 60 + 35, TRIES = 3, GAP = 10 * MIN;
const ymd = (v) => Number(String(v == null ? '' : v).replace(/-/g, '')) || 0;

/* one look → what to do. Pure. s = {now, ix: {date, open} | null (not asked or not answered), fault, desk, opt: yyyymmdd, runs, optRuns: [{status, at, end}]}
 * → {do: 'wait' | 'engine' | 'options' | 'end', why, ask: ms until the next look} */
export function decide(s) {
  const t = tehran(s.now), R = (do_, why, ask = 3 * MIN) => ({ do: do_, why, ask }), today = (L) => (L || []).filter((r) => tehran(r.at).ymd === t.ymd && tehran(r.at).min >= FROM);
  if (t.min < FROM - 120) return R('end', 'started long before the close: nothing to wait for');
  if (t.min < FROM) return R('wait', 'before 13:02', Math.max(MIN, (FROM - t.min) * MIN));
  if (s.fault === 'key' || s.fault === 'plan' || s.fault === 'quota') return R('end', FAULT[s.fault]);
  if (s.desk >= t.ymd) {
    if (s.opt >= t.ymd) return R('end', 'the list and the option orders of today are there');
    const O = today(s.optRuns).sort((a, b) => b.at - a.at); if (O.some((r) => r.status !== 'completed')) return R('wait', 'option orders are being built', 2 * MIN);
    if (O.length >= 2) return R('end', 'the option orders were tried twice; their own evening run is next');
    if (O[0] && s.now - (O[0].end || O[0].at) < GAP) return R('wait', 'between two tries', 2 * MIN);
    return R('options', 'the desk is there, the option orders are older', 2 * MIN);
  }
  if (t.min >= END) return R('end', 'the list is not there by 14:35; the evening runs of the engine go on');
  const E = today(s.runs).sort((a, b) => b.at - a.at);
  if (E.some((r) => r.status !== 'completed')) return R('wait', 'the engine is running', 2 * MIN);
  if (!s.ix) return R('wait', 'BrsApi has not answered yet');
  if (s.ix.date !== t.ymd) return t.min >= HOLIDAY ? R('end', 'no session today: BrsApi names ' + s.ix.date + ' as the latest one') : R('wait', 'BrsApi still names ' + s.ix.date);
  if (s.ix.open) return R('wait', 'the market is still open');
  if (E.length >= TRIES) return R('end', 'the engine was started ' + TRIES + ' times without a new list; its status says why');
  if (E[0] && s.now - (E[0].end || E[0].at) < GAP) return R('wait', 'between two tries', 2 * MIN);
  return R('engine', 'session ' + s.ix.date + ' is closed and the desk is of ' + (s.desk || '—'), 2 * MIN);
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256e6, stdio: ['ignore', 'pipe', 'pipe'] });
async function main() {
  const key = process.env.BRSAPI_KEY || process.env.MARKET_API_KEY || '', repo = process.env.GITHUB_REPOSITORY || 'amir6990/Signal', token = process.env.GH_TOKEN, once = process.argv.includes('--once');
  const say = (x) => console.log(new Date().toISOString().slice(11, 19) + 'Z ' + x);
  if (!key) return say('no BRSAPI_KEY or MARKET_API_KEY secret: the list waits for a file from Altis, as before');
  const api = async (m, p, body) => { const r = await fetch('https://api.github.com/repos/' + repo + '/' + p, { method: m, signal: AbortSignal.timeout(30e3), headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}), body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(m + ' ' + p.split('?')[0] + ' → HTTP ' + r.status); return r.status === 204 ? {} : r.json(); };
  const runsOf = async (w) => ((await api('GET', 'actions/workflows/' + w + '/runs?per_page=15')).workflow_runs || []).map((r) => ({ status: r.status, at: Date.parse(r.created_at), end: Date.parse(r.updated_at) }));
  const file = (f) => JSON.parse(git('show', 'FETCH_HEAD:' + f)), C = client(key);
  for (;;) {
    let d = { do: 'wait', why: 'look failed', ask: 3 * MIN };
    try {
      const now = Date.now(), s = { now, ix: null, fault: null };
      if (tehran(now).min >= FROM) {
        git('fetch', '-q', '--depth', '1', 'origin', BR);
        s.desk = ymd(file('market/data/engine/actiondesk.json').stores['hub.actiondesk.v1'].meta.asOf); s.opt = ymd(file('market/data/optledger.json').asOf);
        s.runs = await runsOf('market-engine.yml'); s.optRuns = await runsOf('opt-features.yml');
        if (s.desk < tehran(now).ymd) try { const tx = await C.get('Index.php', { type: 1 }), j = parseIndexRaw(tx), st = String(j.state || ''); s.ix = { date: parseIndex(tx).date, open: /باز/.test(st) && !/بسته/.test(st) }; } catch (e) { s.fault = e.fault || 'shape'; say((FAULT[s.fault] || '') + ' - ' + C.hide(e)); }
      }
      d = decide(s); say(d.do + ': ' + d.why);
      // via market-chain: the session's option board is there, so opt-features.yml does not wait for TSETMC
      if (!once && (d.do === 'engine' || d.do === 'options')) { const w = d.do === 'engine' ? 'market-engine.yml' : 'opt-features.yml'; await api('POST', 'actions/workflows/' + w + '/dispatches', Object.assign({ ref: BR }, d.do === 'options' ? { inputs: { via: 'market-chain' } } : {})); say('started ' + w); }
    } catch (e) { say('look failed: ' + C.hide(e)); if (tehran(Date.now()).min >= END + 60) return; }
    if (once || d.do === 'end') return; await new Promise((r) => setTimeout(r, d.ask));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(String(e.message || e)); process.exit(0); });
