/* IPO Desk: the day's figures of every offering, computed in the cloud from BrsApi (no device in Iran needed).
 *
 * Why (Amir, 2026-12-29): «باید بتواند اطلاعات را به روز کند، از brspi یا altis بگیرد یا مستقل دیتا بگیرد». TSETMC does not answer GitHub's
 * runners and answers no web page; BrsApi, whose plan he has, answers the runners.
 *
 * What is published, in ipo-desk/data/ipo-live.json: per offering the growth since the offering (price ÷ offering price on the same shares),
 * the market value, the number of shares, the corporate events (date and factor) and the growth of the sessions since the page was built. BrsApi's own rows (prices, volumes, orders) are not
 * written, printed or kept: its rules forbid passing its service on, and this repository is public. The key is a repository secret.
 *
 * Requests: Index type=1 (the session's date), AllSymbols type=1 (closing prices and shares), then History type=0 for each offering (its
 * daily closes with the reference price, for capital increases and dividends since the last TSETMC read, source/adj_events.json).
 * Usage: BRSAPI_KEY=... node ipo-desk/cloud/daily.mjs <out.json> [--any]     --any also while the market is open (tests of the job) */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { client, parseAllSymbols, parseIndex, parseJalali, latinDigits, tehran } from '../../scripts/market/engine/desk/brs-in.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..');
export const nz = (s) => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]/g, '');
const num = (x) => { const v = Number(typeof x === 'string' ? latinDigits(x).replace(/,/g, '') : x); return x == null || x === '' || !Number.isFinite(v) ? null : v; };
const day = (g) => Date.UTC(Math.floor(g / 1e4), Math.floor(g / 100) % 100 - 1, g % 100);
export function g2j(g) {
  const p = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).formatToParts(new Date(day(g)));
  const v = (k) => p.find((x) => x.type === k).value.replace(/\D/g, ''); return v('year') + '/' + v('month').padStart(2, '0') + '/' + v('day').padStart(2, '0');
}
// working days (not Thursday or Friday) strictly between two sessions
export function halted(a, b) { let c = 0; for (let x = day(a) + 864e5; x < day(b); x += 864e5) { const w = new Date(x).getUTCDay(); if (w !== 4 && w !== 5) c++; } return c; }

// History.php type=0 → [{g, c, y}] oldest first, traded days only
export function daily(text) {
  let j = JSON.parse(text); if (j && !Array.isArray(j) && Array.isArray(j.data)) j = j.data; if (!Array.isArray(j)) throw new Error('History: not a list');
  return j.map((x) => ({ g: parseJalali(x && x.date), c: num(x && x.pc), y: num(x && x.py), n: num(x && x.tno) })).filter((x) => x.g && x.c > 0 && (x.n == null || x.n > 0)).sort((a, b) => a.g - b.g);
}
/* base = events and last session known from TSETMC; H = BrsApi's daily rows. Events after base.toG are found the way adj_build.py does:
 * the reference price of a session that follows a halt, against the last close before it. */
export function row({ base, off, H, snap, session }) {
  const S = H.filter((x) => x.g > base.toG); let prev = { g: base.toG, c: base.last }; const ev = [], p0 = H.find((x) => x.g === base.toG);
  if (p0 && Math.abs(p0.c / base.last - 1) > 0.002) throw new Error('the last known session does not agree');
  if (snap && snap.n > 0 && snap.pc > 0 && !S.some((x) => x.g === session)) S.push({ g: session, c: snap.pc, y: snap.py });
  let k = base.ev.reduce((a, e) => a * e.r / e.p, 1); const path = [];
  for (const x of S) { if (x.y > 0 && Math.abs(x.y / prev.c - 1) >= 5e-4 && halted(prev.g, x.g) > 0) { ev.push({ g: x.g, f: +(x.y / prev.c).toFixed(6) }); k *= x.y / prev.c; } prev = x; path.push([x.g, +(x.c / (off * k)).toFixed(4)]); }
  if (base.fresh) path.unshift([base.toG, +(base.last / off).toFixed(4)]);
  const o = { g: prev.g, m: +(prev.c / (off * k)).toFixed(4) }; if (ev.length) o.ev = ev; if (path.length) o.t = path;
  const sh = snap && snap.z > 0 ? snap.z : base.sh; if (sh > 0) { o.sh = sh; o.mc = +(prev.c * sh / 1e13).toFixed(3); }
  if (prev.g < session) o.halt = 1;
  return o;
}
export async function run({ C, rows, adj, det, snapF, now = Date.now(), any = false, say = console.log }) {
  const ix = parseIndex(await C.get('Index.php', { type: 1 })), t = tehran(now);
  if (ix.date === t.ymd && t.min < 13 * 60 && !any) return { ok: false, why: 'today\'s session is not closed yet' };
  const by = {}; for (const x of parseAllSymbols(await C.get('AllSymbols.php', { type: 1 }))) { const k = nz(x.l18); if (k && !by[k]) by[k] = x; }
  const traded = Object.values(by).filter((x) => num(x.tno) > 0).length; if (traded < 100) return { ok: false, why: 'only ' + traded + ' names traded in the snapshot' };
  const out = {}, bad = []; let row0 = 0;
  for (const r of rows) {
    const a = adj[r.sym], s = snapF.rows[r.sym] || {}, x = by[nz(r.sym)], P = det[r.sym] && det[r.sym].perf, snap = x ? { pc: num(x.pc), py: num(x.py), n: num(x.tno), z: num(x.z) } : null;
    const F = det[r.sym] && det[r.sym].f, off = P && P.pOff || r.pf || F && F.pf && F.pf.v || (a && a.c0); if (!off) { bad.push(r.sym + ': no offering price'); continue; }
    try {
      const H = daily(await C.get('History.php', { type: 0, l18: r.sym === 'نیرو ترانسفو' ? 'نیروترانسفو' : r.sym })); row0 = 0;
      const first = H.filter((h) => g2j(h.g) >= r.d);   // a new offering without a TSETMC history yet: its own list from the offering day
      const sh0 = s.sh || det[r.sym] && det[r.sym].adj && det[r.sym].adj.sh, base = a ? Object.assign({ sh: sh0 }, a) : first.length && g2j(first[0].g) === r.d ? { toG: first[0].g, last: first[0].c, ev: [], sh: sh0, fresh: true } : null;
      if (!base) { bad.push(r.sym + ': no history from the offering day'); continue; }
      out[r.sym] = row({ base, off, H, snap, session: ix.date });
    } catch (e) { bad.push(r.sym + ': ' + C.hide(e)); row0++; if (['key', 'plan', 'quota'].includes(e.fault) || row0 >= 6) { say('stopped: ' + (e.fault || 'six failures in a row')); break; } }
  }
  if (bad.length) say('not computed: ' + bad.join(' | '));
  if (Object.keys(out).length < rows.length * 0.8) return { ok: false, why: 'only ' + Object.keys(out).length + ' of ' + rows.length + ' offerings' };
  return { ok: true, data: { v: 1, session: ix.date, jd: g2j(ix.date), at: new Date(now).toISOString(), src: 'محاسبه از داده TSETMC که BrsApi می‌دهد', index: ix.value, rows: out } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , outF, flag] = process.argv, J = (p) => JSON.parse(fs.readFileSync(path.join(APP, p), 'utf8')), key = process.env.BRSAPI_KEY;
  if (!key) { console.log('no BrsApi key: the page keeps its last figures'); process.exit(0); }
  const C = client(key, { gap: 450 });
  try {
    const r = await run({ C, rows: J('data/ipo-data.json').rows, adj: J('source/adj_events.json'), det: J('data/ipo-detail.json').rows, snapF: J('source/snap.json'), any: flag === '--any' });
    if (!r.ok) { console.log('not published: ' + r.why); process.exit(0); }
    let old = null; try { old = JSON.parse(fs.readFileSync(outF, 'utf8')); } catch { /* first run */ }
    if (old && old.session > r.data.session) { console.log('the published file is newer'); process.exit(0); }
    const pts = new Map((old && old.ix || []).concat(old && old.index ? [[old.session, old.index]] : [], [[r.data.session, r.data.index]])); r.data.ix = [...pts].filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]).slice(-90);
    if (old && old.session === r.data.session && JSON.stringify(old.rows) === JSON.stringify(r.data.rows)) { console.log('unchanged'); process.exit(0); }
    fs.writeFileSync(outF, JSON.stringify(r.data)); console.log('session ' + r.data.jd + ', ' + Object.keys(r.data.rows).length + ' offerings, ' + C.count() + ' requests');
  } catch (e) { console.log('not published: ' + C.hide(e)); }
}
