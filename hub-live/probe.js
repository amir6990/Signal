'use strict';
/* PROBE — run this ON YOUR PC (same network/VPN as the app). It tests every connector against the REAL source and writes an honest report:
 *   reachable? latency, parse OK?, record count, newest record time, MEASURED delay (receive time − exchange time), sample prices.
 * Nothing is stored, nothing is traded. Output: probe-report.json + probe-report.md in this folder.
 * usage:  node probe.js            (behind a proxy/VPN client:  set NODE_USE_ENV_PROXY=1 and HTTPS_PROXY=http://127.0.0.1:<port>)
 *         node probe.js tgju,nobitex   (only some sources) */
const fs = require('fs'), path = require('path');
const { SOURCES } = require('./sources.js'), { fetchJson } = require('./net.js');
const only = (process.argv[2] || '').split(',').filter(Boolean), ids = Object.keys(SOURCES).filter(s => !only.length || only.includes(s));
const med = a => { const b = a.filter(x => x != null).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
async function probeOne(id) {
  const S = SOURCES[id], out = { id, name: S.name, nominal: S.nominal, verifiedBefore: S.verified, license: S.license, markets: S.markets || [], mirrors: [] };
  for (let mi = 0; mi < S.mirrors.length; mi++) {
    const urls = S.mirrors[mi], m = { urls: urls.map(u => u.replace(/^https?:\/\//, '').split('?')[0]), ok: false }; const t0 = Date.now();
    try {
      const js = []; for (const u of urls) js.push(await fetchJson(u, S.timeout || 15000)); m.latencyMs = Date.now() - t0;
      const po = S.parse(js) || {}, recs = Array.isArray(po) ? po : (po.recs || []), now = Date.now(); m.records = recs.length; if (po.meta) m.meta = po.meta;
      const dl = recs.filter(r => r.ts).map(r => now - r.ts); m.withEventTime = dl.length; m.delaySecMedian = dl.length ? Math.round(med(dl) / 1000) : null; m.delaySecMin = dl.length ? Math.round(Math.min.apply(null, dl) / 1000) : null;
      m.newest = dl.length ? new Date(now - Math.min.apply(null, dl)).toISOString() : null; m.sample = recs.slice(0, 5).map(r => ({ asset: r.asset, px: r.px, basis: r.basis, ts: r.ts ? new Date(r.ts).toISOString() : null }));
      m.assets = [...new Set(recs.map(r => r.asset))].length; m.ok = true;
    } catch (e) { m.error = String(e.message || e).slice(0, 160); m.latencyMs = Date.now() - t0; }
    out.mirrors.push(m);
  }
  out.reachable = out.mirrors.some(m => m.ok); const ok = out.mirrors.find(m => m.ok);
  out.verdict = !out.reachable ? 'UNREACHABLE from this PC/network' : ok.records === 0 ? 'REACHABLE but parser returned 0 records (format changed or market closed)' : ok.withEventTime === 0 ? 'OK — but source gives no event time: delay cannot be measured (receive time is used and labelled)' : ok.delaySecMedian > 900 ? 'OK but DELAYED (median ' + ok.delaySecMedian + ' s) — or market closed' : 'OK — measured median delay ' + ok.delaySecMedian + ' s';
  return out;
}
(async () => {
  const res = []; for (const id of ids) { process.stdout.write('probing ' + id + ' … '); const r = await probeOne(id); res.push(r); console.log(r.verdict); }
  const rep = { at: new Date().toISOString(), node: process.version, proxy: (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || 'none'), sources: res };
  fs.writeFileSync(path.join(__dirname, 'probe-report.json'), JSON.stringify(rep, null, 1));
  const L = ['# Live-source probe — ' + rep.at, '', 'Node ' + rep.node + ' · proxy: ' + rep.proxy, '', '| Source | Verdict | Records | Assets | Latency ms | Median delay s | Newest event | Previously verified | Licence |', '|---|---|---|---|---|---|---|---|---|'];
  res.forEach(r => { const m = r.mirrors.find(x => x.ok) || r.mirrors[0] || {}; L.push('| ' + [r.name, r.verdict, m.records == null ? '—' : m.records, m.assets == null ? '—' : m.assets, m.latencyMs == null ? '—' : m.latencyMs, m.delaySecMedian == null ? '—' : m.delaySecMedian, m.newest || '—', r.verifiedBefore, r.license].join(' | ') + ' |'); });
  L.push('', '## Errors per mirror'); res.forEach(r => r.mirrors.forEach(m => { if (!m.ok) L.push('- **' + r.id + '** ' + m.urls.join(' + ') + ' → ' + m.error); }));
  fs.writeFileSync(path.join(__dirname, 'probe-report.md'), L.join('\n') + '\n'); console.log('\nreport: probe-report.md / probe-report.json');
})();
