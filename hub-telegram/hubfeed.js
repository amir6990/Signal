'use strict';
/* Loads the SAME Finance Hub core modules the app uses (central decision, AMMIM, unified join) in Node and reads the Hub data files.
   The bot never computes a signal of its own: everything below is read from Hub.unified / Hub.central. */
const fs = require('fs'), path = require('path'), https = require('https'), http = require('http');
const FILES = ['central.json', 'ammim.json', 'research.json', 'modellab.json'];
let LOADED = null;
function load(coreDir) {
  if (LOADED) return LOADED; globalThis.window = globalThis; globalThis.HUB_HEADLESS = true; globalThis.Hub = { util: { lite: () => false } }; globalThis.ST = {};
  const store = { get: (k, d) => ST[k] === undefined ? d : JSON.parse(JSON.stringify(ST[k])), getRO: (k, d) => ST[k] === undefined ? d : ST[k], set: (k, v) => { ST[k] = v; }, keys: () => ST };
  Hub.util.store = store; globalThis.document = { hidden: false, addEventListener() {}, createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }, body: {} };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  Hub.intel = { feed: () => { const F = ST['hub.intelfeed.v1']; return Array.isArray(F) ? F.filter(x => x && x.asOf && Date.now() - x.asOf < 21 * 864e5) : []; } };   // the bot reads intel/feed.json (built by scripts/intel/feed.mjs); it computes no detector itself
  for (const m of ['cycles', 'central', 'modellab', 'ammim', 'ammimlab', 'ammimlive', 'unified']) require(path.resolve(coreDir, m + '.js'));
  return (LOADED = Hub);
}
function get(url) { return new Promise((res, rej) => { (url.startsWith('https') ? https : http).get(url, url.startsWith('https') ? { agent: require('./proxy').agentFor() } : {}, r => { if (r.statusCode !== 200) { r.resume(); return rej(new Error('HTTP ' + r.statusCode + ' ' + url)); } const b = []; r.on('data', c => b.push(c)); r.on('end', () => res(Buffer.concat(b).toString('utf8'))); }).on('error', rej); }); }
let FILEMETA = {};
/* private data: the published model outputs are sealed (hub/js/core/seal.js); the bot opens them in memory with the
   repository secret HUB_DATA_PASSPHRASE. Plain files (before the switch, and the price shards) pass through unchanged. */
const Seal = require('../hub/js/core/seal.js');
let SEALKEY = null;
async function unseal(txt, src) {
  if (!txt || !Seal.looksSealed(txt)) return txt;
  if (!SEALKEY) { const pass = process.env.HUB_DATA_PASSPHRASE; if (!pass) throw new Error('sealed Hub data but HUB_DATA_PASSPHRASE is not set');
    const P = JSON.parse(src.type === 'url' ? await get(src.url.replace(/\/$/, '') + '/seal.json') : fs.readFileSync(path.resolve(src.dir, 'seal.json'), 'utf8'));
    const k = await Seal.derive(pass, P); await Seal.verify(P, k); SEALKEY = k; }
  return Seal.open(JSON.parse(txt), SEALKEY);
}
async function readStores(src) {
  const out = {}; FILEMETA = {};
  for (const f of FILES) { let txt; if (src.type === 'url') txt = await get(src.url.replace(/\/$/, '') + '/' + f); else { const p = path.resolve(src.dir, f); if (!fs.existsSync(p)) continue; txt = fs.readFileSync(p, 'utf8'); }
    const J = JSON.parse(await unseal(txt, src)); FILEMETA[f.replace('.json', '')] = { at: J.publishedAt || null, by: J.by || 'pc' }; Object.assign(out, J.stores || {}); }
  try {   // optional: the Economic Intelligence feed (a missing or broken file only means no intelligence items)
    let txt; if (src.type === 'url') txt = await get(src.url.replace(/\/$/, '') + '/intel/feed.json'); else { const p = path.resolve(src.dir, 'intel/feed.json'); txt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
    const J = txt && JSON.parse(await unseal(txt, src)); out['hub.intelfeed.v1'] = J && Array.isArray(J.items) ? J.items : [];
  } catch (e) { out['hub.intelfeed.v1'] = []; }
  try {   // optional: the Action desk (built by the research pipeline: walk-forward, after cost) — the SAME file the app's «میز اقدام» tab reads
    let txt; if (src.type === 'url') txt = await get(src.url.replace(/\/$/, '') + '/actiondesk.json'); else { const p = path.resolve(src.dir, 'actiondesk.json'); txt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
    const J = txt && JSON.parse(await unseal(txt, src)), D = J && J.stores && J.stores['hub.actiondesk.v1']; if (D) { out['hub.actiondesk.v1'] = D; FILEMETA.actiondesk = { at: J.publishedAt || (D.meta && D.meta.asOfTs) || null, by: J.by || 'pc' }; }
  } catch (e) { /* a missing or broken desk file only means no desk lines */ }
  try {   // optional: the daily desk job's status (desk-status.json); says why there is no new desk on a day its checks failed
    let txt; if (src.type === 'url') txt = await get(src.url.replace(/\/$/, '') + '/desk-status.json'); else { const p = path.resolve(src.dir, 'desk-status.json'); txt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
    const J = txt && JSON.parse(await unseal(txt, src)); if (J && typeof J.ok === 'boolean') out['hub.deskstatus.v1'] = J;
  } catch (e) { /* no status file = nothing to say */ }
  try {   // optional: the daily range forecasts (forecast ledger); a missing file only means no forecast lines
    let txt; if (src.type === 'url') txt = await get(src.url.replace(/\/$/, '') + '/fc-latest.json'); else { const p = path.resolve(src.dir, 'fc-latest.json'); txt = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; }
    const J = txt && JSON.parse(await unseal(txt, src)); out['hub.fclatest.v1'] = J && Array.isArray(J.latest) ? J.latest : [];
  } catch (e) { out['hub.fclatest.v1'] = []; }
  return out;
}
const SHEAD = { dir: process.cwd() };
async function refresh(cfg) {
  const H = load(cfg.hubCore); const S = await readStores(cfg.dataSource); if (!S['hub.central.v1']) throw new Error('Hub data has no central record (hub.central.v1)');
  Object.keys(globalThis.ST).forEach(k => delete globalThis.ST[k]); Object.assign(globalThis.ST, S); H.unified.all(); return H;   // the join re-reads the stores through its own signature
}
const isF = x => typeof x === 'number' && isFinite(x);
function plain(v) {   // one asset as plain data (no functions) — what the messages are built from
  const o = v.opp, p = o && o.p, am = p && p.am;
  return { key: v.key, sym: v.sym, name: v.name, market: v.market, px: v.px, status: v.status && v.status.fa, cov: v.cov && v.cov.fa,
    model: ['S', 'M', 'L'].reduce((a, z) => { const m = v.model[z]; a[z] = m ? { tier: m.tier, tierFa: m.tierFa, why: m.why || '' } : null; return a; }, {}),
    fc: ['S', 'M', 'L'].reduce((a, z) => { const f = v.fc[z]; a[z] = f ? { h: f.h, dir: f.dir, pu: f.pu, pd: f.pd, band: f.band, range: f.range, end: f.end, state: f.state, ext: f.ext, ev: f.ev } : null; return a; }, {}),
    opp: o ? { active: o.active, stage: o.stage, statusFa: o.statusFa, side: o.side, a9: o.a9, a9Fa: o.a9Fa, buy: o.buy, stop: o.stop, tp: o.tp || [], rr: o.rr, inv: o.inv, up: o.up, hzc: o.hzc, hz: o.hz, px: o.px, why: o.why, sid: p && p.sigId || (v.key + '@' + (p && p.date || '')), created: p && p.created, upd: p && p.updAt,
      probTarget: am && am.p && am.p.T5 ? am.p.T5[0] : null, ev: am && isF(am.ev) ? am.ev : null, bt: o.D && o.D.bt || null, src: v.src || null, date: p && p.date } : null };
}
/* the daily desk job's last result, only when it is about a day after the desk on show (a failed check keeps the old desk) */
function jobStatus(asOf) {
  const J = globalThis.ST && ST['hub.deskstatus.v1']; if (!J || J.ok !== false || typeof J.fa !== 'string') return null;
  return { ok: false, at: J.at || null, code: J.code || null, fa: J.fa.slice(0, 300), deskAsOf: J.deskAsOf || asOf || null };
}
/* the Action desk as plain data: the strict list (default) and the buy-queue trades, each in its own rank order */
function desk() {
  const D = globalThis.ST && ST['hub.actiondesk.v1']; if (!D || !Array.isArray(D.items)) return null; const m = D.meta || {};
  const by = l => D.items.filter(x => (x.list || 'strict') === l).sort((a, b) => (a.rank || 0) - (b.rank || 0));
  const strict = by('strict'), buy = by('buy'), kinds = {}; strict.forEach(x => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
  return { asOf: m.asOf || null, dataThrough: m.dataThrough || null, forDay: m.forDay || null, builtAt: m.asOfTs || null, method: m.method || '', methodBuy: m.methodBuy || '', strict, buy, kinds, noSig: (D.noSig || []).length, models: Object.keys(D.models || {}).length, job: jobStatus(m.asOf) };
}
function snapshot(H) {
  const U = H.unified, D = U.datesInfo(), opps = U.opps().map(plain), near = U.near().map(x => Object.assign(plain(x.v), { nearWhy: x.why })), all = U.all();
  const confirmed = U.confirmed ? U.confirmed().map(x => Object.assign(plain(x.v), { valid: x.valid, side: x.side, gate: x.gate.fa })) : [], blockers = U.blockers ? U.blockers() : null;
  const stAt = k => { const v = globalThis.ST && ST[k]; return v && (v.at || v.upd) || null; };
  return { desk: desk(), fcRanges: (globalThis.ST && globalThis.ST['hub.fclatest.v1']) || [], at: Date.now(), files: FILEMETA, stamps: { central: stAt('hub.central.v1'), ammimNow: stAt('hub.ammimnow.v1') }, dates: D, overview: U.overview(), opps, near, confirmed, blockers, alerts: U.alerts().filter(a => a.t === 'model').map(a => ({ t: a.t, fa: a.fa, at: a.at || null })), models: U.modelSummary(), n: all.length, check: U.check() };
}
module.exports = { refresh, snapshot, plain, isF, load, desk };
