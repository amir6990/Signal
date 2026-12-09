/* =====================================================================
 * ECONOMIC INTELLIGENCE — the in-app part (Economy area: «Intelligence brief» and «Watchlist»; flags for the Overview).
 *   Hub.intel.archive.range(fromMs, toMs) → Promise of the archived headlines in that window (monthly files hub/data/intel/news-YYYY-MM.json,
 *                                            appended by the intel-collect workflow; read-only here, so this module owns no store key yet)
 *   Hub.intel.brief.build({ai:false, …})   pure builder in intel/brief.js (also run by tests/intel and the acceptance suite)
 *   Hub.area.provide('economy', …)         the two screens; attention() feeds «What matters now»
 * Nothing here calls an AI. The AI analyst is a later step; its lines will be encrypted files that this module decrypts with a passphrase held on the device.
 * Statements are tagged Fact · Interpretation · Assumption · Forecast; every Fact shows its source tier and date. Detectors are shown as unvalidated.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = (root.Hub = root.Hub || {});
  if (!Hub.util || !Hub.intel || !Hub.intel.brief || !Hub.intel.detect || !Hub.intel.ledger) return;
  var U = Hub.util,
    h = U.h,
    B = Hub.intel.brief,
    D = Hub.intel.detect,
    L = Hub.intel.ledger,
    SITE = 'https://amir6990.github.io/Signal/hub/',
    CACHE = {},
    TTL = 10 * 60 * 1000;
  function log(msg, e) {
    try {
      U.errors.log('intel', msg, { err: String((e && e.message) || e).slice(0, 160) });
    } catch (x) {
      /* the log itself must never break a page */
    }
  }

  /* ---------- data: published files, relative first, then the public site (desktop app has no local data folder) ---------- */
  function get(name) {
    var c = CACHE[name];
    if (c && Date.now() - c.at < TTL) return c.p;
    var urls = ['data/intel/' + name, SITE + 'data/intel/' + name],
      go = function (i) {
        return fetch(urls[i] + '?t=' + Math.floor(Date.now() / TTL), { cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .catch(function (e) {
            if (i + 1 < urls.length) return go(i + 1);
            throw e;
          });
      };
    var p = go(0);
    CACHE[name] = { at: Date.now(), p: p };
    p.catch(function () {
      delete CACHE[name];
    });
    return p;
  }
  function months(from, to) {
    var o = [],
      d = new Date(Date.UTC(new Date(from).getUTCFullYear(), new Date(from).getUTCMonth(), 1));
    while (d.getTime() <= to) {
      o.push(d.toISOString().slice(0, 7));
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return o;
  }
  function range(from, to) {
    return Promise.all(
      months(from, to).map(function (m) {
        return get('news-' + m + '.json').then(
          function (f) {
            return f.items || [];
          },
          function (e) {
            if (!/HTTP 404/.test(String(e && e.message))) log('news archive ' + m, e);
            return [];
          },
        );
      }),
    ).then(function (L) {
      return B.select([].concat.apply([], L), from, to);
    });
  }
  function series() {
    var S = U.store.getRO ? U.store.getRO('hub.longview.v1', null) : U.store.get('hub.longview.v1', null);
    return (S && S.data) || {};
  }
  function lang() {
    return Hub.i18n && Hub.i18n.lang ? Hub.i18n.lang() : 'en';
  }
  function tx(t) {
    return Hub.area && Hub.area.tx ? Hub.area.tx(t) : (t && t.en) || '';
  }
  function dstr(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  /* ---------- the brief ---------- */
  var KIND = { fact: ['Fact', 'واقعیت'], interp: ['Interpretation', 'تفسیر'], assumption: ['Assumption', 'فرض'], forecast: ['Forecast', 'پیش‌بینی'] };
  function chip(r) {
    var t = h('span', { class: 'chip', 'data-notr': '1', style: 'margin-inline-end:.4rem;font-size:.8em;opacity:.85', title: (r.title || '') + ' ' + r.src }, [
      r.type === 'map' ? 'map' : (r.unverified ? 'AI-cited, unverified · ' : '') + r.tier + ' · ' + dstr(r.date) + ' · ' + r.src,
    ]);
    if (r.url) {
      return h('a', { href: r.url, target: '_blank', rel: 'noopener', 'data-notr': '1', style: 'margin-inline-end:.4rem;font-size:.8em' }, [
        (r.unverified ? 'AI-cited, unverified · ' : '') + r.tier + ' · ' + dstr(r.date) + ' · ' + r.src,
      ]);
    }
    return t;
  }
  function LINE(el, l, b) {
    var k = KIND[l.kind] || [l.kind, l.kind],
      row = h('div', {
        style:
          'margin:.5rem 0;padding:.4rem .6rem;border-inline-start:3px solid ' +
          (l.kind === 'fact' ? 'var(--accent,#4c9)' : l.kind === 'interp' ? 'var(--warn,#cb4)' : 'var(--muted,#888)'),
      });
    row.appendChild(
      h('div', { 'data-notr': '1' }, [
        h('b', { text: (lang() === 'fa' ? k[1] : k[0]) + (l.ai ? (lang() === 'fa' ? ' (هوش مصنوعی)' : ' (AI)') : '') + ': ' }),
        document.createTextNode(tx(l.text)),
      ]),
    );
    if (l.kind === 'forecast')
      row.appendChild(
        h('div', { class: 'muted', 'data-notr': '1', style: 'font-size:.9em' }, [
          'Horizon: ' +
            l.horizon +
            ' · basis: ' +
            l.basis +
            (typeof l.probability === 'number' ? ' · probability ' + Math.round(l.probability * 100) + '%' : '') +
            ' · confirms: ' +
            l.confirm.join('; ') +
            ' · invalidates: ' +
            l.invalidate.join('; '),
        ]),
      );
    if (l.evidence && l.evidence.length)
      row.appendChild(
        h(
          'div',
          {},
          l.evidence
            .map(function (i) {
              return b.evidence[i] ? chip(b.evidence[i]) : null;
            })
            .filter(Boolean),
        ),
      );
    el.appendChild(row);
  }
  function drawLines(el, lines, evidence) {
    var b = { evidence: evidence };
    lines.forEach(function (l) {
      LINE(el, l, b);
    });
  }
  function drawBrief(el, b, note, ai) {
    el.textContent = '';
    el.appendChild(
      h('p', {
        class: 'muted',
        'data-notr': '1',
        text:
          (lang() === 'fa' ? 'ساخته‌شده ' : 'Built ') +
          dstr(b.builtAt) +
          (lang() === 'fa' ? ' · آخرین دادهٔ بازار ' : ' · latest market data ') +
          (b.asOf ? dstr(b.asOf) : '—') +
          (lang() === 'fa' ? ' · بدون هوش مصنوعی' : ' · AI off'),
      }),
    );
    if (note) el.appendChild(h('p', { class: 'callout warn', 'data-notr': '1', text: note }));
    drawLines(el, b.lines, b.evidence);
    if (ai) drawAI(el, b, ai);
  }

  /* ---------- the analyst without an API key (Hub.ai bridge: copy the request, paste the answer from your own Claude chat) ---------- */
  var SKEY = 'hub.intel.v1';
  function saved() {
    var S = U.store.get(SKEY, null);
    if (S && Array.isArray(S.answers)) {
      if (!Array.isArray(S.ledger)) S.ledger = [];
      return S;
    }
    return { version: 1, answers: [], ledger: [] };
  }
  function drawAI(el, b, a) {
    el.appendChild(
      h('h3', {
        'data-notr': '1',
        text: (lang() === 'fa' ? 'تحلیل هوش مصنوعی (از گفت‌وگوی Claude شما)' : 'AI analysis (from your own Claude chat)') + ' · ' + dstr(a.at),
      }),
    );
    el.appendChild(
      h('p', {
        class: 'muted',
        'data-notr': '1',
        text:
          'Built from the brief of ' +
          dstr(a.builtAt) +
          ' (market data to ' +
          (a.asOf ? dstr(a.asOf) : '—') +
          '). Every source was checked against the evidence list; sources the AI added are marked unverified. Stored on this device only.',
      }),
    );
    var ev = Object.assign({}, b.evidence, a.evidence || {}),
      by = {};
    a.lines.forEach(function (l) {
      (by[l.dev] = by[l.dev] || []).push(l);
    });
    Object.keys(by).forEach(function (d) {
      el.appendChild(h('h4', { 'data-notr': '1', text: d || '—' }));
      drawLines(el, by[d], ev);
    });
    if (a.rejected && a.rejected.length)
      el.appendChild(
        h('p', {
          class: 'callout warn',
          'data-notr': '1',
          text:
            a.rejected.length +
            ' line(s) were rejected by the checker: ' +
            a.rejected
              .slice(0, 3)
              .map(function (r) {
                return r.why;
              })
              .join(' | '),
        }),
      );
  }
  /* ---------- the forecast ledger: every forecast is registered when saved; you grade it when its horizon has passed ---------- */
  function drawLedger(el, redraw) {
    var S = saved(),
      sc = L.score(S.ledger),
      now = Date.now();
    if (!S.ledger.length) return;
    el.appendChild(h('h3', { 'data-notr': '1', text: lang() === 'fa' ? 'دفتر پیش‌بینی‌ها' : 'Forecast ledger' }));
    el.appendChild(
      h('p', {
        class: 'muted',
        'data-notr': '1',
        text:
          sc.total +
          ' registered · ' +
          sc.open +
          ' open · ' +
          sc.graded +
          ' graded' +
          (sc.rate === null
            ? ''
            : ' · hit rate ' + Math.round(sc.rate * 100) + '% (95% interval ' + Math.round(sc.ci[0] * 100) + '–' + Math.round(sc.ci[1] * 100) + '%)') +
          (sc.brier === null ? '' : ' · Brier ' + sc.brier.toFixed(2) + ' (n=' + sc.brierN + ')') +
          (sc.note ? ' · ' + sc.note : '') +
          ' You grade each forecast yourself against its own confirm / invalidate evidence.',
      }),
    );
    S.ledger
      .slice()
      .sort(function (a, b) {
        return (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || (a.due || 9e15) - (b.due || 9e15);
      })
      .forEach(function (e) {
        var due = e.status === 'open' && e.due && e.due <= now,
          row = h('div', { style: 'margin:.4rem 0;padding:.4rem .6rem;border-inline-start:3px solid ' + (due ? 'var(--warn,#cb4)' : 'var(--muted,#888)') }, [
            h('div', { 'data-notr': '1' }, [
              h('b', { text: '[' + e.status + (due ? ' · due, please grade' : '') + '] ' }),
              document.createTextNode(tx(e.text)),
            ]),
            h('div', { class: 'muted', 'data-notr': '1', style: 'font-size:.9em' }, [
              'Registered ' + dstr(e.at) + ' · horizon ' + e.horizon + (e.due ? ' (due ' + dstr(e.due) + ')' : ' (no date could be read: grade when you judge it is due)') +
                ' · confirms: ' + e.confirm.join('; ') + ' · invalidates: ' + e.invalidate.join('; '),
            ]),
          ]);
        if (e.status === 'open') {
          var bar = h('div', { class: 'row-ctl' });
          [
            ['confirmed', 'Confirmed'],
            ['invalidated', 'Invalidated'],
            ['expired', 'Expired, undecided'],
          ].forEach(function (b) {
            bar.appendChild(
              h('button', {
                type: 'button',
                class: 'btn',
                'data-notr': '1',
                text: b[1],
                onclick: function () {
                  var S2 = saved(),
                    g = L.grade(S2.ledger, e.id, b[0], Date.now());
                  if (!g) return;
                  S2.ledger = g;
                  if (U.store.set(SKEY, S2) === false) {
                    log('ledger grade', 'store.set refused');
                    return redraw('The grade could not be saved on this device.');
                  }
                  redraw();
                },
              }),
            );
          });
          row.appendChild(bar);
        }
        el.appendChild(row);
      });
  }
  function ask(b, done) {
    if (!Hub.ai || !Hub.ai.bridge) return done(new Error('The AI bridge is not available on this page.'));
    Hub.ai
      .bridge()
      .json(B.prompt(b), {})
      .then(function (ans) {
        var v = B.validate(ans, b, Date.now()),
          S = saved(),
          rec = {
            at: Date.now(),
            builtAt: b.builtAt,
            asOf: b.asOf,
            lines: v.lines,
            evidence: v.evidence,
            rejected: v.rejected.map(function (r) {
              return { why: r.why };
            }),
          };
        if (!v.lines.length)
          return done(new Error('No line passed the checker. ' + (rec.rejected[0] ? rec.rejected[0].why : 'The answer had no developments.')));
        S.answers = S.answers.concat([rec]).slice(-20);
        S.ledger = L.add(S.ledger, L.fromAnswer(rec));
        if (U.store.set(SKEY, S) === false) return done(new Error('The analysis could not be saved on this device.'));
        done(null, rec);
      })
      .catch(function (e) {
        if (e && e.code === 'aborted') return done(null, null);
        log('ai bridge', e);
        done(e);
      });
  }
  function renderBrief(el) {
    el.appendChild(h('p', { class: 'muted', text: 'Loading the evidence archive…' }));
    var now = Date.now();
    Promise.all([
      range(now - 70 * 864e5, now + 864e5),
      get('transmission-map.json').catch(function (e) {
        log('transmission map', e);
        return null;
      }),
      get('backtest-summary.json').catch(function () {
        return null;
      }),
      get('../fc-latest.json').catch(function () {
        return null;
      }),
      get('../scenario.json').catch(function () {
        return null;
      }),
    ])
      .then(function (r) {
        var note = null,
          b = B.build({ now: now, series: series(), news: r[0], map: r[1], backtest: r[2], forecasts: r[3], scenarios: r[4] && r[4].stores && r[4].stores['hub.scenario.v1'], weeks: 6, ai: false });
        if (!r[1]) note = 'The transmission map could not be loaded, so no interpretations are shown.';
        if (!Object.keys(series()).length) note = 'No market history is stored on this device yet; update the data first (System · Data updates).';
        var draw = function (msg) {
          U.whenIdle('intel-brief', function () {
            var S = saved(),
              last = S.answers[S.answers.length - 1];
            drawBrief(el, b, msg || note, last);
            drawLedger(el, draw);
            var bar = h('div', { class: 'row-ctl', style: 'margin:.8rem 0' }, [
              h('button', {
                type: 'button',
                class: 'btn primary',
                'data-notr': '1',
                text: lang() === 'fa' ? 'تحلیل با Claude (بدون کلید)' : 'Analyse with Claude (no key)',
                onclick: function () {
                  ask(b, function (err, rec) {
                    draw(
                      err
                        ? 'The AI analysis failed: ' + err.message
                        : rec
                          ? 'AI analysis saved. ' +
                            rec.lines.length +
                            ' line(s) accepted' +
                            (rec.rejected.length ? ', ' + rec.rejected.length + ' rejected.' : '.')
                          : null,
                    );
                  });
                },
              }),
              h('span', {
                class: 'muted',
                'data-notr': '1',
                text: ' Copies a request for your own Claude chat, then you paste the answer back. No API key, nothing leaves this device except what you paste.',
              }),
            ]);
            el.insertBefore(bar, el.children[1] || null);
          });
        };
        draw();
      })
      .catch(function (e) {
        log('brief', e);
        el.textContent = '';
        el.appendChild(h('p', { class: 'callout warn', text: 'The brief could not be built: ' + ((e && e.message) || e) }));
      });
  }

  /* ---------- the watchlist ---------- */
  function renderWatch(el) {
    var S = series(),
      ev = B.events(S, 6),
      rows = Object.keys(B.SERIES)
        .map(function (k) {
          var w = S[B.SERIES[k]] && S[B.SERIES[k]].w;
          if (!w) return null;
          var C = D.closes(w),
            a = C[C.length - 1],
            p = C[C.length - 2],
            fl = ev
              .filter(function (e) {
                return e.series === k;
              })
              .map(function (e) {
                return (
                  e.det +
                  (e.ratio ? ' ' + e.ratio : '') +
                  ' ' +
                  dstr(Date.UTC(+String(e.d).slice(0, 4), +String(e.d).slice(4, 6) - 1, +String(e.d).slice(6, 8)))
                );
              });
          return [
            k,
            a ? String(a.d).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3') : '—',
            a ? a.c.toPrecision(6) : '—',
            a && p ? ((a.c / p.c - 1) * 100).toFixed(1) + '%' : '—',
            fl.length ? fl.join('; ') : 'none in 6 weeks',
          ];
        })
        .filter(Boolean);
    get('backtest-summary.json')
      .then(
        function (bt) {
          return bt;
        },
        function () {
          return null;
        },
      )
      .then(function (bt) {
        var rat = function (k) {
          var c =
            bt &&
            bt.cells.filter(function (x) {
              return x.det === 'D1' && x.name === k;
            })[0];
          return c ? c.ratio + '× (n ' + c.n + ')' : '—';
        };
        U.whenIdle('intel-watch', function () {
          el.textContent = '';
          el.appendChild(
            h('p', {
              class: 'callout warn',
              'data-notr': '1',
              text:
                lang() === 'fa'
                  ? 'همهٔ آشکارسازها «اعتبارسنجی‌نشده»اند: آزمون پیش‌ثبت‌شده را نگذراندند. این‌ها نشانهٔ زمینه‌اند، نه سیگنال.'
                  : 'Every detector is unvalidated: none passed the pre-registered back-test. These are context flags, not signals.',
            }),
          );
          var t = h('table', { class: 'tbl', 'data-notr': '1' }, [
            h('thead', {}, [
              h(
                'tr',
                {},
                ['Series', 'Latest bar', 'Close', 'Week', 'Flags (6 weeks)', 'Price-break back-test ratio (1.5× needed)'].map(function (c) {
                  return h('th', { text: c });
                }),
              ),
            ]),
            h(
              'tbody',
              {},
              rows.map(function (r) {
                return h(
                  'tr',
                  {},
                  r.concat([rat(r[0])]).map(function (c, i) {
                    return h('td', { text: i === 0 ? c + ' · ' + B.SERIES[c] : c });
                  }),
                );
              }),
            ),
          ]);
          el.appendChild(t);
          el.appendChild(
            h('p', {
              class: 'muted',
              'data-notr': '1',
              text: 'Series: USD = free-market dollar, USDT, COIN = Emami coin, GOLD18, OUNCE = gold ounce, BRENT, TEDPIX = Tehran exchange index. Weekly bars from the published history.',
            }),
          );
        });
      });
  }

  /* ---------- flags for «What matters now» ---------- */
  var linked = B.linked;
  function dueItems() {
    var due = L.dueNow(saved().ledger, Date.now());
    if (!due.length) return [];
    return [
      {
        type: 'intel-grade',
        severity: 2,
        text: {
          en: due.length + ' forecast(s) have reached their horizon: grade them as confirmed or invalidated.',
          fa: due.length + ' پیش‌بینی به سررسید رسیده است: تأییدشده یا ابطال‌شده را مشخص کنید.',
        },
        asOf: Math.max.apply(
          null,
          due.map(function (e) {
            return e.due;
          }),
        ),
        staleAfter: 30 * 864e5,
        link: '#area-economy',
      },
    ];
  }
  function attention() {
    var S = series(),
      ev = B.events(S, 2);
    if (!ev.length) return dueItems();
    var sig = ev.map(function (e) {
        return { det: e.det, w: e.w, d: e.d, series: e.series };
      }),
      conf = D.d7(sig, linked),
      out = [],
      ms = function (d) {
        d = String(d);
        return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));
      };
    conf.forEach(function (c) {
      out.push({
        type: 'intel-confluence',
        severity: 2,
        text: {
          en:
            'Two early-warning flags on linked markets within 2 weeks (' +
            c.with.join(' + ') +
            '). Detectors are unvalidated: treat as a prompt to read the brief.',
          fa: 'دو هشدار زودهنگام در بازارهای مرتبط در ۲ هفته (' + c.with.join(' + ') + '). آشکارسازها اعتبارسنجی نشده‌اند: فقط دلیلی برای خواندن گزارش است.',
        },
        asOf: ms(c.d),
        staleAfter: 14 * 864e5,
        link: '#area-economy',
      });
    });
    if (!out.length) {
      var e = ev[0];
      out.push({
        type: 'intel-flag',
        severity: 3,
        text: {
          en: (e.ratio ? e.ratio + ' ratio' : e.series + ' weekly move') + ' flagged by the ' + e.det + ' detector (unvalidated)',
          fa: (e.ratio ? 'نسبت ' + e.ratio : 'حرکت هفتگی ' + e.series) + ' توسط آشکارساز ' + e.det + ' (اعتبارسنجی‌نشده)',
        },
        asOf: ms(e.d),
        staleAfter: 14 * 864e5,
        link: '#area-economy',
      });
    }
    return dueItems().concat(out);
  }

  Hub.intel.archive = { range: range, get: get };
  Hub.intel.attention = attention;
  Hub.intel.feed = function () {
    return B.feedFromSeries(series(), Date.now());
  };
  Hub.intel.area = [
    {
      area: 'economy',
      id: 'intel-brief',
      order: 10,
      title: { en: 'Intelligence brief', fa: 'گزارش هوش اقتصادی' },
      render: function (el) {
        renderBrief(el);
      },
      attention: attention,
    },
    {
      area: 'economy',
      id: 'intel-watch',
      order: 20,
      title: { en: 'Watchlist: early-warning flags', fa: 'فهرست پایش: هشدارهای زودهنگام' },
      render: function (el) {
        renderWatch(el);
      },
    },
  ];
  if (Hub.area && Hub.area.provide)
    Hub.intel.area.forEach(function (p) {
      Hub.area.provide(p.area, p);
    });
})(typeof window !== 'undefined' ? window : globalThis);
