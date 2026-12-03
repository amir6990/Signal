'use strict';
const { SOURCES } = require('./sources.js'), { fetchJson } = require('./net.js');
(async () => {
  const S = SOURCES.tgju; let js = null, err = null;
  try { js = await fetchJson(S.mirrors[0][0], 20000); } catch (e) { err = String(e.message || e); }
  if (!js) { console.log('FETCH FAILED: ' + err); process.exit(1); }
  const o = S.parse(js.json || js.data || js), now = Date.now(), recs = o.recs || o;
  const age = r => (now - r.ts) / 3600000;
  const bins = { '<1h': 0, '1-24h': 0, '1-7d': 0, '7-30d': 0, '30-365d': 0, '>1y': 0 };
  recs.forEach(r => { const a = age(r); bins[a < 1 ? '<1h' : a < 24 ? '1-24h' : a < 168 ? '1-7d' : a < 720 ? '7-30d' : a < 8760 ? '30-365d' : '>1y']++; });
  console.log('records', recs.length, JSON.stringify(bins));
  const keys = ['geram18','geram24','mesghal','sekee','sekeb','nim','rob','price_dollar_rl','crypto-tether-irr','price_eur','price_aed','ons','oil','crypto-bitcoin-irr','price_try','price_gbp'];
  keys.forEach(k => { const r = recs.find(x => x.sym === k); console.log(k.padEnd(20), r ? ('px=' + r.px + ' ts=' + new Date(r.ts).toISOString() + ' age=' + age(r).toFixed(1) + 'h' + (r.tsDateOnly ? ' (date only)' : '')) : 'MISSING'); });
  const near = recs.filter(r => /^(geram|sek|nim|rob|mesghal|price_(dollar|eur|aed)|crypto-tether)/.test(r.sym)).sort((a, b) => a.ts - b.ts).slice(0, 8);
  console.log('oldest among gold/fx-like:'); near.forEach(r => console.log(' ', r.sym, new Date(r.ts).toISOString(), age(r).toFixed(0) + 'h'));
  console.log('dateOnly records:', recs.filter(r => r.tsDateOnly).length);
})();
