/* Altis · data relay in the browser (iPhone and any other browser in Iran): the same read as the Windows app's relay
 * (market-desktop/relay.js), done by the page itself, and the same file, sent to the cloud engine.
 *
 * Why (Amir, 2026-12-17: «وقتی application اجرا میشود خود اپلیکیشن دیتا را دریافت و به روز کند» and, for the iPhone, «اره بزار»):
 * TSETMC does not answer GitHub's runners, so the cloud engine cannot add new sessions by itself. TSETMC answers any page
 * opened in Iran (market/pages.js reads it the same way). When this page is open with a GitHub token saved on the device,
 * it reads the latest closed session and sends it, as relay-<session>-<time>.json.gz, to the folder relay/ of the branch
 * altis-relay-data of amir6990/Signal. A page can reach only api.github.com there (uploads to a release are not open to pages),
 * so the branch, not the release the Windows app uses, holds what a page sends. market-engine.yml reads both and uses the newer
 * file, only when its own TSETMC read fails, and every check of the cloud job (coverage, session date, unchanged history) applies.
 *
 * Pure functions plus run() and send(); fetch, gzip and the clock are passed in, so tests run in Node with fakes.
 * The token is sent only to api.github.com. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AltisRelayCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var REPO = 'amir6990/Signal', BRANCH = 'altis-relay-data', ENGINE_REF = 'claude/iran-stock-signals-excel-guqwon';
  var API = 'https://api.github.com/repos/' + REPO + '/';
  var TSE = 'https://cdn.tsetmc.com/api/';
  var TGJU = ['https://api.tgju.org/v1/market/indicator/summary-table-data/', 'https://api.accessban.com/v1/market/indicator/summary-table-data/'];
  var TGJU_KEYS = ['geram18', 'price_dollar_rl', 'ons', 'geram24', 'mesghal', 'sekee', 'sekeb', 'nim', 'rob', 'gerami', 'silver_999', 'crypto-tether-irr', 'price_eur', 'price_aed'];
  var K = ['date', 'open', 'high', 'low', 'close', 'last', 'yclose', 'vol', 'val', 'trades'];
  // TSETMC option market watch, trimmed to the fields scripts/market/optfeat.mjs reads (parseRows): one array per strike row
  var OPT_K = ['uaInsCode', 'pDrCotVal_UA', 'pClosing_UA', 'lval30_UA', 'strikePrice', 'endDate', 'remainedDay', 'contractSize'].concat(['_C', '_P'].reduce(function (a, s) { return a.concat(['insCode', 'lVal18AFC', 'pDrCotVal', 'pClosing', 'zTotTran', 'qTotCap', 'oP', 'yesterdayOP', 'pMeDem', 'qTitMeDem', 'pMeOf', 'qTitMeOf'].map(function (f) { return f + s; })); }, []));
  // the market read the cloud builds the Altis home page and the session's own rows from (scripts/market/live.mjs fromRaw,
  // scripts/market/engine/desk/relay-in.mjs watchRows): the same requests as live.mjs, answers kept as they came
  var MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
  var DAYIDX = ['32097828799138957', '67130298613737946', '43685683301327984', '46342955726788357', '10523825119011581'];
  var READ_HOSTS = { 'cdn.tsetmc.com': 1, 'api.tgju.org': 1, 'api.accessban.com': 1 };
  var TEHRAN_MIN = 210, CLOSED = 13 * 60, KEEP = 5;

  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function strip(v) { return String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim(); }
  function tehran(ms) { var d = new Date(ms + TEHRAN_MIN * 60e3); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
  function validCode(c) { return /^\d{5,25}$/.test(String(c)); }
  function validToken(t) { return /^(github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,})$/.test(String(t || '').trim()); }

  // the same readings as market-desktop/relay.js (and fetch-recent.mjs, ref.mjs)
  function parseDaily(j) {
    return ((j && j.closingPriceDaily) || []).map(function (d) { return [n(d.dEven), n(d.priceFirst), n(d.priceMax), n(d.priceMin), n(d.pClosing), n(d.pDrCotVal), n(d.priceYesterday), n(d.qTotTran5J), n(d.qTotCap), n(d.zTotTran)]; })
      .filter(function (x) { return x[0] > 19000000 && x[4] > 0 && x[2] > 0; }).sort(function (a, b) { return a[0] - b[0]; });
  }
  function parseIndex(j) {
    var m = {}; ((j && j.indexB2) || []).forEach(function (r) { var d = Number(r.dEven), c = Number(r.xNivInuClMresIbs); if (d > 19000000 && c > 0) m[d] = c; });
    return Object.keys(m).map(Number).sort(function (a, b) { return a - b; }).map(function (d) { return [d, m[d]]; });
  }
  function parseTgju(j) {
    var m = {};
    ((j && j.data) || []).forEach(function (row) {
      if (!Array.isArray(row) || row.length < 8) return;
      var g = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/.exec(strip(row[7])); if (!g || +g[1] < 1900) return;
      var c = parseFloat(strip(row[3]).replace(/,/g, '')); if (c > 0) m[+g[1] * 10000 + +g[2] * 100 + +g[3]] = c;
    });
    return Object.keys(m).map(Number).sort(function (a, b) { return a - b; }).map(function (d) { return [d, m[d]]; });
  }
  function trimOpt(j) { return ((j && j.instrumentOptMarketWatch) || []).filter(function (x) { return x && x.uaInsCode && x.strikePrice > 0; }).map(function (x) { return OPT_K.map(function (f) { var v = x[f]; return v == null ? null : v; }); }); }
  function fileName(session, ms) { return 'relay-' + session + '-' + new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + '.json.gz'; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function b64(bytes) {   // Uint8Array → base64, in pieces so a large file does not overflow the call stack
    var s = '', i; for (i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
  }

  /* opt = {fetch, now, token, gap, workers, onProgress, last: {session, complete}, allCodes: [codes from data/all.json]} */
  function create(opt) {
    var fetchFn = opt.fetch, now = opt.now || function () { return Date.now(); };
    var GAP = opt.gap == null ? 250 : opt.gap, prog = opt.onProgress || function () {};

    function get(url, ms, tries) {
      var u = new URL(url); if (u.protocol !== 'https:' || !READ_HOSTS[u.hostname]) return Promise.reject(new Error('نشانی مجاز نیست: ' + u.hostname));
      var i = 0, err;
      function once() {
        var ac = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ac ? setTimeout(function () { ac.abort(); }, ms || 30e3) : null;
        return fetchFn(url, { headers: { Accept: 'application/json' }, signal: ac ? ac.signal : undefined })
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (j) { if (t) clearTimeout(t); return j; }, function (e) { if (t) clearTimeout(t); err = e; i++; if (i < (tries || 1)) return sleep(1500 * i).then(once); throw err; });
      }
      return once();
    }
    function gh(method, path, body, accept) {
      var tk = String(opt.token || '').trim(); if (!validToken(tk)) return Promise.reject(new Error('توکن GitHub ثبت نشده است'));
      var h = { Authorization: 'Bearer ' + tk, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      if (body != null) h['Content-Type'] = 'application/json';
      return fetchFn(API + path, { method: method, headers: h, body: body == null ? undefined : JSON.stringify(body) });
    }
    function ghErr(r, what) {
      if (r.status === 401) return new Error('GitHub این توکن را نپذیرفت (۴۰۱).');
      if (r.status === 403) return new Error('توکن اجازهٔ ' + what + ' ندارد. توکن باید «Contents: Read and write» روی ' + REPO + ' داشته باشد.');
      return new Error(what + ' انجام نشد: HTTP ' + r.status);
    }

    // the token reaches the repository: checked before it is kept on the device
    function check() {
      if (!validToken(opt.token)) return Promise.reject(new Error('این متن شبیه توکن GitHub نیست (باید با github_pat_ شروع شود).'));
      return gh('GET', '').then(function (r) {
        if (r.status === 401) throw new Error('GitHub این توکن را نپذیرفت (۴۰۱).');
        if (r.status === 404) throw new Error('این توکن به مخزن ' + REPO + ' دسترسی ندارد.');
        if (!r.ok) throw new Error('GitHub جواب نداد: HTTP ' + r.status);
        return true;
      });
    }

    // the names the engine follows: codes.json on the branch (the engine writes it each run) and the platform's own list
    function codes() {
      var out = {}, from = [], last = null, refused = false;
      return gh('GET', 'contents/codes.json?ref=' + BRANCH, null, 'application/vnd.github.raw+json').then(function (r) {
        if (r.status === 401) refused = true; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
      }).then(function (j) { last = Number(j.last) || null; (j.codes || []).forEach(function (c) { if (validCode(c)) out[c] = 1; }); if (Object.keys(out).length) from.push('engine'); }, function () { /* the platform's list still follows */ })
        .then(function () {
          var b = Object.keys(out).length; (opt.allCodes || []).forEach(function (c) { if (validCode(c)) out[String(c)] = 1; });
          if (Object.keys(out).length > b) from.push('all.json');
          var list = Object.keys(out); if (refused) throw new Error('GitHub این توکن را نپذیرفت (۴۰۱).'); if (!list.length) throw new Error('فهرست نمادها دریافت نشد');
          return { codes: list, from: from.join('+'), last: last };
        });
    }

    // one full read; resolves {skipped} when there is nothing new to read, or {bundle, name, complete}
    function read() {
      return get(TSE + 'MarketData/GetMarketOverview/1', 30e3, 3).then(function (ov) {
        var session = n(ov && ov.marketOverview && ov.marketOverview.marketActivityDEven) || 0;
        if (!session) throw new Error('TSETMC تاریخ آخرین جلسه را نداد');
        var tn = tehran(now());
        // opt.missing: an earlier session is missing in the cloud, so the finished sessions are read even while today's is still open
        // (today's own rows are left out below; the cloud then publishes through the last finished session)
        var openDay = session === tn.ymd && tn.min < CLOSED;
        if (openDay && !opt.missing) return { skipped: 'جلسهٔ امروز هنوز بسته نشده است؛ بعد از ساعت ۱۳ خوانده می‌شود.', session: session };
        var last = opt.last || {};
        if (last.session === session && last.complete && last.live && !(opt.missing && last.openDay)) return { skipped: 'جلسهٔ ' + session + ' قبلاً کامل خوانده و فرستاده شده است.', session: session };
        return codes().then(function (c) {
          var list = c.codes, px = {}, fail = {}, i = 0, done = 0;
          function work() {
            if (i >= list.length) return Promise.resolve();
            var code = list[i++];
            return get(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + code + '/60', 30e3, 3)
              .then(function (j) { var r = parseDaily(j); if (openDay) r = r.filter(function (x) { return x[0] < session; }); if (r.length) px[code] = r; }, function (e) { fail[code] = String(e && e.message || e).slice(0, 100); })
              .then(function () { done++; prog({ step: 'names', done: done, of: list.length }); return GAP ? sleep(GAP) : null; }).then(work);
          }
          var ws = []; for (var w = 0; w < (opt.workers || 3); w++) ws.push(work());
          return Promise.all(ws).then(function () {
            prog({ step: 'index' });
            return get(TSE + 'Index/GetIndexB2History/32097828799138957', 60e3, 3).then(parseIndex, function (e) { return { err: String(e.message || e) }; });
          }).then(function (ix) {
            var index = Array.isArray(ix) ? ix : [], indexErr = Array.isArray(ix) ? null : ix.err, tgju = {}, tgjuErr = {}, k = 0;
            prog({ step: 'tgju' });
            function nextKey() {
              if (k >= TGJU_KEYS.length) return Promise.resolve();
              var key = TGJU_KEYS[k++], bi = 0;
              function tryBase() {
                if (bi >= TGJU.length) return Promise.resolve();
                return get(TGJU[bi++] + encodeURIComponent(key) + '?lang=fa&order_dir=desc&start=0&length=400', 40e3, 1).then(function (j) {
                  var rows = parseTgju(j); if (rows.length) { tgju[key] = rows; delete tgjuErr[key]; return; } return tryBase();
                }, function (e) { tgjuErr[key] = String(e.message || e).slice(0, 100); return tryBase(); });
              }
              return tryBase().then(nextKey);
            }
            return nextKey().then(function () {
              // the option market watch and the closes of underlyings the read above did not cover (for the option record)
              prog({ step: 'options' });
              var ob = { k: OPT_K, rows: [], ua: {}, err: null };
              return get(TSE + 'Instrument/GetInstrumentOptionMarketWatch/0', 60e3, 2).then(trimOpt, function (e) { ob.err = String(e.message || e).slice(0, 100); return []; }).then(function (rows) {
                ob.rows = rows;
                var ui = OPT_K.indexOf('uaInsCode'), need = {}; rows.forEach(function (r) { var u = String(r[ui]); if (validCode(u) && !px[u]) need[u] = 1; });
                var ul = Object.keys(need), j = 0;
                function nextUa() {
                  if (j >= ul.length) return Promise.resolve();
                  var u = ul[j++];
                  return get(TSE + 'ClosingPrice/GetClosingPriceDailyList/' + u + '/60', 30e3, 2).then(function (x) { var r = parseDaily(x); if (r.length) ob.ua[u] = r.map(function (y) { return [y[0], y[4]]; }); }, function () {})
                    .then(function () { return GAP ? sleep(GAP) : null; }).then(nextUa);
                }
                return nextUa().then(function () { return ob; });
              });
            }).then(function (ob) {
              // the market read (live.mjs): overview, indices, market watch, client types and the five index lines of the day
              prog({ step: 'watch' });
              var L = { o1: ov, day: {} };
              return get(TSE + 'MarketData/GetMarketOverview/2', 30e3, 3).then(function (x) { L.o2 = x; return get(TSE + 'Index/GetIndexB1LastAll/All/1', 30e3, 3); })
                .then(function (x) { L.i1 = x; return get(TSE + 'Index/GetIndexB1LastAll/All/2', 30e3, 3); })
                .then(function (x) { L.i2 = x; return get(TSE + MW, 90e3, 3); })
                .then(function (x) { L.mw = x; return get(TSE + 'ClientType/GetClientTypeAll', 60e3, 2).then(function (c) { L.ct = c; }, function () { L.ct = null; }); })
                .then(function () { return DAYIDX.reduce(function (p, id) { return p.then(function () { return get(TSE + 'Index/GetIndexB1LastDay/' + id, 30e3, 2).then(function (x) { L.day[id] = x; }, function () {}); }); }, Promise.resolve()); })
                .then(function () { L.at = new Date(now()).toISOString(); return { ob: ob, live: L, liveErr: null }; }, function (e) { return { ob: ob, live: null, liveErr: String(e && e.message || e).slice(0, 100) }; });
            }).then(function (R) {
              var ob = R.ob, at = now(), atLast = Object.keys(px).filter(function (c) { var r = px[c]; return r[r.length - 1][0] === session; }).length;
              var ok = Object.keys(px).length, failed = Object.keys(fail).length;
              var bundle = { v: 1, by: 'altis', app: 'altis-web', at: new Date(at).toISOString(), session: session, codesFrom: c.from, asked: list.length, ok: ok, failed: failed, atSession: atLast, k: K, px: px, fail: fail, index: index, indexErr: indexErr, tgju: tgju, tgjuErr: tgjuErr, opt: ob, live: R.live, liveErr: R.liveErr };
              return { bundle: bundle, name: fileName(session, at), complete: failed <= list.length * 0.02 && ok > 0, openDay: openDay };
            });
          });
        });
      });
    }

    // the file goes to relay/ on the branch; older files there beyond the newest KEEP are removed; then the engine is asked to run
    // quick (o.quick, a phone woken for a few seconds): the older files are left for the next full send
    function send(name, gz, o) {
      var kind = /^(relay|relayw|funds)-\d{8}-\d{8}T\d{6}\.json\.gz$/.exec(name); if (!kind) return Promise.reject(new Error('نام فایل نادرست است'));
      var path = 'contents/relay/' + name;
      return gh('PUT', path, { message: 'data: Altis relay ' + name + ' (sent by the Altis page) [skip ci]', content: b64(gz), branch: BRANCH }).then(function (r) {
        if (r.status === 404 || r.status === 422) throw new Error('شاخهٔ altis-relay-data هنوز ساخته نشده است؛ موتور ابری در اجرای بعدی آن را می‌سازد.');
        if (!r.ok) throw ghErr(r, 'فرستادن فایل');
        if (o && o.quick) return null;
        return gh('GET', 'contents/relay?ref=' + BRANCH);
      }).then(function (r) { return r && r.ok ? r.json() : []; }).then(function (files) {
        var old = (Array.isArray(files) ? files : []).filter(function (f) { return f.name.indexOf(kind[1] + '-') === 0 && /\.json\.gz$/.test(f.name); }).sort(function (a, b) { return a.name < b.name ? 1 : -1; }).slice(KEEP);
        return old.reduce(function (p, f) { return p.then(function () { return gh('DELETE', 'contents/relay/' + f.name, { message: 'data: remove old Altis relay file [skip ci]', sha: f.sha, branch: BRANCH }).catch(function () {}); }); }, Promise.resolve());
      }).then(function () {
        return gh('POST', 'actions/workflows/' + (kind[1] === 'funds' ? 'fund-watch.yml' : 'market-engine.yml') + '/dispatches', { ref: ENGINE_REF, inputs: { via: 'altis-relay' } }).then(function (d) { return d.status === 204; }, function () { return false; });
      }).then(function (started) { return { name: name, engineStarted: started }; });
    }
    // one small JSON file under phone/ on the branch, read, changed by fn and written back
    function change(path, fn, message) {
      return gh('GET', 'contents/' + path + '?ref=' + BRANCH).then(function (r) {
        if (r.status === 404) return { sha: null, j: null }; if (!r.ok) throw ghErr(r, 'خواندن از GitHub');
        return r.json().then(function (f) { var j; try { j = JSON.parse(atob(String(f.content || '').replace(/\s/g, ''))); } catch (e) { j = null; } return { sha: f.sha, j: j }; });
      }).then(function (x) {
        var n2 = fn(x.j); if (!n2) return false;
        var body = { message: message, content: b64(new TextEncoder().encode(JSON.stringify(n2, null, 1))), branch: BRANCH }; if (x.sha) body.sha = x.sha;
        return gh('PUT', 'contents/' + path, body).then(function (r) { if (!r.ok) throw ghErr(r, 'نوشتن در GitHub'); return true; });
      });
    }
    // this device's push address, for the reminder after each session (scripts/market/nudge.mjs): phone/subs.json {v, subs: [{endpoint, at, label}]}, at most 6
    function subscribe(rec, remove) {
      if (!rec || !/^https:\/\/[^\/]+\//.test(rec.endpoint || '')) return Promise.reject(new Error('نشانی اعلان نادرست است'));
      return change('phone/subs.json', function (j) {
        var rest = (j && Array.isArray(j.subs) ? j.subs : []).filter(function (y) { return y.endpoint !== rec.endpoint && y.endpoint !== rec.old; });
        var row = { endpoint: rec.endpoint, at: new Date(now()).toISOString(), label: String(rec.label || '').replace(/[^\w -]/g, '').slice(0, 20) };
        return { v: 1, subs: (remove ? rest : rest.concat([row])).slice(-6) };
      }, 'data: Altis reminder list [skip ci]');
    }
    // a weekday on which TSETMC shows no trade after the close (a public holiday): no more reminders that day
    // days: the last ones, so a holiday stays on record for the validity of the lists (scripts/market/chain.mjs reads them)
    function closedDay(ymd) {
      return change('phone/closed.json', function (j) {
        var D = ((j && (j.days || [j.day])) || []).filter(Boolean); if (D.indexOf(ymd) >= 0) return null;
        return { v: 1, day: ymd, days: D.concat([ymd]).sort().slice(-20), at: new Date(now()).toISOString() };
      }, 'data: no trading on ' + ymd + ' [skip ci]');
    }
    return { check: check, read: read, send: send, codes: codes, subscribe: subscribe, closedDay: closedDay };
  }

  return { create: create, parseDaily: parseDaily, parseIndex: parseIndex, parseTgju: parseTgju, tehran: tehran, fileName: fileName, validToken: validToken, b64: b64, trimOpt: trimOpt, OPT_K: OPT_K, K: K, REPO: REPO, BRANCH: BRANCH, TGJU_KEYS: TGJU_KEYS };
});
