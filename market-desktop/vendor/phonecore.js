/* Altis · the phone's part of getting a session to the cloud without the PC, shared by the page (market/relay.js) and its service
 * worker (market/sw.js).
 *
 * Why (Amir, 2026-12-25: «موضوع رایانه خاموش را حل کن خودت»): TSETMC answers the phone in Iran but not GitHub's runners. After each
 * session scripts/market/nudge.mjs sends a push reminder to the phone; iOS wakes the home-screen app's service worker for it, and in
 * those seconds the worker makes the quick read (market/livecore.js, about a dozen requests), sends it as
 * relayw-<session>-<time>.json.gz to relay/ on the branch altis-relay-data and starts the cloud engine. The page does the same when it
 * is opened. The cloud applies the same checks as to every other file (relay-in.mjs, check.py) before anything is published.
 *
 *   box       a small store both sides can read (IndexedDB: a service worker has no localStorage): the GitHub token, what was last sent
 *   session   read, check, send; every outcome has a code and a Persian line
 *   funds     the shareholder lists of the companies «اهرم», «موج» and the PRX account hold, sent for scripts/market/fundwatch-in.mjs
 * The token is sent only to api.github.com (relaycore.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./livecore.js'), require('./relaycore.js'), require('./jcal.js'));
  else root.AltisPhone = factory(root.AltisLiveCore, root.AltisRelayCore, root.MKJ);
})(typeof self !== 'undefined' ? self : this, function (L, C, J) {
  'use strict';
  const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const jd = (ymd) => { try { return fa(J.toJ(J.gd(ymd))); } catch (e) { return fa(ymd); } };

  /* ---------- box ---------- */
  function db() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('altis', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error || new Error('indexedDB'));
    });
  }
  function tx(mode, f) { return db().then((d) => new Promise((ok, no) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => { d.close(); ok(q && q.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error || new Error('indexedDB')); }; })); }
  const box = {
    get: (k) => tx('readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => tx('readwrite', (s) => (v == null ? s.delete(k) : s.put(v, k))).catch(() => undefined)
  };

  function gzip(text) {
    if (typeof CompressionStream === 'undefined') return Promise.reject(new Error('این مرورگر فشرده‌سازی ندارد؛ نسخهٔ iOS باید ۱۶٫۴ یا بالاتر باشد.'));
    return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then((a) => new Uint8Array(a));
  }
  const OPT = (rows) => C.trimOpt({ instrumentOptMarketWatch: rows });

  /* the file of a quick read, in the relay's layout; kind 'watch' tells the cloud it has no daily lists (relay-in.mjs) */
  function bundle(raw, opt, app, nowMs) {
    const s = L.overview(raw.o1).date, T = L.indices(raw.i1, 1).filter((i) => i.id === L.DAYIDX[0])[0];
    const rows = opt && opt.instrumentOptMarketWatch ? OPT(opt.instrumentOptMarketWatch) : [];
    return { v: 1, by: 'altis', app: app || 'altis-phone', kind: 'watch', at: new Date(nowMs).toISOString(), session: s, k: C.K, px: {}, fail: {}, index: T ? [[s, T.val]] : [], tgju: {},
      opt: { k: C.OPT_K, rows, ua: {}, err: rows.length ? null : 'not read' }, live: L.slim(raw), liveErr: null };
  }

  /* The names the engine follows that are not in the market watch: TSETMC leaves out names that did not open that day (42 of 799 on
   * 1405/09/25 at 11:35, 8 of which had traded). Each is asked for on its own (ClosingPrice/GetClosingPriceInfo), so the cloud can tell a name that
   * did not trade from one that was not read. → fills B.px (traded in this session), B.idle (did not) and B.fail (no answer) */
  function rest(o, B, codes) {
    const have = new Set(B.live.mw.marketwatch.map((m) => String(m.insCode))), Q = codes.filter((c) => !have.has(String(c))), n = (v) => { v = Number(v); return isFinite(v) ? v : 0; }; let i = 0;
    B.idle = []; if (Q.length > 400) return Promise.reject(new Error('دیده‌بان TSETMC ناقص بود (' + Q.length + ' نماد نبود)'));
    const work = () => {
      if (i >= Q.length) return Promise.resolve(); const c = Q[i++], ac = new AbortController(), t = setTimeout(() => ac.abort(), 8e3);
      return o.fetch(L.TSE + 'ClosingPrice/GetClosingPriceInfo/' + c, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: ac.signal }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((j) => {
        const x = j && j.closingPriceInfo; if (!x) throw new Error('no closingPriceInfo');
        const row = [B.session, n(x.priceFirst), n(x.priceMax), n(x.priceMin), n(x.pClosing), n(x.pDrCotVal), n(x.priceYesterday), n(x.qTotTran5J), n(x.qTotCap), n(x.zTotTran)];
        if (n(x.finalLastDate) === B.session && row[9] > 0 && row[4] > 0 && row[2] > 0 && row[6] > 0) B.px[c] = [row]; else B.idle.push(String(c));
      }).catch((e) => { B.fail[c] = String(e && e.message || e).slice(0, 60); }).then(() => { clearTimeout(t); return work(); });
    };
    return Promise.all(Array.from({ length: 8 }, work)).then(() => B);
  }

  /* o = {fetch, token, now, gzip, app, last: session already sent, quick, read: a read already made ({raw, opt}), extra: adds to the file before
   *      it is sent (the Windows app: gold and currency series), told: the closed day already reported}
   * → {code, text, session?, name?, engineStarted?, R?}. codes: sent, dup, open (session still trading), notrade, unreachable, github, notoken */
  function session(o) {
    const now = o.now || (() => Date.now()), tk = String(o.token || '').trim();
    const get = o.read ? Promise.resolve(o.read) : L.read({ fetch: o.fetch, now, options: true, ms: o.ms || 18e3, day: !o.quick });
    return get.then((R) => {
      const X = L.fromRaw(R.raw), st = L.stateOf(X, now()), base = { session: st.session, R };
      if (st.traded < 100) {
        const r = Object.assign(base, { code: 'notrade', text: 'TSETMC جواب داد؛ برای ' + jd(st.session) + ' معامله‌ای ثبت نشده است (بازار بسته یا پیش از شروع جلسه).' }), t = L.tehran(now());
        // a trading weekday, after the close, and the whole market shows no trade: a holiday; the cloud is told so it stops reminding today
        if (!(C.validToken(tk) && J.trading(J.gd(t.ymd)) && t.min >= L.CLOSED && st.session <= t.ymd && !(X.ov[1].trades > 0 && st.today))) return r;
        r.closedDay = t.ymd; return C.create({ fetch: o.fetch, now, token: tk }).closedDay(t.ymd).then(() => r, () => r);
      }
      // half an hour after the close TSETMC still names an earlier session: today had none (a holiday, also one announced late)
      const T = L.tehran(now());
      if (C.validToken(tk) && st.session < T.ymd && T.min >= L.CLOSED + 30 && J.trading(J.gd(T.ymd)) && !(o.told === T.ymd)) {
        base.holiday = T.ymd; return C.create({ fetch: o.fetch, now, token: tk }).closedDay(T.ymd).then(() => null, () => { base.holiday = null; }).then(() => sendIt(R, st, base));
      }
      return sendIt(R, st, base);
    }, (e) => ({ code: 'unreachable', text: 'TSETMC جواب نداد. اگر VPN روشن است خاموشش کنید.', why: String(e && e.message || e).slice(0, 140) }))
      .catch((e) => ({ code: 'unreachable', text: 'پاسخ TSETMC ناقص بود.', why: String(e && e.message || e).slice(0, 140) }));

    function sendIt(R, st, base) {
      if (!st.closed) return Object.assign(base, { code: 'open', text: 'جلسهٔ امروز هنوز تمام نشده است؛ بعد از ساعت ۱۳ فرستاده می‌شود.' });
      if (o.last === st.session) return Object.assign(base, { code: 'dup', text: 'جلسهٔ ' + jd(st.session) + ' قبلاً فرستاده شده است.' });
      if (!C.validToken(tk)) return Object.assign(base, { code: 'notoken', text: 'توکن روی این دستگاه ثبت نشده است.' });
      const at = now(), B = bundle(R.raw, R.opt, o.app, at), name = C.fileName(st.session, at).replace(/^relay-/, 'relayw-'), G = C.create({ fetch: o.fetch, now, token: tk, allCodes: [] });
      return G.codes().then((c) => { B.codesFrom = c.from; base.engineLast = c.last || null; return rest(o, B, c.codes); }).then(() => (o.extra ? Promise.resolve(o.extra(B)).catch(() => null) : null)).then(() => (o.gzip || gzip)(JSON.stringify(B))).then((gz) => G.send(name, gz, { quick: !!o.quick }))
        .then((s) => Object.assign(base, { code: 'sent', name, engineStarted: s.engineStarted, text: 'دادهٔ جلسهٔ ' + jd(st.session) + ' فرستاده شد.' }),
          (e) => Object.assign(base, { code: 'github', text: 'دادهٔ ' + jd(st.session) + ' خوانده شد ولی به GitHub نرسید: ' + String(e && e.message || e).slice(0, 140) }));
    }
  }

  /* the session(s) the cloud lacks before this one: true when at least one trading weekday lies between the engine's last session and
   * `session`. quiet = days known to have had no session (jcal.sessions); a holiday it lacks can only cause one needless full read */
  function gapBefore(engineLast, session, quiet) {
    const a = J.gd(engineLast), b = J.gd(session); if (a == null || b == null || b <= a) return false;
    return J.sessions(null, quiet).next(a) < b;
  }

  /* o = {fetch, token, now, gzip, names: [{ins, s, n}], session, workers} → {code, ok, asked} */
  function funds(o) {
    const now = o.now || (() => Date.now()), N = o.names || [], sh = {}, F = ['shareHolderName', 'cIsin', 'numberOfShares', 'perOfShares', 'change', 'changeAmount', 'dEven']; let i = 0, failed = 0;
    if (!N.length) return Promise.resolve({ code: 'nonames', ok: 0, asked: 0 });
    const work = () => {
      if (i >= N.length) return Promise.resolve(); const u = N[i++], ac = new AbortController(), t = setTimeout(() => ac.abort(), 12e3);
      return o.fetch(L.TSE + 'Shareholder/GetInstrumentShareHolderLast/' + u.ins, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: ac.signal }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((j) => { sh[u.ins] = ((j && j.shareHolder) || []).map((r) => { const x = {}; F.forEach((f) => { x[f] = r[f]; }); return x; }); }, () => { failed++; }).then(() => { clearTimeout(t); return work(); });
    };
    return Promise.all(Array.from({ length: o.workers || 4 }, work)).then(() => {
      const ok = Object.keys(sh).length, out = { ok, asked: N.length, sh };
      if (failed > N.length * 0.2) return Object.assign(out, { code: 'partial' });
      if (!C.validToken(o.token)) return Object.assign(out, { code: 'notoken' });
      const at = now(), B = { v: 1, by: 'altis', kind: 'funds', at: new Date(at).toISOString(), session: o.session, names: N, sh };
      return (o.gzip || gzip)(JSON.stringify(B)).then((gz) => C.create({ fetch: o.fetch, now, token: o.token }).send(C.fileName(o.session, at).replace(/^relay-/, 'funds-'), gz, { quick: !!o.quick }))
        .then(() => Object.assign(out, { code: 'sent' }), () => Object.assign(out, { code: 'github' }));
    });
  }
  /* the companies to read: every holding in the published fund watch file, by symbol, with its TSETMC code from all.json */
  function fundNames(fw, all) {
    const k = all.k, i = k.indexOf('ins'), s = k.indexOf('s'), n = k.indexOf('n'), by = {}, out = [], seen = {}; all.r.forEach((r) => { by[r[s]] = r; });
    Object.keys((fw && fw.holdings) || {}).forEach((t) => (((fw.holdings[t] || {}).rows) || []).forEach((h) => { const r = by[h.s]; if (r && !seen[r[i]]) { seen[r[i]] = 1; out.push({ ins: r[i], s: r[s], n: r[n] }); } }));
    return out;
  }

  return { box, gzip, bundle, session, funds, fundNames, gapBefore, jd, fa };
});
