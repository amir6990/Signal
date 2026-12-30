// probe, prints counts and ratios only
import fs from 'node:fs'; import zlib from 'node:zlib'; import { client, readMarket, pageLive } from './scripts/market/engine/desk/brs-in.mjs'; import { refill } from './scripts/market/engine/desk/brs-hist.mjs';
const C = client(process.env.BRSAPI_KEY); const m = await readMarket(C), P = pageLive(m); console.log(new Date().toISOString(), P.why);
const M = new Map(P.live.mw.marketwatch.map((x) => [x.insCode, x])); let n = 0, off = 0, off15 = 0; const q = [];
for (const c of P.live.ct.clientTypeAllDto) { const x = M.get(c.insCode); if (!x || !(x.qtj > 0) || !(x.ztt > 0)) continue; const r = (c.buy_I_Volume + c.buy_N_Volume) / x.qtj; n++; if (Math.abs(r - 1) > .001) off++; if (Math.abs(r - 1) > .15) off15++; q.push(r); }
q.sort((a, b) => a - b); console.log('names', n, 'sum differs from the volume by >0.1%:', off, '>15%:', off15, 'quantiles 1,5,10,50,90%', [.01, .05, .1, .5, .9].map((p) => q[Math.floor(p * q.length)].toFixed(4)).join(' '));
fs.writeFileSync('/tmp/late.json.gz', zlib.gzipSync(JSON.stringify({ v: 1, at: m.readAt, live: P.live })));
const need = JSON.parse(fs.readFileSync('/tmp/need.json')); const r = await refill({ need, get: C.get, most: 60 }); fs.writeFileSync('/tmp/hist.json.gz', zlib.gzipSync(JSON.stringify(r.out)));
