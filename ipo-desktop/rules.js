/* IPO Desk for Windows: which addresses its window may open itself, which go to the default browser, and which hosts get a CORS header.
 * Kept apart from main.js so tests/rules.test.js can check it without Electron. */
'use strict';

const ORIGIN = 'https://amir6990.github.io';
const SITE = ORIGIN + '/Signal/ipo-desk/';
// the app's own pages, and the repo's published files the page reads as a fallback
const INSIDE = ['/Signal/ipo-desk/', '/Signal/hub/data/'];
// the sources IPO Desk reads itself: TSETMC, Codal, and the two exchanges' IPO sites. They send no CORS header, so a browser page cannot read
// them; this app adds one to their answers, for its own window only.
const READ_HOSTS = ['cdn.tsetmc.com', 'old.tsetmc.com', 'www.tsetmc.com', 'tsetmc.com', 'search.codal.ir', 'codal.ir', 'www.codal.ir', 'ipo.tse.ir', 'listing.ifb.ir'];

function parse(u) { try { return new URL(u); } catch (e) { return null; } }

// may the window itself go to this address?
function inside(u) {
  const x = parse(u);
  if (!x) return false;
  if (x.protocol === 'file:') return true; // the bundled offline page
  if (x.protocol !== 'https:' || x.origin !== ORIGIN || x.username || x.password) return false;
  return INSIDE.some((p) => x.pathname === p.slice(0, -1) || x.pathname.startsWith(p));
}

// may this address be handed to the default browser? (Codal letters, source pages, the installer link)
function external(u) {
  const x = parse(u);
  return !!x && (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password;
}

// answers of these hosts get Access-Control-Allow-Origin in this app's window
function readHost(u) {
  const x = parse(u);
  return !!x && x.protocol === 'https:' && READ_HOSTS.includes(x.hostname);
}

// the page that gets window.ipoDesktop (so it knows it may read the sources itself)
function own(u) {
  const x = parse(u);
  return !!x && x.protocol === 'https:' && x.origin === ORIGIN && !x.username && !x.password && x.pathname.startsWith('/Signal/ipo-desk/');
}

// response headers with exactly one Access-Control-Allow-Origin: *
function withCors(headers) {
  const out = {};
  for (const k of Object.keys(headers || {})) if (k.toLowerCase() !== 'access-control-allow-origin') out[k] = headers[k];
  out['Access-Control-Allow-Origin'] = ['*'];
  return out;
}

module.exports = { ORIGIN, SITE, READ_HOSTS, inside, external, readHost, own, withCors };
