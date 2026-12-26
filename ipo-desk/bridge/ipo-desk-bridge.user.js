// ==UserScript==
// @name         IPO Desk bridge
// @namespace    https://amir6990.github.io/Signal/ipo-desk/
// @version      1.0
// @description  Lets IPO Desk read TSETMC, Codal, ipo.tse.ir and listing.ifb.ir from this phone's own internet (inside Iran, VPN off). Only these hosts, only GET, only for IPO Desk.
// @match        https://amir6990.github.io/Signal/ipo-desk/*
// @grant        GM.xmlHttpRequest
// @grant        GM_xmlhttpRequest
// @connect      cdn.tsetmc.com
// @connect      search.codal.ir
// @connect      ipo.tse.ir
// @connect      listing.ifb.ir
// @run-at       document-start
// @inject-into  content
// ==/UserScript==
/* How it works: the page posts {ipoBridge:'req', id, url}; this script fetches the address with the extension's own request,
 * which a page is not allowed to do for these sites (they send no CORS permission), and posts back {ipoBridge:'res', id, ok, status, body}.
 * Nothing else is read or sent. Works in a Safari tab; Safari does not run extensions inside a Home Screen web app. */
(function () {
  'use strict';
  var V = '1.0', HOSTS = ['cdn.tsetmc.com', 'search.codal.ir', 'ipo.tse.ir', 'listing.ifb.ir'];
  var req = (typeof GM !== 'undefined' && GM.xmlHttpRequest) ? GM.xmlHttpRequest : (typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : null);
  function allowed(u) { try { var x = new URL(u); return x.protocol === 'https:' && HOSTS.indexOf(x.hostname) >= 0 && !x.username && !x.password; } catch (e) { return false; } }
  function reply(o) { o.ipoBridge = 'res'; window.postMessage(o, location.origin); }
  function hello() { window.postMessage({ ipoBridge: 'hello', v: V }, location.origin); }
  window.addEventListener('message', function (e) {
    var d = e.data; if (e.source !== window || e.origin !== location.origin || !d || typeof d !== 'object') return;
    if (d.ipoBridge === 'ping') { hello(); return; }
    if (d.ipoBridge !== 'req') return;
    if (!req) { reply({ id: d.id, ok: false, err: 'GM.xmlHttpRequest unavailable' }); return; }
    if (!allowed(d.url)) { reply({ id: d.id, ok: false, err: 'host not allowed' }); return; }
    req({ method: 'GET', url: d.url, timeout: 30000, headers: { Accept: 'application/json,text/html,*/*' },
      onload: function (r) { var st = r.status || 0; reply({ id: d.id, ok: st >= 200 && st < 400, status: st, body: r.responseText || '' }); },
      onerror: function () { reply({ id: d.id, ok: false, err: 'network' }); },
      ontimeout: function () { reply({ id: d.id, ok: false, err: 'timeout' }); } });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hello); else hello();
  hello();
})();
