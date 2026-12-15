/* Which addresses the Market Watch window may open itself, which go to the default browser, and which hosts get a CORS header.
 * Kept apart from main.js so tests/rules.test.js can check it without Electron. */
'use strict';

const SITE = 'https://amir6990.github.io/Signal/market/';
const ORIGIN = 'https://amir6990.github.io';
// the platform's own pages and the Codal files the desktop Finance Hub publishes next to it
const INSIDE = ['/Signal/market/', '/Signal/hub/data/'];
// TSETMC hosts the symbol pages read straight from the market (market/pages.js)
const TSE_HOSTS = ['cdn.tsetmc.com', 'old.tsetmc.com', 'www.tsetmc.com', 'tsetmc.com', 'members.tsetmc.com'];

function parse(u) { try { return new URL(u); } catch (e) { return null; } }

// may the main window itself go to this address?
function inside(u) {
  const x = parse(u);
  if (!x) return false;
  if (x.protocol === 'file:') return true; // the bundled offline page
  if (x.protocol !== 'https:' || x.origin !== ORIGIN || x.username || x.password) return false;
  return INSIDE.some((p) => x.pathname === p.slice(0, -1) || x.pathname.startsWith(p));
}

// may this address be handed to the default browser? (Codal letters, TSETMC pages, any other web link the platform shows)
function external(u) {
  const x = parse(u);
  return !!x && (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password;
}

function tseHost(u) {
  const x = parse(u);
  return !!x && x.protocol === 'https:' && TSE_HOSTS.includes(x.hostname);
}

// response headers with exactly one Access-Control-Allow-Origin: *
function withCors(headers) {
  const out = {};
  for (const k of Object.keys(headers || {})) if (k.toLowerCase() !== 'access-control-allow-origin') out[k] = headers[k];
  out['Access-Control-Allow-Origin'] = ['*'];
  return out;
}

module.exports = { SITE, ORIGIN, TSE_HOSTS, inside, external, tseHost, withCors };
