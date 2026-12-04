/* Hub.scorecard — directive 46 · step 4: past decisions against what really happened.
   Every central build writes one row per asset and horizon whose view is up or down (the engine's own view, actionable or not).
   Rows of one asset+horizon never overlap: a new row is written only after the horizon of the previous one has passed, so the
   outcomes are independent enough for a confidence interval to mean something.
   After the horizon has passed the row is scored on the same adjusted bars the engine uses: forward return over H sessions.
   Reported: hit rate with Wilson 95% interval, mean signed return after the fixed round-trip cost and after DOUBLE that cost,
   always with n. Actionable (code 'ok') and not actionable rows are kept apart — the first is the real record, the second shows
   what the gate filters out. Nothing here changes a decision; it only measures them.
   Store: hub.scorecard.v1 {v:'sc1', items:[[key,sym,cls,h,dir,ok,code,d0,p0,ret|null,dN]], at}. Published with the central file. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.scorecard.v1', HD = { s: 10, m: 40, l: 120 }, HFA = { s: 'کوتاه‌مدت', m: 'میان‌مدت', l: 'بلندمدت' }, COST = 0.012, CAP = 60000;
  var isF = function (x) { return typeof x === 'number' && isFinite(x); };
  var ST = function () { return Hub.util && Hub.util.store; };
  function load() { var S = ST() && ST().get(KEY, null); return S && S.v === 'sc1' && Array.isArray(S.items) ? S : { v: 'sc1', items: [], at: 0 }; }
  function save(S) {
    if (S.items.length > CAP) { var sc = S.items.filter(function (r) { return r[9] != null; }), op = S.items.filter(function (r) { return r[9] == null; }); S.items = sc.slice(-(CAP - op.length)).concat(op); }
    S.at = Date.now(); try { ST().set(KEY, S); } catch (e) { /* storage full: the card keeps working from memory */ } }
  function wilson(k, n) { if (!n) return null; var z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - w), Math.min(1, c + w)]; }
  function idx(X, d) { var i = X.d.indexOf(d); return i; }

  /* record the views of this central build, then score every row whose horizon has passed */
  function update(by, zmap) {
    if (!by || !zmap || !ST()) return null; var S = load(), last = {}, add = 0, done = 0;
    S.items.forEach(function (r) { var k = r[0] + '|' + r[3]; if (!last[k] || r[7] > last[k]) last[k] = r[7]; });
    Object.keys(by).forEach(function (k) { var r = by[k], z = zmap[k], X = z && z.R && z.R.X; if (!r || !r.hzv || !X || X.n < 60 || (z.a && z.a.sample) || r.dataState && r.dataState !== 'fresh') return;
      var d0 = X.d[X.n - 1], p0 = X.c[X.n - 1]; if (!isF(p0) || p0 <= 0) return;
      ['s', 'm', 'l'].forEach(function (h) { var v = r.hzv[h]; if (!v) return;
        var lk = last[k + '|' + h], i = lk ? X.d.indexOf(lk) : -1; if (lk && (i < 0 ? false : X.n - 1 - i < HD[h])) return;   // previous row of this asset+horizon is still running
        S.items.push([k, r.sym || '', r.cls || '', h, v.view === 'up' ? 1 : v.view === 'down' ? -1 : 0, v.code === 'ok' ? 1 : 0, v.code || '', d0, +p0.toPrecision(7), null, 0]); add++; last[k + '|' + h] = d0; }); });
    S.items.forEach(function (r) { if (r[9] != null) return; var z = zmap[r[0]], X = z && z.R && z.R.X; if (!X) return; var i = idx(X, r[7]); if (i < 0) return; var H = HD[r[3]];
      if (X.n - 1 - i < H) return; var p1 = X.c[i + H], p0 = X.c[i]; if (!isF(p1) || !isF(p0) || p0 <= 0) return; r[9] = +(p1 / p0 - 1).toFixed(5); r[10] = X.d[i + H]; done++; });
    save(S); return { added: add, scored: done, rows: S.items.length }; }

  function stat(rows) { rows = rows.filter(function (r) { return r[4] !== 0; }); var n = rows.length; if (!n) return { n: 0 };
    var s1 = rows.map(function (r) { return r[4] * r[9] - COST; }), s2 = rows.map(function (r) { return r[4] * r[9] - 2 * COST; }), k = s1.filter(function (x) { return x > 0; }).length, kg = rows.filter(function (r) { return r[4] * r[9] > 0; }).length;
    var m = function (a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; };
    return { n: n, hitNet: k / n, ciNet: wilson(k, n), hitGross: kg / n, avgNet: m(s1), avg2: m(s2), avgGross: m(rows.map(function (r) { return r[4] * r[9]; })) }; }
  function summary() { var S = load(), all = S.items, sc = all.filter(function (r) { return r[9] != null; }), pend = all.length - sc.length, out = { rows: all.length, scored: sc.length, pending: pend, at: S.at, cost: COST, groups: [] };
    out.base = {}; ['s', 'm', 'l'].forEach(function (h) { var rs = sc.filter(function (r) { return r[3] === h; }), k = rs.filter(function (r) { return r[9] - COST > 0; }).length; out.base[h] = { n: rs.length, hit: rs.length ? k / rs.length : null, avgNet: rs.length ? rs.reduce(function (a, r) { return a + r[9] - COST; }, 0) / rs.length : null }; });
    var cut = function (rows, name, fn) { out.groups.push(Object.assign({ name: name }, stat(rows.filter(fn)))); };
    [[1, 'قابل اقدام (دروازهٔ اعتبار «تأییدشده»)'], [0, 'غیرقابل اقدام (فقط دید موتور)']].forEach(function (a) { var rs = sc.filter(function (r) { return r[5] === a[0]; });
      out.groups.push(Object.assign({ name: a[1], key: 'all' + a[0] }, stat(rs)));
      ['s', 'm', 'l'].forEach(function (h) { out.groups.push(Object.assign({ name: a[1].split(' ')[0] + ' · ' + HFA[h], key: a[0] + h, sub: true }, stat(rs.filter(function (r) { return r[3] === h; })))); }); });
    var f = sc.filter(function (r) { return r[5] === 1; }); out.actionable = stat(f); out.other = stat(sc.filter(function (r) { return r[5] === 0; }));
    // earliest and latest scored session, for the reader to see the span
    out.span = sc.length ? [sc.reduce(function (m, r) { return Math.min(m, r[7]); }, 1e9), sc.reduce(function (m, r) { return Math.max(m, r[10]); }, 0)] : null; return out; }

  Hub.scorecard = { KEY: KEY, HD: HD, HFA: HFA, COST: COST, load: load, update: update, summary: summary, stat: stat, wilson: wilson };
  if (typeof module !== 'undefined' && module.exports) module.exports = Hub.scorecard;
})(typeof window !== 'undefined' ? window : globalThis);
