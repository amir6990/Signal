/* =====================================================================
 * PORTFOLIO LEDGER — the one place that records what the user actually holds (2026-12-08).
 *
 * Store key  hub.portfolio.v1  (user record: included in the automatic snapshots and backups, never published by the cloud engine).
 *   { v:1, trades:[…], plans:{ <sym>:[ versions ] }, cash:number|null, cap:number, legacy:[…]|null, migrated:{…}|null, at }
 *
 * RULES
 *  · trades are facts and are append-only: a buy, a sell or a quantity declaration. A mistake is corrected by a new entry, never by an edit,
 *    so realized profit/loss and history are never overwritten.
 *  · a position is DERIVED from the trades by the average-cost method (weighted average buy price; a sale realizes (price − average) × quantity
 *    and leaves the average unchanged). No fees, taxes or commissions anywhere: the owner decided that costs are not considered.
 *  · the plan of a position (stop, targets, thesis, invalidation level, review date, weight cap) is versioned; every change is kept.
 *  · this module is the ONLY writer of hub.portfolio.v1. The trading engine keeps reading e.positions of hub.tradingEngine.v1: that array is a
 *    derived view written back by sync() and is never the source of truth (a stale page that overwrites it is repaired on the next sync).
 *  · migration is non-destructive: the old array is copied into P.legacy, verified by reading the store back, and only then does sync() start
 *    to write the derived view over it.
 *
 * Everything below `compute`, `risk` and `replay` is pure (no DOM, no store) so that Node can run it (acceptance tests, the Telegram bot).
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.portfolio.v1', ESK = 'hub.tradingEngine.v1', EPS = 1e-9;
  /* the browser store is read from IndexedDB asynchronously: until it has really been read, an empty answer means «not loaded yet», not «no positions».
     Migration and the write-back of the derived list therefore wait for store.loaded() — otherwise an unloaded store would look like an empty portfolio. */
  var BROWSER = !!root.document && !root.HUB_HEADLESS, READY = !BROWSER;
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function U() { return Hub.util; }

  /* ---------------- pure: positions from trades (average cost, no costs) ---------------- */
  function compute(trades) {
    var by = {}, order = [];
    (trades || []).map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) { return (a.t.at || 0) - (b.t.at || 0) || a.i - b.i; }).forEach(function (o) {
      var t = o.t, s = by[t.sym]; if (!s) { s = by[t.sym] = { sym: t.sym, key: t.key || null, qty: 0, avg: null, realized: 0, unknown: false, openDate: null, openAt: null, lastAt: null, n: 0, sold: 0, bought: 0, uSum: 0, uN: 0 }; order.push(t.sym); }
      if (t.key && !s.key) s.key = t.key; s.n++; s.lastAt = t.at || s.lastAt;
      if (t.side === 'buy') {
        var wasOpen = s.unknown || s.qty > EPS;
        if (!isF(t.qty) || !(t.qty > 0)) { s.unknown = true; s.uSum += t.px; s.uN++; s.avg = s.uSum / s.uN; }       // quantity not known (migrated rows): percentage P/L only
        else if (s.unknown) { return; }                                                                         // declare the quantity first (a 'qtyset' entry)
        else { var q0 = s.qty; s.avg = ((s.avg && q0 > EPS ? s.avg * q0 : 0) + t.px * t.qty) / (q0 + t.qty); s.qty = q0 + t.qty; s.bought += t.qty; }
        if (!wasOpen) { s.openAt = t.at; s.openDate = t.date || null; }
      } else if (t.side === 'qtyset') { if (isF(t.qty) && t.qty > 0) { s.qty = t.qty; s.unknown = false; } }
      else if (t.side === 'sell') {
        if (s.unknown) return;                                          // quantity unknown: a sale cannot be valued until the quantity is declared
        var q = Math.min(t.qty, s.qty); if (!(q > 0) || s.avg == null) return;
        s.realized += (t.px - s.avg) * q; s.qty -= q; s.sold += q;
        if (s.qty <= EPS) { s.qty = 0; s.avg = null; s.openAt = null; s.openDate = null; }
      }
    });
    return order.map(function (k) { var s = by[k]; s.open = s.unknown || s.qty > EPS; return s; });
  }

  /* ---------------- pure: portfolio risk on the holdings ----------------
     positions: [{ key, sym, cls, qty, px, stop }]   history: { <key>: { d:[date…], c:[close…] } }  (dates sortable; closes aligned with d)
     returns concentration (weights, HHI, top1, top3, by class), correlation (pairwise over the common sessions), historical VaR / expected
     shortfall of the daily portfolio P&L at today's quantities, maximum drawdown of that path, and capital at risk to the stops. */
  function risk(positions, history, opt) {
    opt = opt || {}; var cash = isF(opt.cash) ? opt.cash : 0, win = opt.window || 250, P = (positions || []).filter(function (p) { return p && isF(p.qty) && p.qty > 0 && isF(p.px) && p.px > 0; });
    var val = P.map(function (p) { return p.qty * p.px; }), tot = val.reduce(function (a, b) { return a + b; }, 0) + cash, out = { n: P.length, value: tot - cash, cash: cash, total: tot };
    out.weights = P.map(function (p, i) { return { key: p.key, sym: p.sym, cls: p.cls || 'other', value: val[i], w: tot > 0 ? val[i] / tot : NaN }; }).sort(function (a, b) { return b.w - a.w; });
    out.hhi = out.weights.reduce(function (s, x) { return s + (isF(x.w) ? x.w * x.w : 0); }, 0);
    out.top1 = out.weights.length ? out.weights[0].w : 0; out.top3 = out.weights.slice(0, 3).reduce(function (s, x) { return s + x.w; }, 0);
    out.byClass = {}; out.weights.forEach(function (x) { out.byClass[x.cls] = (out.byClass[x.cls] || 0) + x.w; }); out.cashW = tot > 0 ? cash / tot : 0;
    out.atRisk = P.reduce(function (s, p) { return s + (isF(p.stop) && p.stop > 0 && p.px > p.stop ? p.qty * (p.px - p.stop) : 0); }, 0); out.heat = tot > 0 ? out.atRisk / tot : NaN;
    out.noStop = P.filter(function (p) { return !(isF(p.stop) && p.stop > 0); }).map(function (p) { return p.sym; });
    // aligned daily series (intersection of dates, the last `win` sessions)
    var H = P.map(function (p) { return history && history[p.key]; }), have = H.every(function (h) { return h && h.d && h.c && h.d.length > 20; });
    out.series = have ? P.length : 0; out.corr = null; out.var95 = out.var99 = out.es95 = out.maxDD = out.vol = null; out.sessions = 0;
    if (have && P.length) {
      var maps = H.map(function (h) { var m = {}; h.d.forEach(function (d, i) { if (isF(h.c[i]) && h.c[i] > 0) m[d] = h.c[i]; }); return m; }), dates = Object.keys(maps[0]).filter(function (d) { return maps.every(function (m) { return m[d] != null; }); }).sort().slice(-win);
      if (dates.length > 20) {
        out.sessions = dates.length; var vpath = dates.map(function (d) { return P.reduce(function (s, p, i) { return s + p.qty * maps[i][d]; }, 0); });
        var pnl = []; for (var i = 1; i < vpath.length; i++) pnl.push(vpath[i] - vpath[i - 1]);
        var srt = pnl.slice().sort(function (a, b) { return a - b; }), q = function (p) { return -srt[Math.max(0, Math.floor(srt.length * p))]; }; out.var95 = q(0.05); out.var99 = q(0.01);
        var tail = srt.slice(0, Math.max(1, Math.floor(srt.length * 0.05))); out.es95 = -tail.reduce(function (a, b) { return a + b; }, 0) / tail.length;
        var pk = vpath[0], dd = 0; vpath.forEach(function (v) { pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1); }); out.maxDD = dd;
        var mu = pnl.reduce(function (a, b) { return a + b; }, 0) / pnl.length; out.vol = Math.sqrt(pnl.reduce(function (s, x) { return s + (x - mu) * (x - mu); }, 0) / Math.max(1, pnl.length - 1));
        var rets = maps.map(function (m) { var r = []; for (var j = 1; j < dates.length; j++) r.push(Math.log(m[dates[j]] / m[dates[j - 1]])); return r; });
        out.corr = rets.map(function (a) { return rets.map(function (b) { return pearson(a, b); }); }); out.corrMax = 0; out.corrPairs = [];
        for (var x = 0; x < P.length; x++) for (var y = x + 1; y < P.length; y++) { var c = out.corr[x][y]; if (isF(c)) { out.corrPairs.push({ a: P[x].sym, b: P[y].sym, r: c }); out.corrMax = Math.max(out.corrMax, c); } }
        out.corrPairs.sort(function (a, b) { return b.r - a.r; });
      }
    }
    return out;
  }
  function pearson(a, b) { var n = Math.min(a.length, b.length); if (n < 5) return NaN; var ma = 0, mb = 0, i; for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; var sab = 0, sa = 0, sb = 0; for (i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) * (a[i] - ma); sb += (b[i] - mb) * (b[i] - mb); } return sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : NaN; }

  /* ---------------- the ledger ---------------- */
  function blank() { return { v: 1, trades: [], plans: {}, cash: null, cap: null, legacy: null, migrated: null, at: 0 }; }
  function read() { var P = null; try { P = U().store.get(KEY, null); } catch (e) { P = null; } P = P && typeof P === 'object' ? clone(P) : blank();
    if (!Array.isArray(P.trades)) P.trades = []; if (!P.plans || typeof P.plans !== 'object') P.plans = {}; if (!isF(P.cap) || !(P.cap > 0 && P.cap <= 1)) P.cap = null; if (P.cash != null && !isF(P.cash)) P.cash = null; return P; }
  function write(P) { P.at = Date.now(); var ok; try { ok = U().store.set(KEY, P); } catch (e) { ok = false; U().errors && U().errors.log('portfolio', e); }
    if (ok === false) { try { U().errors.log('portfolio', 'save failed: ' + KEY); } catch (e) { /* no log */ } } return ok !== false; }
  function jnow() { var J = Hub.jalali; try { return J && J.jstr ? J.jstr(Math.floor(Date.now() / 864e5) + 2440588) : ''; } catch (e) { return ''; } }
  function atOf(date) { var J = Hub.jalali; try { var jd = J && date ? J.parse(date) : NaN; if (isF(jd)) return (jd - 2440588) * 864e5 + 12 * 36e5; } catch (e) { /* unparsable date */ } return Date.now(); }
  function uid() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* one-time, non-destructive migration of e.positions of hub.tradingEngine.v1 */
  function migrate(P) {
    if (P.migrated || !READY) return P;
    var TS = null; try { TS = U().store.get(ESK, null); } catch (e) { TS = null; }
    var old = TS && TS.e && Array.isArray(TS.e.positions) ? TS.e.positions.filter(function (p) { return p && p.asset; }) : [];
    if (!old.length) { P.migrated = { at: Date.now(), n: 0, verified: true }; write(P); return P; }
    P.legacy = clone(old); P.trades = P.trades.concat(old.map(function (p, i) { var q = Number(p.qty);
      return { id: 'L' + i, at: atOf(p.date), date: p.date || '', key: p.key || null, sym: p.asset, side: 'buy', qty: isF(q) && q > 0 ? q : null, px: Number(p.entry), note: 'migrated from the trading engine list', src: 'migration' }; }).filter(function (t) { return isF(t.px) && t.px > 0; }));
    old.forEach(function (p) { var a = P.plans[p.asset] = P.plans[p.asset] || []; a.push({ v: a.length + 1, at: Date.now(), stop: isF(Number(p.stop)) && Number(p.stop) > 0 ? Number(p.stop) : null, tp1: isF(Number(p.tp1)) && Number(p.tp1) > 0 ? Number(p.tp1) : null, partial: !!p.partial, thesis: '', invalid: null, review: '', cap: null, src: 'migration' }); });
    P.migrated = { at: Date.now(), n: old.length, verified: false };
    if (!write(P)) return P;
    var back = null; try { back = U().store.get(KEY, null); } catch (e) { back = null; }                  // read it back before anything is overwritten
    if (back && back.migrated && Array.isArray(back.legacy) && back.legacy.length === old.length && JSON.stringify(back.legacy) === JSON.stringify(old) && back.trades.length >= old.length) { P.migrated.verified = true; write(P); }
    else { try { U().errors.log('portfolio', 'migration could not be verified; the old list is left untouched'); } catch (e) { /* ignore */ } }
    return P;
  }
  function state() { var P = read(); if (!P.migrated) P = migrate(P); return P; }

  function latestPlan(P, sym) { var a = P.plans[sym]; return a && a.length ? a[a.length - 1] : null; }
  function openRows(P) { return compute(P.trades).filter(function (s) { return s.open; }).map(function (s) { var pl = latestPlan(P, s.sym) || {}; return Object.assign({}, s, { plan: pl }); }); }

  /* ---------------- writes (each one reads the store again first) ---------------- */
  function addTrade(t) {
    if (!READY) return { ok: false, error: 'داده‌های ذخیره‌شده هنوز بارگذاری نشده‌اند؛ چند ثانیه صبر کنید و دوباره بزنید' };
    t = t || {}; var side = t.side === 'sell' ? 'sell' : t.side === 'qtyset' ? 'qtyset' : 'buy', px = Number(t.px), qty = t.qty == null || t.qty === '' ? null : Number(t.qty);
    if (!t.sym) return { ok: false, error: 'نماد لازم است' };
    if (side !== 'qtyset' && !(px > 0)) return { ok: false, error: 'قیمت لازم است' };
    if ((side === 'sell' || side === 'qtyset') && !(qty > 0)) return { ok: false, error: 'تعداد لازم است' };
    if (qty != null && !(qty > 0)) return { ok: false, error: 'تعداد باید مثبت باشد' };
    var P = state(), cur = compute(P.trades).filter(function (s) { return s.sym === t.sym; })[0];
    if (side === 'buy' && cur && cur.unknown && qty != null) return { ok: false, error: 'ابتدا تعداد موقعیت فعلی را ثبت کنید' };
    if (side === 'sell') { if (!cur || !cur.open) return { ok: false, error: 'این دارایی را ندارید' }; if (cur.unknown) return { ok: false, error: 'ابتدا تعداد این موقعیت را ثبت کنید' }; if (qty > cur.qty + EPS) return { ok: false, error: 'تعداد فروش بیشتر از موجودی است (' + cur.qty + ')' }; }
    if (side === 'qtyset' && !(cur && cur.unknown)) return { ok: false, error: 'تعداد این موقعیت از قبل معلوم است' };
    var date = t.date || jnow(), tr = { id: uid(), at: atOf(date), date: date, key: t.key || (cur && cur.key) || null, sym: t.sym, side: side, qty: qty, px: side === 'qtyset' ? null : px, note: String(t.note || '').slice(0, 300), src: t.src || 'user' };
    P.trades.push(tr);
    if (t.plan) { var a = P.plans[t.sym] = P.plans[t.sym] || [], pv = a.length ? a[a.length - 1] : {}; a.push(Object.assign({}, pv, clean(t.plan), { v: a.length + 1, at: Date.now(), src: 'user' })); }
    if (!write(P)) return { ok: false, error: 'ذخیره نشد؛ فهرست خطاها را ببینید' };
    sync(); return { ok: true, trade: tr };
  }
  function clean(p) { var o = {}; ['stop', 'tp1', 'tp2', 'invalid', 'cap'].forEach(function (k) { if (p[k] === '' || p[k] === undefined) { if (p[k] === '') o[k] = null; return; } var n = Number(p[k]); o[k] = p[k] === null ? null : isF(n) && n > 0 ? n : null; });
    ['thesis', 'review', 'horizon'].forEach(function (k) { if (p[k] !== undefined) o[k] = String(p[k] == null ? '' : p[k]).slice(0, 1000); }); if (p.partial !== undefined) o.partial = !!p.partial; return o; }
  function setPlan(sym, patch) { if (!READY) return false; var P = state(); if (!sym) return false; var a = P.plans[sym] = P.plans[sym] || [], pv = a.length ? a[a.length - 1] : {}; a.push(Object.assign({}, pv, clean(patch || {}), { v: a.length + 1, at: Date.now(), src: 'user' }));
    if (a.length > 60) a.splice(1, a.length - 60); var ok = write(P); if (ok) sync(); return ok; }
  function setCash(x) { if (!READY) return false; var P = state(), n = x === '' || x == null ? null : Number(x); if (n != null && !(isF(n) && n >= 0)) return false; P.cash = n; return write(P); }
  function setCap(x) { if (!READY) return false; var P = state(), n = x === '' || x == null ? null : Number(x); if (n != null && !(n > 0 && n <= 1)) return false; P.cap = n; return write(P); }

  /* ---------------- the derived view the trading engine reads ---------------- */
  function engineView(P) { P = P || state(); return openRows(P).map(function (s) { var pl = s.plan || {};
    return { asset: s.sym, key: s.key || undefined, date: s.openDate || '', entry: s.avg != null ? Math.round(s.avg * 1e4) / 1e4 : null, qty: s.unknown ? null : s.qty, stop: pl.stop || null, tp1: pl.tp1 || null, partial: !!pl.partial, fees: 0 }; }); }
  var SYNCING = false;
  function sync() {
    if (SYNCING || !READY) return false; var P = read(); if (!P.migrated || (P.migrated.n && !P.migrated.verified)) return false;        // never overwrite before the copy is verified
    SYNCING = true; try {
      var TS = clone(U().store.get(ESK, null)) || {}; TS.e = TS.e || {}; var want = engineView(P), have = Array.isArray(TS.e.positions) ? TS.e.positions : [];
      if (JSON.stringify(want) === JSON.stringify(have)) return false; TS.e.positions = want; return U().store.set(ESK, TS) !== false;
    } catch (e) { try { U().errors.log('portfolio', e); } catch (x) { /* ignore */ } return false; } finally { SYNCING = false; }
  }

  /* ---------------- valuation against the live decision layer ---------------- */
  function viewOfSym(sym, key) { var UN = Hub.unified; if (!UN || !UN.all) return null; var al = UN.all(); return (key ? al.filter(function (x) { return x.key === key; })[0] : null) || al.filter(function (x) { return x.sym === sym || x.name === sym; })[0] || null; }
  var CLSMAP = { bourse: 'equity_ir', fund: 'equity_ir', gold: 'gold_ir', fx: 'fx_ir', world: 'global', cmdty: 'oil_energy', crypto: 'crypto' };
  /* holdings with prices: [{ assetKey, sym, key, cls, market, sector, qty, avg, px, pxAt, value, weight, unreal, unrealPct, realized, plan… }] and totals */
  function holdings() {
    var P = state(), rows = openRows(P), out = [], tot = 0;
    rows.forEach(function (s) { var v = viewOfSym(s.sym, s.key), px = v && v.live && isF(v.live.px) ? v.live.px : (v && isF(v.px) ? v.px : null), at = v && v.live && v.live.at || null, st = v && v.status;
      var r = { assetKey: v ? v.key : s.key, sym: s.sym, key: v ? v.key : s.key, cls: CLSMAP[v && v.market] || 'other', market: v && v.market || null, sector: v && (v.sector || v.group) || null, qty: s.unknown ? null : s.qty, unknown: s.unknown, avg: s.avg, openDate: s.openDate, realized: s.realized, plan: s.plan, px: px, pxAt: at,
        stale: !v || px == null || !!(st && (st.code === 'stale' || st.code === 'nodata')), staleWhy: !v ? 'نماد در لایهٔ تصمیم پیدا نشد' : px == null ? 'قیمت ندارد' : st && (st.code === 'stale' || st.code === 'nodata') ? (st.cause || st.fa || 'داده کهنه') : '' };
      r.value = !r.unknown && px != null ? r.qty * px : null; r.unreal = r.value != null && s.avg != null ? r.qty * (px - s.avg) : null; r.unrealPct = px != null && s.avg > 0 ? px / s.avg - 1 : null; if (r.value != null) tot += r.value; out.push(r); });
    var cash = isF(P.cash) ? P.cash : 0, total = tot + cash;
    out.forEach(function (r) { r.weight = r.value != null && total > 0 ? r.value / total : null; r.asOf = r.pxAt; });
    var closed = compute(P.trades).filter(function (s) { return !s.open && s.n; }), realizedAll = compute(P.trades).reduce(function (a, s) { return a + s.realized; }, 0);
    return { rows: out, value: tot, cash: P.cash, total: total, unrealized: out.reduce(function (a, r) { return a + (r.unreal || 0); }, 0), realized: realizedAll, closed: closed, cap: P.cap, migrated: P.migrated };
  }
  /* the shape agreed with the Economic Intelligence thread */
  function positions() { return holdings().rows.map(function (r) { return { assetKey: r.assetKey, sym: r.sym, cls: r.cls, sector: r.sector, qty: r.qty, value: r.value, weight: r.weight, asOf: r.asOf }; }); }

  /* risk on the real holdings, from the trading engine's own price history (zmap) */
  function riskNow() {
    var Hd = holdings(), TE = Hub.tradeEngine, hist = {}, pos = Hd.rows.filter(function (r) { return !r.unknown && r.px != null; }).map(function (r) { return { key: r.key, sym: r.sym, cls: r.cls, qty: r.qty, px: r.px, stop: r.plan && r.plan.stop }; });
    try { var TS = clone(U().store.get(ESK, null)) || {}, R = TE && TE.run ? TE.run(Object.assign({}, TS.e || {}, { positions: engineView() })) : null;
      if (R && R.zmap) Object.keys(R.zmap).forEach(function (k) { var z = R.zmap[k], X = z && z.R && z.R.X; if (X && z.a) { var d = X.d.map(String); hist[z.a.key] = { d: d, c: X.c.slice() }; } }); } catch (e) { /* no engine: concentration only */ }
    return risk(pos, hist, { cash: isF(Hd.cash) ? Hd.cash : 0 });
  }

  /* ---------------- encrypted hand-over to the Telegram bot ----------------
     The bot runs in the cloud and must know the holdings to alert on stops and targets, but the repository is public. The app therefore writes the
     holdings (positions, plans, cash, cap and alert settings — no trade history) into one file encrypted with a passphrase the owner chooses
     (PBKDF2-SHA256 200 000 rounds → AES-256-GCM). The passphrase lives only on the owner's devices and as the repository secret PORTFOLIO_PASSPHRASE. */
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return (root.btoa || function (x) { return Buffer.from(x, 'binary').toString('base64'); })(s); }
  function unb64(t) { var s = (root.atob || function (x) { return Buffer.from(x, 'base64').toString('binary'); })(t), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function subtle() { var c = root.crypto || (typeof globalThis !== 'undefined' && globalThis.crypto); if (!c || !c.subtle) throw new Error('رمزنگاری در این مرورگر در دسترس نیست'); return c; }
  function aesKey(pass, salt) { var c = subtle(); return c.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (k) { return c.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 200000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }); }
  function seal(obj, pass) { if (!pass || String(pass).length < 8) return Promise.reject(new Error('رمز عبور دست‌کم ۸ نویسه باشد')); var c = subtle(), salt = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12));
    return aesKey(String(pass), salt).then(function (k) { return c.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj))); }).then(function (ct) { return { v: 1, alg: 'PBKDF2-SHA256-200000/AES-256-GCM', salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) }; }); }
  function unseal(blob, pass) { var c = subtle(); return aesKey(String(pass), unb64(blob.salt)).then(function (k) { return c.subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, k, unb64(blob.ct)); }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); }); }
  /* what the bot receives: holdings and plans (not the trade history) plus the alert settings */
  function bundle() { var P = state(), set = Hub.palerts && Hub.palerts.state ? Hub.palerts.state().set : null;
    return { v: 1, at: Date.now(), cash: P.cash, cap: P.cap, set: set, positions: openRows(P).map(function (s) { return { sym: s.sym, key: s.key, qty: s.unknown ? null : s.qty, avg: s.avg, plan: s.plan || {} }; }) }; }
  function exportSealed(pass) { return seal(bundle(), pass); }

  /* ---------------- pure replay hook (acceptance): positions + central snapshots → events ---------------- */
  function replay(positionsIn, snapshots, opt) {
    var PA = Hub.palerts, PR = Hub.posreview; if (!PA || !PA.replay) return []; return PA.replay(positionsIn, snapshots, opt);
  }

  Hub.portfolio = Object.assign(Hub.portfolio || {}, { KEY: KEY, compute: compute, risk: risk, replay: replay, seal: seal, unseal: unseal, bundle: bundle, exportSealed: exportSealed, state: state, addTrade: addTrade, setPlan: setPlan, setCash: setCash, setCap: setCap, engineView: engineView, sync: sync, holdings: holdings, positions: positions, riskNow: riskNow, latestPlan: function (sym) { return latestPlan(read(), sym); }, view: viewOfSym, migrate: function () { return state(); }, jnow: jnow });

  // keep the engine's list a faithful derived view whenever the ledger or the engine's own record changes (another page may have saved a stale copy)
  try { if (BROWSER && root.document.addEventListener) root.document.addEventListener('hub:store', function (e) { var k = e && e.detail && e.detail.k; if (READY && (k === KEY || k === ESK)) { try { sync(); } catch (x) { /* ignore */ } } }); } catch (e) { /* no DOM */ }
  function go() { READY = true; try { state(); sync(); document.dispatchEvent(new CustomEvent('hub:portfolio-ready')); } catch (e) { try { U().errors.log('portfolio', e); } catch (x) { /* ignore */ } } }
  try { if (BROWSER) { var st = U() && U().store, L = st && st.loaded ? st.loaded() : null; if (L && L.then) L.then(go, go); else setTimeout(go, 3000); } } catch (e) { try { U().errors.log('portfolio start', e); } catch (x) { /* log unavailable */ } }
  Hub.portfolio.isReady = function () { return READY; };
})(typeof window !== 'undefined' ? window : globalThis);
