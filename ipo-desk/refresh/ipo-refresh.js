#!/usr/bin/env node
'use strict';
/* IPO Desk — data refresh, run on a computer INSIDE IRAN (TSETMC, Codal, ipo.tse.ir and listing.ifb.ir do not answer from abroad).
 * Node 18+ (global fetch), no packages. Turn the VPN off: Iranian sites often refuse foreign exits.
 *
 * What it does
 *  1. For every IPO symbol in ../data/ipo-data.json, plus any symbols listed in peers.txt (one per line):
 *       cdn.tsetmc.com  Instrument/GetInstrumentSearch/{sym}   -> insCode
 *                       Instrument/GetInstrumentInfo/{insCode} -> shares (zTitad), EPS, sector P/E, P/S, sector name
 *                       ClosingPrice/GetClosingPriceInfo/{insCode} -> closing price
 *     These are the endpoints the Signal/Altis workbooks already use from your computer; the field names below
 *     are read case-insensitively and a missing field is left empty, never guessed.
 *  2. Downloads https://ipo.tse.ir/dossier and https://listing.ifb.ir and saves the raw pages to ./raw/ with any
 *     HTML tables found. Their layout is not known from outside Iran, so nothing from them is merged yet:
 *     send me raw/ and I will write the parser.
 *  3. Writes ../data/ipo-live.json (for import on iPhone) and ../data/ipo-live.js (read by index.html automatically).
 *
 * Usage:  node ipo-refresh.js            (all)
 *         node ipo-refresh.js --only آکو,تابان
 */
const fs = require('fs'), path = require('path');
const HERE = __dirname, DATA = path.join(HERE, '..', 'data'), RAW = path.join(HERE, 'raw');
const CDN = 'https://cdn.tsetmc.com/api';
const UA = { 'user-agent': 'Mozilla/5.0 FinanceHub-DataCollector/1.0', accept: 'application/json,text/plain,*/*' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]/g, '').trim();

async function get(url, json = true, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
      const r = await fetch(url, { headers: UA, signal: ac.signal }); clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return json ? await r.json() : await r.text();
    } catch (e) { last = e; await sleep(800 * (i + 1)); }
  }
  throw last;
}
/* find a key anywhere in an object, case-insensitive, first match depth-first */
function pick(o, name) {
  const want = name.toLowerCase();
  const st = [o];
  while (st.length) { const x = st.shift(); if (!x || typeof x !== 'object') continue;
    for (const k of Object.keys(x)) { if (k.toLowerCase() === want && x[k] !== null && typeof x[k] !== 'object') return x[k]; }
    for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') st.push(x[k]); }
  return undefined;
}
const numOr = v => (typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : null));

async function one(sym, dumpFirst) {
  const s = await get(CDN + '/Instrument/GetInstrumentSearch/' + encodeURIComponent(sym));
  const list = (s && (s.instrumentSearch || s.InstrumentSearch)) || [];
  const exact = list.filter(x => norm(x.lVal18AFC) === norm(sym));
  const hit = exact.find(x => !/حذف/.test(x.lVal30 || '')) || exact[0];
  if (!hit) throw new Error('نماد در جستجو پیدا نشد (' + list.length + ' نتیجه)');
  const ins = hit.insCode;
  const info = await get(CDN + '/Instrument/GetInstrumentInfo/' + ins); await sleep(250);
  const cp = await get(CDN + '/ClosingPrice/GetClosingPriceInfo/' + ins);
  if (dumpFirst) { fs.mkdirSync(RAW, { recursive: true }); fs.writeFileSync(path.join(RAW, 'tsetmc-sample.json'), JSON.stringify({ sym, search: hit, info, cp }, null, 1)); }
  const shares = numOr(pick(info, 'zTitad'));
  const price = numOr(pick(cp, 'pClosing')) || numOr(pick(cp, 'pDrCotVal'));
  const epsObj = (info && info.instrumentInfo && info.instrumentInfo.eps) || {};
  const eps = numOr(epsObj.epsValue) != null ? numOr(epsObj.epsValue) : numOr(epsObj.estimatedEPS);
  const sectorPE = numOr(epsObj.sectorPE), psr = numOr(epsObj.psr);
  const sector = (info && info.instrumentInfo && info.instrumentInfo.sector && info.instrumentInfo.sector.lSecVal) || null;
  const mcap = shares && price ? shares * price : null;
  return { insCode: ins, name: hit.lVal30 || null, price, shares, mcap, eps, epsKind: numOr(epsObj.epsValue) != null ? 'epsValue' : (eps != null ? 'estimatedEPS' : null),
           pe: eps && eps > 0 && price ? price / eps : null, sectorPE, psr, sector };
}

async function sites() {
  const out = {}; fs.mkdirSync(RAW, { recursive: true });
  for (const [k, u] of [['tse_dossier', 'https://ipo.tse.ir/dossier'], ['ifb_listing', 'https://listing.ifb.ir']]) {
    try {
      const html = await get(u, false, 2);
      fs.writeFileSync(path.join(RAW, k + '.html'), html);
      const tables = (html.match(/<table[\s\S]*?<\/table>/gi) || []).map(t => t.replace(/<script[\s\S]*?<\/script>/gi, ''));
      fs.writeFileSync(path.join(RAW, k + '-tables.html'), tables.join('\n<hr>\n'));
      const api = Array.from(new Set((html.match(/["'](\/?api\/[^"']+|https?:\/\/[^"']*api[^"']*)["']/gi) || []).map(x => x.slice(1, -1)))).slice(0, 50);
      out[k] = { ok: true, bytes: html.length, tables: tables.length, apiHints: api };
      console.log('  ' + u + ' : ' + html.length + ' bytes, ' + tables.length + ' tables');
    } catch (e) { out[k] = { ok: false, err: String(e.message || e) }; console.log('  ' + u + ' : FAILED ' + (e.message || e)); }
  }
  return out;
}

function today() { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(new Date()); } catch (e) { return new Date().toISOString(); } }

(async () => {
  const base = JSON.parse(fs.readFileSync(path.join(DATA, 'ipo-data.json'), 'utf8'));
  let syms = base.rows.map(r => r.sym);
  const onlyArg = process.argv.indexOf('--only'); if (onlyArg > 0) syms = process.argv[onlyArg + 1].split(',');
  let peers = [];
  try { peers = fs.readFileSync(path.join(HERE, 'peers.txt'), 'utf8').split(/\r?\n/).map(s => s.replace(/#.*/, '').trim()).filter(Boolean); } catch (e) {}
  const live = { asOf: today(), asOfISO: new Date().toISOString(), source: 'cdn.tsetmc.com (Instrument/GetInstrumentSearch, GetInstrumentInfo, ClosingPrice/GetClosingPriceInfo)', rows: {}, peers: {}, fails: [] };
  console.log('TSETMC: ' + syms.length + ' IPO symbols, ' + peers.length + ' peers');
  let first = true;
  for (const [bucket, list] of [['rows', syms], ['peers', peers]]) {
    for (const s of list) {
      try { live[bucket][s] = await one(s, first); first = false; process.stdout.write('.'); }
      catch (e) { live.fails.push(s); console.log('\n  ' + s + ': ' + (e.message || e)); }
      await sleep(400);
    }
  }
  console.log('\nsites:'); live.sites = await sites();
  fs.writeFileSync(path.join(DATA, 'ipo-live.json'), JSON.stringify(live, null, 1));
  fs.writeFileSync(path.join(DATA, 'ipo-live.js'), '/* written by refresh/ipo-refresh.js */\nwindow.IPO_LIVE=' + JSON.stringify(live) + ';\n');
  const ok = Object.keys(live.rows).length + Object.keys(live.peers).length;
  console.log('done: ' + ok + ' symbols, ' + live.fails.length + ' failed. Wrote data/ipo-live.json and data/ipo-live.js');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error(e); process.exit(1); });
