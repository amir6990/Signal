// Sessions whose individual / institutional figures no read brought to the cloud, from BrsApi's history service (History.php?type=1, one request a
// name: https://brsapi.ir/bourse-api-history-webservice). Needed only when smartday.py names a missing session; otherwise no request is made.
// The answer carries the Jalali date, and smartday.py still checks every session against its own traded value. The rows stay in the job's folder
// and in the private store, like every BrsApi row (brs-in.mjs); nothing of them or of the key is printed.
// Usage: BRSAPI_KEY=... node brs-hist.mjs <need.json> <out.json.gz> [most requests]
import fs from 'node:fs'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { client, parseJalali, latinDigits } from './brs-in.mjs';

const F = ['Buy_CountI', 'Buy_CountN', 'Sell_CountI', 'Sell_CountN', 'Buy_I_Volume', 'Buy_N_Volume', 'Sell_I_Volume', 'Sell_N_Volume', 'Buy_I_Value', 'Buy_N_Value', 'Sell_I_Value', 'Sell_N_Value'];
const num = (x) => { const v = Number(typeof x === 'string' ? latinDigits(x).replace(/,/g, '') : x); return x == null || x === '' || !Number.isFinite(v) ? null : v; };
// one name's answer -> { yyyymmdd: row in TSETMC's field names } for the wanted sessions
export function rowsOf(text, id, days) {
  let j = JSON.parse(text); if (j && !Array.isArray(j) && Array.isArray(j.data)) j = j.data; if (!Array.isArray(j)) throw new Error('History: not a list');
  const want = new Set(days), out = {};
  for (const x of j) {
    const d = parseJalali(x && x.date); if (!d || !want.has(d)) continue; const r = { insCode: id };
    for (const k of F) r[k.replace(/^Buy/, 'buy').replace(/^Sell/, 'sell')] = num(x[k]);
    if (r.buy_I_Volume != null && r.sell_I_Volume != null) out[d] = r;
  }
  return out;
}
export async function refill({ need, get, most = 900, minutes = 25, lanes = 1, say = console.log, now = Date.now }) {
  const out = {}; const t0 = now(); let n = 0, bad = 0, row = 0, err = null; for (const d of need.days) out[d] = [];
  if (!need.days.length) return { out, n, bad };
  // an answer takes two seconds or more, so a few are awaited side by side (3 lanes stay far under BrsApi's 1000 requests in 5 minutes)
  const L = need.names.slice(0, most); let at = 0, end = false;
  await Promise.all(Array.from({ length: lanes }, async () => { while (at < L.length && !end) {
    const [id, sym] = L[at++];
    if (now() - t0 > minutes * 6e4) { end = true; say('stopped after ' + minutes + ' minutes; the rest is asked next time'); break; }
    if (n && n % 100 === 0) say(n + ' of ' + need.names.length + ' names, ' + Math.round((now() - t0) / 1000) + ' s');
    try { n++; const r = rowsOf(await get('History.php', { type: 1, l18: sym }), id, need.days); for (const d of Object.keys(r)) out[d].push(r[d]); row = 0; } catch (e) {
      bad++; row++; err = e; if (e.fault === 'key' || e.fault === 'plan' || e.fault === 'quota' || row >= 8) { if (!end) say('stopped: ' + (e.fault || String(e.message).slice(0, 80))); end = true; break; }
    }
  } }));
  say('requests ' + n + ', failed ' + bad + ', rows ' + need.days.map((d) => d + ':' + out[d].length).join(' ')); return { out, n, bad, err };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , nf, of, most] = process.argv, need = JSON.parse(fs.readFileSync(nf, 'utf8')), key = process.env.BRSAPI_KEY;
  if (!need.days.length) console.log('no missing session'); else if (!key) console.log('no BrsApi key: the missing sessions stay missing');
  else { const C = client(key, { gap: 400 }); try { const r = await refill({ need, get: C.get, most: Number(most) || 900, minutes: 40, lanes: 3 }); fs.writeFileSync(of, zlib.gzipSync(JSON.stringify(r.out))); } catch (e) { console.log('not filled: ' + C.hide(e)); } }
}
