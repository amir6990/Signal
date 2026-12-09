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
    /* forecast lines: calibrated ranges from the forecast ledger (fc-latest.json). A range is a statement about where the price is likely to be, never a direction or a probability of rising. */
    var nF = 0,
      FL = (o.forecasts && o.forecasts.latest) || [],
      SC = (o.scenarios && o.scenarios.by) || {};
    FL.filter(function (f) {
      return f && f.h === 20 && f.range && f.range.p80 && f.range.p95 && f.asOf;
    })
      .sort(function (a, b) {
        return String(a.asset).localeCompare(String(b.asset));
      })
      .forEach(function (f) {
        var nm = String(f.asset).replace(/^[a-z]+:/, ''),
          st = SC[f.asset] && SC[f.asset].active,
          d = ms(f.asOf),
          fid = E({ id: 'fc:' + f.id, type: 'forecast-ledger', src: 'Forecast ledger (calibrated ranges)', tier: 'A', date: d });
        nF++;
        lines.push({
          kind: 'forecast',
          ai: false,
          text: {
            en:
              nm + ': 80% of 20-session outcomes are expected between ' + f.range.p80[0] + ' and ' + f.range.p80[1] + ' (95%: ' + f.range.p95[0] + ' to ' + f.range.p95[1] + '), from the close of ' + ymd(f.asOf) +
              '. This is a range, not a direction. Confirms: ' + (f.confirm || [''])[0] + '. Invalidated if: ' + (f.invalid || [''])[0] + '.' + (st ? ' Current position against the earlier 5-session range: ' + st + '.' : ''),
            fa:
              nm + ': ۸۰٪ نتایج ۲۰ جلسهٔ آینده بین ' + f.range.p80[0] + ' و ' + f.range.p80[1] + ' انتظار می‌رود (۹۵٪: ' + f.range.p95[0] + ' تا ' + f.range.p95[1] + ')، از پایانی ' + ymd(f.asOf) +
              '. این یک بازه است، نه پیش‌بینی جهت.' + (st ? ' جایگاه فعلی نسبت به بازهٔ ۵ جلسهٔ قبل: ' + st + '.' : ''),
          },
          evidence: [fid],
        });
      });
    lines.push({
      kind: 'assumption',
      ai: false,
      text: {
        en:
          'Status: the early-warning detectors failed their pre-registered back-test' +
          (o.backtest ? ' (best result ' + o.backtest.best + ' times the volatility baseline against ' + o.backtest.required + ' required)' : '') +
          '. They are context flags, not signals. ' + (nF ? nF + ' calibrated range forecasts are listed from the forecast ledger; they carry no direction probability.' : 'No forecasts are listed: the forecast ledger has no current forecast.'),
        fa:
          'وضعیت: آشکارسازهای هشدار زودهنگام آزمون پیش‌ثبت‌شدهٔ خود را نگذراندند' +
          (o.backtest ? ' (بهترین نتیجه ' + o.backtest.best + ' برابر مبنا در برابر ' + o.backtest.required + ' لازم)' : '') +
          '. این‌ها نشانهٔ زمینه‌اند، نه سیگنال. ' + (nF ? nF + ' پیش‌بینی بازه‌ای کالیبره از دفتر پیش‌بینی فهرست شده؛ احتمال جهت ندارند.' : 'پیش‌بینی‌ای فهرست نشده است: دفتر پیش‌بینی پیش‌بینی جاری ندارد.'),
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

  /* ---------- the analyst without an API key: a request the person pastes into their own Claude chat, and a strict check of the answer ---------- */
  var KINDS = { fact: 1, interp: 1, assumption: 1, forecast: 1 };
  function prompt(b, o) {
    o = o || {};
    var facts = b.lines.map(function (l) {
        return { kind: l.kind, text: l.text.en, evidence: l.evidence };
      }),
      ev = Object.keys(b.evidence).map(function (k) {
        var r = b.evidence[k];
        return { id: r.id, type: r.type, src: r.src, tier: r.tier, date: new Date(r.date).toISOString().slice(0, 10), url: r.url, title: r.title };
      });
    return [
      'You are the analyst of a personal Economic Intelligence desk covering Iran and the global economy. The owner makes investment decisions; you do not. Write for a finance professional: direct, no filler, no generic introductions.',
      '',
      'TASK: pick the one to three developments in the material below that matter most for markets, businesses or investment decisions in Iran. For each, answer these 8 questions: 1 what happened; 2 why it matters; 3 what underlying trend it indicates; 4 what could happen next; 5 the alternative scenarios; 6 which markets, sectors and assets are affected; 7 over what time horizon; 8 what evidence would confirm or invalidate the analysis.',
      '',
      'RULES (an automatic checker rejects lines that break them):',
      '- Every line has a kind: "fact" (reported or measured, with a source), "interp" (your reading of a fact), "assumption" (something you assume and the reader can check), "forecast" (what you expect).',
      '- A "fact" must cite evidence ids from the EVIDENCE list below. You may add your own sources in "newEvidence" (id starting "ai:", a real https url you actually read, an ISO date YYYY-MM-DD of the source, a title). Do not invent sources, dates or numbers. If you cannot support a statement, make it an "assumption" or leave it out.',
      '- A "forecast" must have: "horizon" (e.g. "2-6 weeks"), "basis" ("frequency" only if the material gives a historical frequency with its sample size, otherwise "judgment"), "confirm": [1-3 observable indicators with a threshold], "invalidate": [1-3 observable indicators with a threshold]. Give a probability only when basis is "frequency".',
      '- State uncertainty explicitly. If the evidence is thin say so. Challenge the obvious reading; include one alternative explanation. The map entries are priors, not measurements. The detectors are unvalidated, so a flag alone is not a reason for action.',
      '- Each line has text in English ("en") and Persian ("fa").',
      '',
      'REPLY WITH JSON ONLY, no prose and no code fences, in this shape:',
      '{"developments":[{"title":{"en":"","fa":""},"lines":[{"kind":"fact","text":{"en":"","fa":""},"evidence":["id"]},{"kind":"forecast","text":{"en":"","fa":""},"horizon":"","basis":"judgment","confirm":[""],"invalidate":[""],"evidence":[]}]}],"newEvidence":[{"id":"ai:1","url":"https://","title":"","date":"YYYY-MM-DD","src":"publisher"}]}',
      '',
      'DATE OF THIS BRIEF: ' +
        new Date(b.builtAt).toISOString().slice(0, 10) +
        '; latest market data: ' +
        (b.asOf ? new Date(b.asOf).toISOString().slice(0, 10) : 'unknown'),
      '',
      'MATERIAL (statements the system already made):',
      JSON.stringify(facts),
      '',
      'EVIDENCE:',
      JSON.stringify(ev),
      o.note ? '\nNOTE FROM THE OWNER: ' + o.note : '',
    ].join('\n');
  }
  function validate(ans, b, now) {
    var out = { lines: [], evidence: {}, rejected: [], titles: [] },
      ne = {},
      bad = function (why, x) {
        out.rejected.push({ why: why, line: x });
      };
    ((ans && Array.isArray(ans.newEvidence)) ? ans.newEvidence : []).forEach(function (r) {
      var d = r && Date.parse(r.date);
      if (r && /^ai:[\w-]+$/.test(r.id || '') && /^https:\/\/[^\s]+$/.test(r.url || '') && isFinite(d) && d <= (now || Date.now()) + 864e5 && r.title) {
        var rec = {
          id: r.id,
          type: 'news',
          src: String(r.src || r.url.split('/')[2]).slice(0, 60),
          tier: 'C',
          date: d,
          url: r.url,
          title: String(r.title).slice(0, 200),
          unverified: true,
        };
        ne[r.id] = rec;
        out.evidence[r.id] = rec;
      } else bad('source rejected (needs id "ai:…", an https url, a valid past date and a title)', r);
    });
    var known = function (i) {
      return b.evidence[i] || ne[i];
    };
    ((ans && Array.isArray(ans.developments)) ? ans.developments : []).forEach(function (dev) {
      var title = (dev && dev.title && (dev.title.en || dev.title)) || '';
      if (title) out.titles.push(title);
      ((dev && Array.isArray(dev.lines)) ? dev.lines : []).forEach(function (l) {
        if (!l || !KINDS[l.kind]) return bad('unknown kind', l);
        var t = l.text && (l.text.en || (typeof l.text === 'string' && l.text));
        if (!t || typeof t !== 'string') return bad('no text', l);
        var ids = Array.isArray(l.evidence) ? l.evidence : [],
          miss = ids.filter(function (i) {
            return !known(i);
          });
        if (miss.length) return bad('cites evidence that does not exist: ' + miss.join(', '), l);
        if (l.kind === 'fact' && !ids.length) return bad('a fact needs at least one source', l);
        var line = { kind: l.kind, ai: true, dev: title, text: { en: t, fa: (l.text && l.text.fa) || t }, evidence: ids };
        if (l.kind === 'forecast') {
          var c = Array.isArray(l.confirm) ? l.confirm.filter(Boolean) : [],
            v = Array.isArray(l.invalidate) ? l.invalidate.filter(Boolean) : [];
          if (!l.horizon || !c.length || !v.length || (l.basis !== 'frequency' && l.basis !== 'judgment'))
            return bad('a forecast needs horizon, basis, and at least one confirming and one invalidating indicator', l);
          line.horizon = String(l.horizon);
          line.basis = l.basis;
          line.confirm = c;
          line.invalidate = v;
          if (l.basis === 'frequency' && typeof l.probability === 'number' && l.probability >= 0 && l.probability <= 1 && ids.length)
            line.probability = l.probability;
        }
        out.lines.push(line);
      });
    });
    return out;
  }

  /* The feed other modules read (portfolio alerts): Hub.intel.feed() → items { id, severity 'watch'|'elevated', tier, assets[], classes[], sectors[], text{en,fa}, asOf, link }.
   Detectors failed their pre-registered back-test, so no item is ever 'alert' and every item is tier 'C': the portfolio router then sends them to the digest at most. */
  var CLASS = { USD: ['fx_ir'], USDT: ['fx_ir', 'crypto'], COIN: ['gold_ir'], GOLD18: ['gold_ir'], OUNCE: ['gold_ir', 'global'], BRENT: ['oil_energy', 'global'], TEDPIX: ['equity_ir'] };
  function ymd(d) {
    d = String(d);
    return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));
  }
  function uniq(a) {
    return a.filter(function (x, i) {
      return a.indexOf(x) === i;
    });
  }
  function feed(evs, conf, nowMs) {
    var out = [],
      inConf = {};
    (conf || []).forEach(function (c) {
      var ser = uniq([c.series].concat((c.with || []).map(function (w) { return String(w).split(':')[1]; }))).filter(function (k) { return SERIES[k]; });
      inConf[c.series + '|' + c.d] = 1;
      out.push({
        id: 'intel:conf:' + c.series + ':' + c.d,
        severity: 'elevated',
        tier: 'C',
        assets: ser.map(function (k) { return SERIES[k]; }),
        classes: uniq([].concat.apply([], ser.map(function (k) { return CLASS[k] || []; }))),
        sectors: [],
        text: {
          en: 'Two early-warning flags on linked markets within 2 weeks (' + (c.with || []).join(' + ') + '). Detectors are unvalidated.',
          fa: 'دو هشدار زودهنگام در بازارهای مرتبط در ۲ هفته (' + (c.with || []).join(' + ') + '). آشکارسازها اعتبارسنجی نشده‌اند.',
        },
        asOf: ymd(c.d),
        link: '#area-economy',
      });
    });
    (evs || []).forEach(function (e) {
      if (inConf[e.series + '|' + e.d]) return;
      out.push({
        id: 'intel:' + e.det + ':' + e.series + ':' + e.d,
        severity: 'watch',
        tier: 'C',
        assets: SERIES[e.series] ? [SERIES[e.series]] : [],
        classes: CLASS[e.series] || [],
        sectors: [],
        text: {
          en: (e.ratio ? e.ratio + ' ratio' : e.series + ' weekly move') + ' flagged by ' + e.det + ' (unvalidated)',
          fa: (e.ratio ? 'نسبت ' + e.ratio : 'حرکت هفتگی ' + e.series) + ' توسط ' + e.det + ' (اعتبارسنجی‌نشده)',
        },
        asOf: ymd(e.d),
        link: '#area-economy',
      });
    });
    return out.filter(function (x) { return !nowMs || nowMs - x.asOf < 21 * 864e5; });
  }

  var GROUP = { USD: 'fx', USDT: 'fx', COIN: 'gold', GOLD18: 'gold', OUNCE: 'gold', BRENT: 'oil', TEDPIX: 'equity' },
    NEAR = { 'fx|gold': 1, 'fx|equity': 1, 'gold|oil': 1, 'oil|fx': 1 };
  function linked(a, b) {
    var x = GROUP[a],
      y = GROUP[b];
    return x === y || NEAR[x + '|' + y] || NEAR[y + '|' + x];
  }
  function feedFromSeries(series, nowMs) {
    var ev = events(series, 3),
      sig = ev.map(function (e) {
        return { det: e.det, w: e.w, d: e.d, series: e.series };
      });
    return feed(ev, D.d7(sig, linked), nowMs);
  }

  var api = { feedFromSeries: feedFromSeries, linked: linked, feed: feed, CLASS: CLASS, build: build, select: select, events: events, unsupportedFacts: unsupportedFacts, prompt: prompt, validate: validate, SERIES: SERIES, CAT: CAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    var Hub = (root.Hub = root.Hub || {});
    Hub.intel = Hub.intel || {};
    Hub.intel.brief = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
