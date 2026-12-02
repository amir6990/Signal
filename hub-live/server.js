'use strict';
/* Local API (127.0.0.1 only, read-only): the single door through which the app, dashboard and bot read prices.
   GET /api/latest[?asset=…]  /api/asset?id=…  /api/monitor  /api/events  /api/history?asset=…  /api/stream (SSE)  /  (monitoring centre) */
const http = require('http'), fs = require('fs'), path = require('path');
function create(engine, o) {
  o = o || {}; const clients = new Set(); const pending = new Map(); let flushT = null;
  engine.on(e => { if (e.type !== 'price') return; pending.set(e.asset, e); if (!flushT) flushT = setTimeout(() => { flushT = null; const batch = [...pending.values()]; pending.clear(); const msg = 'data: ' + JSON.stringify(batch) + '\n\n'; clients.forEach(c => { try { c.write(msg); } catch (x) { clients.delete(c); } }); }, 250); });   // batched: 1000 stock updates become one message
  const view = L => L && ({ asset: L.asset, sym: L.sym, px: L.px, bid: L.bid, ask: L.ask, basis: L.basis, ts: L.ts, recv: L.recv, ageSec: Math.round((engine.now() - L.ts) / 1000), delay: L.delay, tsApprox: L.tsApprox, status: engine.statusOf(L, engine.policy[require('./engine').policyOf(L.asset)], engine.now()), source: L.source, kind: L.kind, quality: L.quality, conflict: L.conflict, alt: L.alt, flags: L.flags, high: L.high, low: L.low, vol: L.vol });
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), CORS = { 'access-control-allow-origin': '*', 'access-control-allow-private-network': 'true', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-allow-headers': '*' }, send = (c, j) => { r.writeHead(c, Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, CORS)); r.end(JSON.stringify(j)); };
    if (q.method === 'OPTIONS') { r.writeHead(204, CORS); return r.end(); }
    try {
      if (q.method !== 'GET') return send(405, { error: 'read-only' });
      if (u.pathname === '/api/latest') { const a = u.searchParams.get('asset'); if (a) return send(200, view(engine.latest(a)) || { error: 'unknown asset' }); const o2 = {}, M = engine.latest(), since = +u.searchParams.get('since') || 0; Object.keys(M).forEach(k => { if (!since || (M[k].recv || 0) >= since || (M[k].statusAt || 0) >= since) o2[k] = view(M[k]); }); return send(200, { at: engine.now(), n: Object.keys(o2).length, by: o2 }); }
      if (u.pathname === '/api/asset') { const a = u.searchParams.get('id'); return send(200, { latest: view(engine.latest(a)), candidates: engine.cand[a] ? Object.keys(engine.cand[a]).map(s => ({ source: s, px: engine.cand[a][s].px, ts: engine.cand[a][s].ts, flags: engine.cand[a][s].flags })) : [], ticks: engine.store.ticks(a, 50), daily: engine.store.history(a, 30) }); }
      if (u.pathname === '/api/monitor') return send(200, engine.monitor());
      if (u.pathname === '/api/events') return send(200, engine.store.events(+u.searchParams.get('n') || 100));
      if (u.pathname === '/api/history') return send(200, engine.store.history(u.searchParams.get('asset'), +u.searchParams.get('n') || 400));
      if (u.pathname === '/api/stream') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-allow-private-network': 'true', connection: 'keep-alive' }); r.write('retry: 3000\n\n'); clients.add(r); q.on('close', () => clients.delete(r)); return; }
      if (u.pathname === '/' || u.pathname === '/monitor') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(fs.readFileSync(path.join(__dirname, 'monitor.html'))); }
      send(404, { error: 'not found' });
    } catch (e) { send(500, { error: e.message }); }
  });
  return { srv, listen: (port, host) => new Promise(res => srv.listen(port || 8791, host || '127.0.0.1', () => res(srv.address()))), close: () => { clients.forEach(c => { try { c.end(); } catch (x) {} }); srv.close(); } };
}
module.exports = { create };
