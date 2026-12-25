/* Which addresses the Market Watch window may open itself, which go to the default browser, and which hosts get a CORS header.
 * Kept apart from main.js so tests/rules.test.js can check it without Electron. */
'use strict';

const SITE = 'https://amir6990.github.io/Signal/market/';
const ORIGIN = 'https://amir6990.github.io';
// IPO Desk, the IPO app of the same repo, opens in this window from the menu so it can read TSETMC, Codal and the two exchanges' IPO sites from Iran
const IPO_SITE = 'https://amir6990.github.io/Signal/ipo-desk/';
// the platform's own pages and the Codal files the desktop Finance Hub publishes next to it
const INSIDE = ['/Signal/market/', '/Signal/hub/data/', '/Signal/ipo-desk/'];
// TSETMC hosts the symbol pages read straight from the market (market/pages.js)
const TSE_HOSTS = ['cdn.tsetmc.com', 'old.tsetmc.com', 'www.tsetmc.com', 'tsetmc.com', 'members.tsetmc.com'];
// the IPO pages of Tehran Stock Exchange and Iran Fara Bourse, read by IPO Desk for new offerings
const IPO_HOSTS = ['ipo.tse.ir', 'listing.ifb.ir'];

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

function ipoHost(u) {
  const x = parse(u);
  return !!x && x.protocol === 'https:' && IPO_HOSTS.includes(x.hostname);
}

// answers of these hosts get a CORS header in this app's own window
function corsHost(u) { return tseHost(u) || ipoHost(u); }

// pages of the repo that get the Codal bridge (window.mktApp)
function bridged(u) {
  const x = parse(u);
  return !!x && x.protocol === 'https:' && x.origin === ORIGIN && !x.username && !x.password && (x.pathname.startsWith('/Signal/market/') || x.pathname.startsWith('/Signal/ipo-desk/'));
}

// response headers with exactly one Access-Control-Allow-Origin: *
function withCors(headers) {
  const out = {};
  for (const k of Object.keys(headers || {})) if (k.toLowerCase() !== 'access-control-allow-origin') out[k] = headers[k];
  out['Access-Control-Allow-Origin'] = ['*'];
  return out;
}

module.exports = { SITE, ORIGIN, IPO_SITE, TSE_HOSTS, IPO_HOSTS, inside, external, tseHost, ipoHost, corsHost, bridged, withCors };
