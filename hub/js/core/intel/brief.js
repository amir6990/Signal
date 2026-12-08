/* =====================================================================
 * ECONOMIC INTELLIGENCE — the brief builder (pure: no DOM, no store, no network, no AI).
 * build({ now, series, news, map, ai:false }) → { asOf, lines:[{ kind, ai, text:{en,fa}, evidence:[ids] }], evidence:{ id → record }, events, status }
 *   kind: 'fact' · 'interp' · 'assumption' · 'forecast'   (the four statement types the capability separates)
 *   evidence record: { id, type:'price'|'news'|'map', src, tier:'A'|'B'|'C', date (ms), url?, title? }
 * Rules enforced here, tested in tests/intel and tests/acceptance/a04_a09_ops.js:
 *   • a 'fact' line without at least one evidence record that has a tier and a date is never emitted;
 *   • an 'interp' line says which fact it reads and which map entry it uses; map entries are priors, never measurements;
 *   • there are no 'forecast' lines until the forecast ledger exists (no probability is invented);
 *   • detectors are shown as unvalidated while the back-test says so; nothing here raises an alert on a detector alone;
 *   • AI lines are not produced here. build({ai:true, aiLines}) only passes through lines that are already marked ai:true.
 * ===================================================================== */
(function (root) {
  'use strict';
  var D = typeof module !== 'undefined' && module.exports ? require('./detect.js') : root.Hub && root.Hub.intel && root.Hub.intel.detect;
  var SERIES = {
    USD: 'دلار آزاد تهران',
    USDT: 'تتر (USDT)',
    COIN: 'سکه امامی',
    GOLD18: 'طلای ۱۸ عیار',
    OUNCE: 'انس جهانی طلا',
    BRENT: 'نفت برنت',
    TEDPIX: 'شاخص کل بورس',
  };
  var NAME = {
    USD: ['Free-market USD', 'دلار آزاد'],
    USDT: ['USDT', 'تتر'],
    COIN: ['Emami coin', 'سکه امامی'],
    GOLD18: ['18k gold', 'طلای ۱۸ عیار'],
    OUNCE: ['Gold ounce', 'انس طلا'],
    BRENT: ['Brent oil', 'نفت برنت'],
    TEDPIX: ['TEDPIX index', 'شاخص کل'],
  };
  var CAT = {
    fx: ['FX', 'ارز'],
    infl: ['Inflation and money', 'تورم و نقدینگی'],
    rates: ['Rates and monetary policy', 'نرخ بهره و سیاست پولی'],
    fiscal: ['Budget and tax', 'بودجه و مالیات'],
    equity: ['Equities', 'بازار سهام'],
    gold: ['Gold and coin', 'طلا و سکه'],
    oil: ['Oil and energy', 'نفت و انرژی'],
    geo: ['Sanctions and geopolitics', 'تحریم و ژئوپلیتیک'],
    trade: ['Foreign trade', 'تجارت خارجی'],
    bank: ['Banks and credit', 'بانک و اعتبار'],
  };
  var ASSET = {
    equity_ir: ['Iran equities', 'سهام ایران'],
    fx_ir: ['USD/rial', 'دلار/ریال'],
    gold_ir: ['coin and gold in rial', 'سکه و طلا (ریال)'],
    bonds_ir: ['Iran bonds', 'اوراق ایران'],
    real_estate_ir: ['housing', 'مسکن'],
    crypto: ['crypto', 'رمزارز'],
    oil: ['oil', 'نفت'],
    gold_global: ['gold ounce', 'انس طلا'],
    global_rates: ['global rates', 'نرخ جهانی'],
  };
  var TIERNAME = { A: 'primary source', B: 'specialist press', C: 'general press' };
  function ymd(d) {
    d = String(d);
    return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
  }
  function ms(d) {
    d = String(d);
    return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));
  }
  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function pct(x) {
    return (x > 0 ? '+' : '') + (x * 100).toFixed(Math.abs(x) >= 0.1 ? 0 : 1) + '%';
  }
  function lastWeek(W) {
    var C = D.closes(W);
    return C.length ? C[C.length - 1] : null;
  }

  /* items of the archive inside [from, to) (ms). Pure helper: Hub.intel.archive.range wraps the monthly files with it. */
  function select(items, from, to) {
    return (items || []).filter(function (x) {
      return x && x.d >= from && x.d < to;
    });
  }

  /* detector events on the weekly series, restricted to the last `weeks` weeks of each series. */
  function events(series, weeks) {
    var out = [],
      W = {};
    Object.keys(SERIES).forEach(function (k) {
      if (series[SERIES[k]] && series[SERIES[k]].w) W[k] = series[SERIES[k]].w;
    });
    function add(list, key, extra) {
      var lw = lastWeek(W[key]);
      if (!lw) return;
      list.forEach(function (e) {
        if (lw.w - e.w < weeks) out.push(Object.assign({ series: key, last: lw.d }, e, extra || {}));
      });
    }
    ['USD', 'COIN', 'OUNCE', 'BRENT', 'TEDPIX'].forEach(function (k) {
      if (W[k]) add(D.d1(W[k]), k);
    });
    if (W.USDT && W.USD) add(D.d3(W.USDT, W.USD), 'USDT', { ratio: 'USDT/USD' });
    if (W.COIN && W.OUNCE && W.USD) add(D.d3(W.COIN, D.product(W.OUNCE, W.USD)), 'COIN', { ratio: 'COIN/(OUNCE×USD)' });
    if (W.TEDPIX && W.USD) add(D.d3(W.TEDPIX, W.USD), 'TEDPIX', { ratio: 'TEDPIX/USD' });
    return out.sort(function (a, b) {
      return b.w - a.w;
    });
  }
  // detector event → transmission-map entry (a prior); events with no mapped type get no interpretation
  function mapId(e) {
    if (e.det === 'D1' && e.series === 'USD') return 'fx_free_break';
    if (e.det === 'D1' && e.series === 'OUNCE') return 'gold_global_trend';
    if (e.det === 'D1' && e.series === 'BRENT') return e.dir > 0 ? 'oil_up' : 'oil_down';
    if (e.det === 'D3' && e.ratio === 'COIN/(OUNCE×USD)') return 'coin_bubble_extreme';
    return null;
  }

  function build(o) {
    o = o || {};
    var now = o.now || Date.now(),
      series = o.series || {},
      news = o.news || [],
      map = o.map && o.map.events ? o.map.events : [],
      lines = [],
      ev = {},
      weeks = o.weeks || 2;
    function E(rec) {
      ev[rec.id] = rec;
      return rec.id;
    }
    function fact(en, fa, ids) {
      var ok =
        ids.length &&
        ids.every(function (i) {
          var r = ev[i];
          return r && r.tier && r.date > 0;
        });
      if (ok) lines.push({ kind: 'fact', ai: false, text: { en: en, fa: fa }, evidence: ids });
      return ok;
    }
    var evs = events(series, weeks),
      seen = {};
    evs.forEach(function (e) {
      var key = e.det + e.series + (e.ratio || '') + e.w;
      if (seen[key]) return;
      seen[key] = 1;
      var nm = NAME[e.series],
        W = series[SERIES[e.series]].w,
        C = D.closes(W),
        ix = C.map(function (x) {
          return x.d;
        }).indexOf(e.d),
        c1 = C[ix],
        c0 = C[ix - 1],
        pid = E({
          id: 'px:' + e.series + ':' + e.d,
          type: 'price',
          src: e.series === 'OUNCE' || e.series === 'BRENT' ? 'TGJU / Yahoo Finance' : 'TGJU / TSETMC',
          tier: 'A',
          date: ms(e.d),
        });
      var ids = [pid],
        en,
        fa;
      if (e.det === 'D1') {
        var wc = c0 ? c1.c / c0.c - 1 : null;
        en =
          nm[0] +
          ' moved ' +
          (wc == null ? '' : pct(wc) + ' ') +
          'in the week to ' +
          ymd(e.d) +
          ', ' +
          Math.abs(e.size).toFixed(1) +
          ' standard deviations of its own 52-week range (price-break detector).';
        fa =
          nm[1] +
          ' در هفتهٔ منتهی به ' +
          ymd(e.d) +
          (wc == null ? '' : ' ' + pct(wc)) +
          ' حرکت کرد؛ ' +
          Math.abs(e.size).toFixed(1) +
          ' برابر انحراف معیار ۵۲ هفتهٔ خودش (آشکارساز شکست قیمت).';
      } else {
        en =
          'The ratio ' +
          e.ratio +
          ' is ' +
          Math.abs(e.size).toFixed(1) +
          ' standard deviations ' +
          (e.dir > 0 ? 'above' : 'below') +
          ' its 52-week mean in the week to ' +
          ymd(e.d) +
          ' (dislocation detector).';
        fa =
          'نسبت ' +
          e.ratio +
          ' در هفتهٔ منتهی به ' +
          ymd(e.d) +
          ' ' +
          Math.abs(e.size).toFixed(1) +
          ' انحراف معیار ' +
          (e.dir > 0 ? 'بالاتر از' : 'پایین‌تر از') +
          ' میانگین ۵۲ هفته است (آشکارساز فاصله از نرخ طبیعی).';
      }
      if (!fact(en, fa, ids)) return;
      var mid = mapId(e),
        m =
          mid &&
          map.filter(function (x) {
            return x.id === mid;
          })[0];
      if (m) {
        var mrec = E({
          id: 'map:' + mid,
          type: 'map',
          src: 'transmission map ' + (o.map.version || ''),
          tier: 'C',
          date: o.map.asOf ? Date.parse(o.map.asOf) : now,
          title: m.name.en,
        });
        var eff = m.effects
            .slice(0, 4)
            .map(function (x) {
              return (ASSET[x.asset] || [x.asset, x.asset])[0] + ' ' + x.sign;
            })
            .join('; '),
          effFa = m.effects
            .slice(0, 4)
            .map(function (x) {
              return (ASSET[x.asset] || [x.asset, x.asset])[1] + ' ' + x.sign;
            })
            .join('؛ ');
        lines.push({
          kind: 'interp',
          ai: false,
          text: {
            en: 'Usual reading of "' + m.name.en + '" (a reviewed prior, not a measurement): ' + eff + '. Typical lag: ' + m.lag + '. ' + m.iran_notes,
            fa: 'خوانش معمول «' + m.name.fa + '» (فرض بازبینی‌شده، نه اندازه‌گیری): ' + effFa + '. وقفهٔ معمول: ' + m.lag + '.',
          },
          evidence: ids.concat([mrec]),
        });
        lines.push({
          kind: 'assumption',
          ai: false,
          text: {
            en: 'To confirm: ' + m.confirm.join('; ') + '. To invalidate: ' + (m.invalidate.join('; ') || 'not defined') + '.',
            fa: 'تأیید با: ' + m.confirm.join('؛ ') + '. ابطال با: ' + (m.invalidate.join('؛ ') || 'تعریف نشده') + '.',
          },
          evidence: [mrec],
        });
      }
    });
    if (!evs.length)
      lines.push({
        kind: 'assumption',
        ai: false,
        text: {
          en: 'No detector fired in the last ' + weeks + ' weeks. That is not evidence that nothing is happening: the detectors have not been validated.',
          fa: 'در ' + weeks + ' هفتهٔ اخیر هیچ آشکارسازی فعال نشد. این به معنای نبودِ رویداد نیست: آشکارسازها هنوز اعتبارسنجی نشده‌اند.',
        },
        evidence: [],
      });
    // news: topic volume this week; the intensity test (D6) only with 8 earlier weeks of archive
    var wk = 7 * 864e5,
      cur = select(news, now - wk, now + 864e5),
      arch = news.length
        ? (Math.max.apply(
            null,
            news.map(function (x) {
              return x.d;
            }),
          ) -
            Math.min.apply(
              null,
              news.map(function (x) {
                return x.d;
              }),
            )) /
          864e5
        : 0;
    var by = {};
    cur.forEach(function (x) {
      (x.c || []).forEach(function (c) {
        (by[c] = by[c] || []).push(x);
      });
    });
    Object.keys(by)
      .sort(function (a, b) {
        return by[b].length - by[a].length;
      })
      .slice(0, 3)
      .forEach(function (c) {
        var L = by[c].sort(function (a, b) {
            return b.d - a.d;
          }),
          outl = {};
        L.forEach(function (x) {
          outl[x.s] = 1;
        });
        var no = Object.keys(outl).length;
        var ids = L.filter(function (x) {
          return x.tier && x.l;
        })
          .slice(0, 3)
          .map(function (x) {
            return E({ id: 'news:' + hash(x.l), type: 'news', src: x.s, tier: x.tier, date: x.d, url: x.l, title: x.t });
          });
        var best =
          ids
            .map(function (i) {
              return ev[i].tier;
            })
            .sort()[0] || 'C';
        var wks = [];
        for (var i = 9; i >= 0; i--)
          wks.push(
            select(news, now - (i + 1) * wk, now - i * wk).filter(function (x) {
              return (x.c || []).indexOf(c) >= 0;
            }).length,
          );
        var t = arch >= 8 * 7 + 7 ? D.d6(wks, no) : null,
          tail = t
            ? t.fires
              ? ' Unusually high against its own 8-week average of ' + t.mu.toFixed(1) + ' (p ' + t.p.toExponential(1) + '; detector not yet validated).'
              : ' Within its normal range (8-week average ' + t.mu.toFixed(1) + ').'
            : ' No intensity test yet: the archive holds ' + Math.round(arch) + ' days and the test needs 63.';
        fact(
          L.length +
            ' headlines tagged "' +
            CAT[c][0] +
            '" in the last 7 days from ' +
            no +
            ' outlet' +
            (no === 1 ? '' : 's') +
            '; best source tier ' +
            best +
            ' (' +
            TIERNAME[best] +
            ').' +
            tail,
          L.length +
            ' خبر با برچسب «' +
            CAT[c][1] +
            '» در ۷ روز اخیر از ' +
            no +
            ' منبع؛ بهترین سطح منبع ' +
            best +
            '.' +
            (t ? '' : ' آزمون شدت خبر هنوز ممکن نیست: بایگانی ' + Math.round(arch) + ' روزه است و آزمون به ۶۳ روز نیاز دارد.'),
          ids,
        );
      });
    lines.push({
      kind: 'assumption',
      ai: false,
      text: {
        en:
          'Status: the early-warning detectors failed their pre-registered back-test' +
          (o.backtest ? ' (best result ' + o.backtest.best + ' times the volatility baseline against ' + o.backtest.required + ' required)' : '') +
          '. They are context flags, not signals. No forecasts are listed: the forecast ledger does not exist yet.',
        fa:
          'وضعیت: آشکارسازهای هشدار زودهنگام آزمون پیش‌ثبت‌شدهٔ خود را نگذراندند' +
          (o.backtest ? ' (بهترین نتیجه ' + o.backtest.best + ' برابر مبنا در برابر ' + o.backtest.required + ' لازم)' : '') +
          '. این‌ها نشانهٔ زمینه‌اند، نه سیگنال. پیش‌بینی‌ای فهرست نشده است: دفتر پیش‌بینی هنوز ساخته نشده است.',
      },
      evidence: [],
    });
    if (o.ai && Array.isArray(o.aiLines))
      o.aiLines.forEach(function (l) {
        if (l && l.ai === true && l.text) lines.push(l);
      });
    var asOf = 0;
    Object.keys(SERIES).forEach(function (k) {
      var w = series[SERIES[k]] && series[SERIES[k]].w,
        lw = w && lastWeek(w);
      if (lw && ms(lw.d) > asOf) asOf = ms(lw.d);
    });
    return {
      asOf: asOf,
      builtAt: now,
      lines: lines,
      evidence: ev,
      events: evs,
      status: { detectorsValidated: false, archiveDays: Math.round(arch), aiOn: !!o.ai },
    };
  }
  // facts without evidence, or with evidence missing a tier or date: used by the acceptance check
  function unsupportedFacts(b) {
    return b.lines.filter(function (l) {
      return (
        l.kind === 'fact' &&
        !(
          l.evidence &&
          l.evidence.length &&
          l.evidence.every(function (i) {
            var r = b.evidence[i];
            return r && r.tier && r.date > 0;
          })
        )
      );
    });
  }

  var api = { build: build, select: select, events: events, unsupportedFacts: unsupportedFacts, SERIES: SERIES, CAT: CAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    var Hub = (root.Hub = root.Hub || {});
    Hub.intel = Hub.intel || {};
    Hub.intel.brief = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
