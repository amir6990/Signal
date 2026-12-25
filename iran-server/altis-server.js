#!/usr/bin/env node
/* Altis data server: the Altis Windows app's market-data relay and Codal reader, run on a small always-on server inside Iran.
 *
 * Why (Amir, 2026-12-22: «قرار بود کاری کنی که نیاز به روشن بودن کامپیوتر نباشد», then his pick «سرور داخل ایران»):
 * since 2026-12-16 TSETMC, Codal and the other exchange sites do not answer GitHub's runners (tested again on 2026-12-22:
 * cdn/www/old/members.tsetmc.com, tse.ir, ifb.ir, fipiran.com and codal.ir all time out from a runner). They answer any
 * machine in Iran. Until now that machine was Amir's PC with Altis open. This file runs the SAME code the app runs
 * (market-desktop/relay.js and codal.js, unchanged) under plain Node on a Linux server in Iran, so the data reaches the cloud
 * whether or not the PC is on:
 *   - after each session closes (13:00 Tehran on), the latest daily rows of every name the engine follows, the market watch
 *     and the market read the home page is built from, the option market watch, the total index and TGJU's gold and currency
 *     series → one file in the release "altis-relay", and the cloud engine (market-engine.yml) is started;
 *   - past option prices for the historical option test (opthist.js) → the same release, and opt-back.yml is started;
 *   - Codal letters and trailing EPS → hub/data/codal.json and codal-status.json (the web and iPhone platform and the bot);
 *   - fund watch (fundwatch.js): the holdings of «اهرم», «موج» and the PRX account visible in TSETMC's shareholder lists, each
 *     change in them, and each new monthly portfolio report on the funds' sites → hub/data/fundwatch.json.
 * The cloud applies every check to these files exactly as to the app's (relay-in.mjs, check.py): nothing is published unless
 * coverage, session date and unchanged history all pass. The app and this server can both run; the newest file wins.
 *
 * The GitHub token (fine-grained, this repository only, Contents and Actions read and write) is given once on the server
 * itself (`node altis-server.js token`, typed or piped, never in a chat) and kept in DIR/token.bin, readable by this
 * service's user only (mode 600). A server has no operating-system key store as Windows has, so that file permission is the
 * protection. The token is sent only to api.github.com and uploads.github.com (relay.js enforces both host lists).
 *
 *   node altis-server.js token     read the token from stdin, check it reaches the repository, keep it
 *   node altis-server.js check     can this server reach TSETMC, TGJU, Codal and GitHub? (nothing is sent)
 *   node altis-server.js once      one read and send now (the market part; skipped when there is nothing new)
 *   node altis-server.js status    what was last read and sent
 *   node altis-server.js funds     one fund-watch round now (quick check, fund sites, full scan of about 15 minutes), then publish
 *   node altis-server.js run       the service: every 30 minutes read and send when a new closed session is out; Codal cycle
 * DIR is ALTIS_DIR (default /var/lib/altis). */
'use strict';
const fs = require('fs');
const path = require('path');
const MD = path.join(__dirname, '..', 'market-desktop');
const Relay = require(path.join(MD, 'relay.js'));
const Codal = require(path.join(MD, 'codal.js'));
const FundWatch = require('./fundwatch.js');

const DIR = process.env.ALTIS_DIR || '/var/lib/altis';
const VERSION = 'server-' + (process.env.ALTIS_VERSION || readVersion());
const log = (m) => console.log(new Date().toISOString() + ' ' + m);

function readVersion() {
  // the commit the server runs (install.sh keeps a git checkout and pulls it before each start)
  try { const h = fs.readFileSync(path.join(__dirname, '..', '.git', 'HEAD'), 'utf8').trim(); if (/^[0-9a-f]{40}$/.test(h)) return h.slice(0, 7);
    const ref = /^ref: (.+)$/.exec(h); if (ref) return fs.readFileSync(path.join(__dirname, '..', '.git', ref[1]), 'utf8').trim().slice(0, 7); } catch (e) { /* not a checkout */ }
  return 'dev';
}

// the token file: plain text, mode 600, owned by the service user (see the header)
const plainSafe = {
  available: () => true,
  encrypt: (s) => Buffer.from(String(s), 'utf8'),
  decrypt: (b) => Buffer.from(b).toString('utf8')
};
function lockToken() { try { fs.chmodSync(path.join(DIR, 'relay', 'token.bin'), 0o600); } catch (e) { /* not written yet */ } }
// every file this service writes (the token first) is created readable by its own user only
process.umask(0o077);

// Node's fetch, with a browser's User-Agent for the Iranian sites (TSETMC and Codal refuse some non-browser agents);
// relay.js and codal.js keep their own host lists, so nothing else can be reached through it
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const BROWSER_HOSTS = new Set(['cdn.tsetmc.com', 'old.tsetmc.com', 'api.tgju.org', 'api.accessban.com', 'search.codal.ir', 'codal.ir', 'www.codal.ir'].concat(FundWatch.SITE_HOSTS));
function serverFetch(url, o) {
  o = Object.assign({}, o || {});
  let host = ''; try { host = new URL(url).hostname; } catch (e) { /* fetch reports it */ }
  if (BROWSER_HOSTS.has(host)) o.headers = Object.assign({ 'User-Agent': UA }, o.headers || {});
  return fetch(url, o);
}

function relayOf() {
  fs.mkdirSync(DIR, { recursive: true });
  return Relay.create({ fetch: serverFetch, dir: path.join(DIR, 'relay'), version: VERSION, safe: plainSafe, log, workers: 2,
    onChange: lockToken });
}

function fundsOf(relay) {
  return FundWatch.create({ fetch: serverFetch, file: path.join(DIR, 'fundwatch-state.json'), version: VERSION, log,
    publish: (p, text, msg) => relay.putFile(p, text, msg) });
}

function readStdin() {
  return new Promise((resolve) => { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => resolve(s)); });
}

async function check() {
  // one light request to each place the service needs; prints what answered
  const T = [
    ['TSETMC', 'https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1'],
    ['TGJU', 'https://api.tgju.org/v1/market/indicator/summary-table-data/geram18?lang=fa&order_dir=desc&start=0&length=1'],
    ['Codal', 'https://search.codal.ir/api/search/v2/q?PageNumber=1'],
    ['GitHub API', 'https://api.github.com/repos/' + Relay.REPO],
    ['GitHub uploads', 'https://uploads.github.com/'],
    ['GitHub Pages', 'https://amir6990.github.io/Signal/market/data/all.json']
  ];
  let bad = 0;
  for (const [name, url] of T) {
    const t = Date.now();
    try { const r = await serverFetch(url, { signal: AbortSignal.timeout(20000), headers: { Accept: 'application/json', Referer: 'https://www.tsetmc.com/' } });
      // uploads.github.com answers 404 or 401 to a bare GET: reachable is what counts there
      const ok = r.ok || (name === 'GitHub uploads' && r.status < 500);
      if (!ok) bad++; console.log((ok ? 'OK   ' : 'FAIL ') + name + ': HTTP ' + r.status + ' in ' + (Date.now() - t) + ' ms');
      if (name === 'TSETMC' && r.ok) { const j = await r.json(); console.log('     latest session ' + (j.marketOverview && j.marketOverview.marketActivityDEven)); } }
    catch (e) { bad++; console.log('FAIL ' + name + ': ' + String(e.cause && e.cause.code || e.message)); }
  }
  console.log(bad ? bad + ' place(s) did not answer.' : 'Every place answered.');
  return bad;
}

async function main() {
  const cmd = process.argv[2] || 'run';
  if (cmd === 'check') { process.exitCode = (await check()) ? 1 : 0; return; }
  const relay = relayOf();
  if (cmd === 'token') {
    const tk = (await readStdin()).trim();
    await relay.setToken(tk); lockToken();
    console.log('Token kept in ' + path.join(DIR, 'relay', 'token.bin') + ' (readable by this user only).');
    return;
  }
  if (cmd === 'status') { console.log(JSON.stringify(Object.assign({}, relay.status(), { progress: undefined }), null, 1)); return; }
  if (!relay.hasToken()) { console.error('No GitHub token on this server yet: run `node altis-server.js token` first.'); process.exitCode = 2; return; }
  if (cmd === 'once') { const out = await relay.cycle({ history: false }); console.log(JSON.stringify(out, null, 1)); return; }
  if (cmd === 'funds') { const out = await fundsOf(relay).once(); console.log(JSON.stringify({ holdings: out.holdings, events: out.events.slice(-20), status: out.status }, null, 1)); return; }
  if (cmd !== 'run') { console.error('unknown command ' + cmd); process.exitCode = 2; return; }

  // the service: the relay's own 30-minute schedule (first cycle after 90 s) and the Codal cycle, publishing with the same token
  log('Altis data server ' + VERSION + ' starting, data in ' + DIR);
  relay.start();
  const codal = Codal.create({ fetch: serverFetch, file: path.join(DIR, 'codal-store.json'), seed: Codal.SEED, version: VERSION, log,
    publish: (p, text, msg) => relay.putFile(p, text, msg) });
  codal.start();
  const funds = fundsOf(relay); funds.start();
  // a line in the journal after each change, so `journalctl -u altis` shows what happened
  let last = '';
  setInterval(() => {
    const s = relay.status(), r = s.read || {}, x = s.sent || {};
    const line = 'read ' + (r.session || '-') + ' at ' + (r.at || '-') + ' ok ' + (r.ok || 0) + '/' + (r.asked || 0) + (r.live ? ' +watch' : '') +
      ' · sent ' + (x.asset || '-') + (x.engineStarted ? ' (engine started)' : '') + (s.readErr ? ' · read error: ' + s.readErr.why : '') + (s.sendErr ? ' · send error: ' + s.sendErr.why : '');
    if (line !== last) { log(line); last = line; }
  }, 60e3).unref();
  const stop = () => { log('stopping'); relay.stop(); codal.stop(); funds.stop(); setTimeout(() => process.exit(0), 500); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}

if (require.main === module) main().catch((e) => { console.error(String(e && e.message || e)); process.exitCode = 1; });
module.exports = { serverFetch, plainSafe, BROWSER_HOSTS, check };
