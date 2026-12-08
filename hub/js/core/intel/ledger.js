/* =====================================================================
 * ECONOMIC INTELLIGENCE — the forecast ledger (pure: no DOM, no store, no network).
 * A forecast is registered the moment a validated analysis is saved, with its horizon, its confirm / invalidate evidence and its basis.
 * Grading is by the person: free-text criteria cannot be checked by a program, and a program that pretended to would grade itself favourably.
 *   entry: { id, at, dev, text{en,fa}, horizon, due (ms|null), basis, probability?, confirm[], invalidate[], evidence[], ai,
 *            status: 'open'|'confirmed'|'invalidated'|'expired', gradedAt?, note? }
 *   open + due in the past → "needs grading" (shown on the Overview as a review item).
 *   score(entries): counts, hit rate with a Wilson 95% interval (only when graded n >= 1), Brier score only for entries that carry a probability.
 * ===================================================================== */
(function (root) {
  'use strict';
  var DAY = 864e5,
    UNIT = { d: 1, day: 1, days: 1, w: 7, wk: 7, week: 7, weeks: 7, m: 30, mo: 30, month: 30, months: 30, q: 91, quarter: 91, quarters: 91, y: 365, yr: 365, year: 365, years: 365 };
  function parseHorizon(s, at) {
    s = String(s || '').toLowerCase();
    var m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
      return isFinite(t) && t > at ? t : null;
    }
    m = s.match(/(\d+(?:\.\d+)?)\s*(days?|d|weeks?|wks?|w|months?|mo|quarters?|q|years?|yrs?|y)\b/);
    if (m && UNIT[m[2]]) return at + Math.round(parseFloat(m[1]) * UNIT[m[2]] * DAY);
    return null;
  }
  function hash(s) {
    var x = 5381;
    for (var i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0;
    return (x >>> 0).toString(36);
  }
  function fromAnswer(rec) {
    return ((rec && rec.lines) || [])
      .filter(function (l) {
        return l && l.kind === 'forecast';
      })
      .map(function (l, i) {
        var at = rec.at;
        return {
          id: 'f' + at.toString(36) + hash((l.dev || '') + JSON.stringify(l.text)) + i,
          at: at,
          dev: l.dev || '',
          text: l.text,
          horizon: l.horizon,
          due: parseHorizon(l.horizon, at),
          basis: l.basis,
          probability: typeof l.probability === 'number' ? l.probability : undefined,
          confirm: l.confirm || [],
          invalidate: l.invalidate || [],
          evidence: l.evidence || [],
          ai: !!l.ai,
          status: 'open',
        };
      });
  }
  function add(ledger, entries) {
    var have = {};
    ledger.forEach(function (e) {
      have[e.id] = 1;
    });
    return ledger.concat(
      entries.filter(function (e) {
        return !have[e.id];
      }),
    );
  }
  function grade(ledger, id, status, now, note) {
    if (['confirmed', 'invalidated', 'expired'].indexOf(status) < 0) return null;
    var hit = false,
      out = ledger.map(function (e) {
        if (e.id !== id) return e;
        hit = true;
        return Object.assign({}, e, { status: status, gradedAt: now, note: note ? String(note).slice(0, 300) : undefined });
      });
    return hit ? out : null;
  }
  function dueNow(ledger, now) {
    return ledger.filter(function (e) {
      return e.status === 'open' && e.due && e.due <= now;
    });
  }
  function wilson(k, n) {
    if (!n) return null;
    var z = 1.96,
      p = k / n,
      d = 1 + (z * z) / n,
      c = p + (z * z) / (2 * n),
      r = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
    return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
  }
  function score(ledger) {
    var g = ledger.filter(function (e) {
        return e.status === 'confirmed' || e.status === 'invalidated';
      }),
      k = g.filter(function (e) {
        return e.status === 'confirmed';
      }).length,
      pr = g.filter(function (e) {
        return typeof e.probability === 'number';
      }),
      brier = pr.length
        ? pr.reduce(function (a, e) {
            var o = e.status === 'confirmed' ? 1 : 0;
            return a + Math.pow(e.probability - o, 2);
          }, 0) / pr.length
        : null,
      by = {};
    g.forEach(function (e) {
      var b = (by[e.basis] = by[e.basis] || { n: 0, k: 0 });
      b.n++;
      if (e.status === 'confirmed') b.k++;
    });
    return {
      total: ledger.length,
      open: ledger.filter(function (e) {
        return e.status === 'open';
      }).length,
      expired: ledger.filter(function (e) {
        return e.status === 'expired';
      }).length,
      graded: g.length,
      confirmed: k,
      rate: g.length ? k / g.length : null,
      ci: wilson(k, g.length),
      brier: brier,
      brierN: pr.length,
      byBasis: by,
      note: g.length < 20 ? 'Fewer than 20 graded forecasts: the hit rate is not yet informative.' : null,
    };
  }
  var api = { parseHorizon: parseHorizon, fromAnswer: fromAnswer, add: add, grade: grade, dueNow: dueNow, score: score, wilson: wilson };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    var Hub = (root.Hub = root.Hub || {});
    Hub.intel = Hub.intel || {};
    Hub.intel.ledger = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
