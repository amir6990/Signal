/* Finance Hub — time & price scenario analysis (directive 32)
   The style the user follows: from the last swing, draw a Fibonacci fan and the retracement levels, find the price level that matters now
   (confluence of fan lines, retracements and earlier turns), find the time window that matters (Fibonacci time projections of the swing,
   valid cycle windows, anniversaries of major turns), and state a CONDITIONAL scenario: «if the [timeframe] candle does not close beyond the
   level by the end of the window → correction in price or in time; a close beyond it invalidates the scenario».
   What this module adds to the style: every element is computed from data known at the time (no hindsight), every scenario is registered
   BEFORE its window with falsifiable outcome rules, graded automatically after it, and the whole method is back-tested against two controls
   (the same rule on non-Fibonacci fan ratios, and on a plain level at the same distance) — so «it worked» means more than «it happened».
   It is an analysis input. It never issues a trade: the central decision (Hub.central) stays the only verdict. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  function U() { return Hub.util; }
  function CY() { return Hub.cycles; }
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  var FR = [0, 0.382, 0.5, 0.618, 0.75, 0.886, 1, 1.13];                 // fan ratios (the style's set + 0.5)
  var XR = [0.3, 0.45, 0.55, 0.7, 0.82, 0.95, 1.06, 1.2];                // control ratios: same count and range, no Fibonacci ratio among them
  var RR = [0.236, 0.382, 0.5, 0.618, 0.75, 0.886, 1, 1.13, 1.272, 1.618]; // retracement / extension levels of the swing
  var TK = [0.382, 0.5, 0.618, 1, 1.272, 1.618, 2, 2.618];                // Fibonacci time projections of the swing duration
  var XK = [0.3, 0.45, 0.7, 0.85, 1.15, 1.45, 1.85, 2.3];                // control projections (no Fibonacci ratio)
  var LOG = 'hub.tplog.v1', BT = 'hub.tpbt.v1', IDK = 'hub.intraday.v1', VER = 1;
  var TFFA = { '1h': '۱ ساعته', '4h': '۴ ساعته', '1d': 'روزانه', '1w': 'هفتگی' };

  /* ---------- series ---------- */
  // rows {date|ts, open, high, low, close} → S (the cycle engine's shape: c, h, l, d, atr, n); weekly bars from daily
  function series(rows, tf) { var R = (rows || []).filter(function (r) { return r && r.close > 0 && !r.live; });
    if (tf === '1w') R = weekly(R); var S = CY().ser(R); S.tf = tf || '1d'; S.ts = R.map(function (r) { return r.ts || null; }); return S; }
  function weekly(R) { var o = [], cur = null, wk = function (d) { var s = String(d), t = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); return Math.floor((t / 864e5 + 3) / 7); };
    R.forEach(function (r) { var w = wk(r.date); if (!cur || cur.w !== w) { if (cur) o.push(cur.r); cur = { w: w, r: { date: r.date, open: r.open || r.close, high: r.high || r.close, low: r.low || r.close, close: r.close } }; }
      else { cur.r.date = r.date; cur.r.high = Math.max(cur.r.high, r.high || r.close); cur.r.low = Math.min(cur.r.low, r.low || r.close); cur.r.close = r.close; } }); if (cur) o.push(cur.r); return o; }
  // intraday bars from the live quotes this hub records (TGJU has no public intraday history): ticks → 1h / 4h OHLC on Tehran time
  function fromTicks(T, hours) { var B = [], cur = null, ms = hours * 3600e3, off = 3.5 * 3600e3;
    (T || []).forEach(function (q) { var k = Math.floor((q[0] + off) / ms); if (!cur || cur.k !== k) { if (cur) B.push(cur.r); cur = { k: k, r: { ts: k * ms - off, date: dateOf(k * ms - off), open: q[1], high: q[1], low: q[1], close: q[1] } }; }
      else { cur.r.high = Math.max(cur.r.high, q[1]); cur.r.low = Math.min(cur.r.low, q[1]); cur.r.close = q[1]; } }); if (cur) B.push(cur.r); return B; }
  function dateOf(ts) { var d = new Date(ts + 3.5 * 3600e3); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); }
  // the recorder: one point per asset per ≥ 5 minutes from every live quote (called where the live quotes are stored); 120 days kept
  function record(LQ) { var S = U() && U().store; if (!S || !LQ) return; var D = S.get(IDK, null) || { v: 1, by: {} }, n = 0, cut = Date.now() - 120 * 864e5;
    Object.keys(LQ).forEach(function (k) { var q = LQ[k]; if (!q || !isF(q.px) || !isF(q.at) || q.px <= 0 || /test/.test(q.src || '')) return; var T = D.by[k] = D.by[k] || [], last = T[T.length - 1];
      if (last && q.at - last[0] < 5 * 60e3) { if (q.at > last[0]) { last[1] = q.px; } return; } T.push([q.at, q.px]); n++; while (T.length && T[0][0] < cut) T.shift(); });
    if (n) try { S.set(IDK, D); } catch (e) { /* storage full: recording pauses */ } return n; }
  function ticks(key) { var D = U() && U().store.get(IDK, null); return D && D.by[key] || []; }

  /* ---------- the geometry of the last swing ---------- */
  function fanAt(A, B, r, t) { return A.p - (1 - r) * (A.p - B.p) * (t - A.i) / (B.i - A.i); }   // line from A through the point at B's time, level r of AB
  function swing(S, t, k, wick) { var P = CY().known(CY().zigzag(S, k), t); if (P.length < 2) return null; var B0 = P[P.length - 1], A0 = P[P.length - 2];
    var px = function (q) { return wick ? (q.type === 'H' ? S.h[q.i] : S.l[q.i]) : q.p; }; return { A: { i: A0.i, p: px(A0), type: A0.type }, B: { i: B0.i, p: px(B0), type: B0.type }, P: P, k: k }; }
  // the levels that exist at bar t: fan lines, retracements of AB, earlier turns
  function levels(S, sw, t, ratios) { var A = sw.A, B = sw.B, L = [];
    (ratios || FR).forEach(function (r) { if (r === 0) return; var v = fanAt(A, B, r, t); if (isF(v) && v > 0) L.push({ v: v, src: 'fan', r: r, fa: 'بادبزن فیبوناچی ' + r }); });
    RR.forEach(function (r) { var v = B.p + r * (A.p - B.p); if (v > 0) L.push({ v: v, src: 'ret', r: r, fa: (r <= 1 ? 'بازگشت ' : 'گسترش ') + r }); });
    sw.P.slice(-8, -2).forEach(function (q) { L.push({ v: q.p, src: 'piv', r: null, fa: (q.type === 'H' ? 'سقف' : 'کف') + ' قبلی' }); });
    return L; }
  // the windows that exist after bar t: Fibonacci time projections of AB (± 10 % of the projection, at least one bar)
  function windows(sw, t) { var T = sw.B.i - sw.A.i; if (!(T > 1)) return []; return TK.map(function (k) { var c = sw.B.i + k * T, w = Math.max(1, Math.round(0.1 * k * T));
    return { k: k, a: Math.round(c - w), b: Math.round(c + w), c: Math.round(c) }; }).filter(function (w) { return w.b > t; }); }

  /* ---------- the scenario of now ---------- */
  /* scenario(S, opt): from the last confirmed swing — resistance after a fall (or support after a rise), the deciding level (strongest
     confluence within 1.5 ATR of price on the side that matters), the deciding window (the active / next time projection, or the next 3 bars
     when none is within 10 bars), the condition, both corrections, the invalidation, and the base rates of this rule on this series. */
  function scenario(S, opt) { opt = opt || {}; var t = isF(opt.t) ? opt.t : S.n - 1, k = opt.k || 3, sw = swing(S, t, k, opt.wick); if (!sw) return { ok: false, why: 'نقطهٔ عطف تأییدشدهٔ کافی در این بازه نیست' };
    var px = S.c[t], atr = S.atr[t], up = sw.B.type === 'L';   // after a low the question is the resistance above; after a high the support below
    var L = levels(S, sw, t).filter(function (l) { return up ? l.v > px && l.v - px <= 1.5 * atr : l.v < px && px - l.v <= 1.5 * atr; });
    if (!L.length) return { ok: false, sw: sw, why: 'هیچ خط بادبزن، سطح بازگشت یا نقطهٔ عطف قبلی در فاصلهٔ ۱٫۵ ATR از قیمت نیست؛ سناریوی شرطی تعریف نمی‌شود', px: px, atr: atr, up: up };
    // confluence: lines within 0.25 ATR of each other form one level; the level with most tools wins, then the nearest
    var G = []; L.sort(function (a, b) { return Math.abs(a.v - px) - Math.abs(b.v - px); }).forEach(function (l) { var g = G.filter(function (x) { return Math.abs(x.v - l.v) <= 0.25 * atr; })[0]; if (g) { g.m.push(l); g.v = g.m.reduce(function (s, y) { return s + y.v; }, 0) / g.m.length; } else G.push({ v: l.v, m: [l] }); });
    G.sort(function (a, b) { var sa = new Set(a.m.map(function (x) { return x.src; })).size, sb = new Set(b.m.map(function (x) { return x.src; })).size; return sb - sa || Math.abs(a.v - px) - Math.abs(b.v - px); });
    var lv = G[0], W = windows(sw, t), w = W.filter(function (x) { return x.a <= t + 10; })[0], win = w ? { a: Math.max(t + 1, w.a), b: Math.max(t + 1, w.b), src: 'زمان فیبوناچی ' + w.k + ' × طول موج' } : { a: t + 1, b: t + 3, src: 'سه کندل بعد (پنجرهٔ زمانی فیبوناچی نزدیکی نیست)' };
    var nxt = levels(S, sw, t).filter(function (l) { return up ? l.v < lv.v - 0.5 * atr : l.v > lv.v + 0.5 * atr; }).sort(function (a, b) { return up ? b.v - a.v : a.v - b.v; }), tgt = nxt.filter(function (l) { return up ? l.v < px : l.v > px; })[0] || null;
    return { ok: true, v: VER, t: t, d: S.d[t], ts: S.ts && S.ts[t] || null, tf: S.tf, px: px, atr: atr, up: up, sw: { A: sw.A, B: sw.B, k: k, Ad: S.d[sw.A.i], Bd: S.d[sw.B.i] },
      level: lv.v, tools: lv.m.map(function (x) { return x.fa; }), nTools: new Set(lv.m.map(function (x) { return x.src; })).size, win: win, W: W.slice(0, 4),
      target: tgt ? { v: tgt.v, fa: tgt.fa } : null, pcDist: 1.5 * atr, H: 10 }; }

  /* ---------- outcome rules (fixed BEFORE the window; the same in the back-test and in the live log) ----------
     break  = a close beyond the level inside the window → the scenario is invalidated;
     price correction = no break, then within H bars after the window a low (high) 1.5 ATR beyond the level against the move;
     time correction  = no break, no price correction, and no close beyond the level during those H bars;
     late break = no break inside the window, but a close beyond the level within H bars after it (the scenario failed). */
  function grade(S, sc) { var up = sc.up, lv = sc.level, a = sc.win.a, b = sc.win.b, H = sc.H || 10, n = S.n; if (b >= n) return null;
    var beyond = function (i) { return up ? S.c[i] > lv : S.c[i] < lv; };
    for (var i = a; i <= b; i++) if (beyond(i)) return { r: 'break', at: i };
    if (b + H >= n) return { r: 'open', hold: true };
    var pc = null, lb = null; for (var j = b + 1; j <= b + H; j++) { if (pc == null && (up ? S.l[j] <= lv - sc.pcDist : S.h[j] >= lv + sc.pcDist)) pc = j; if (lb == null && beyond(j)) lb = j; }
    if (pc != null && (lb == null || pc <= lb)) return { r: 'pc', at: pc }; if (lb != null) return { r: 'late', at: lb }; return { r: 'tc', at: b + H }; }

  /* ---------- the back-test: the rule on its own history, causally, against two controls ----------
     events: bar t with price within 0.5 ATR of a fan line on the side that matters (fan of the last confirmed swing), at most one event per
     5 bars. For each event three scenarios are graded with the SAME outcome rules: (F) level = that Fibonacci fan line; (X) level = the
     nearest line of a fan with non-Fibonacci ratios, when one is within 0.5 ATR; (D) on bars with NO Fibonacci line near, an arbitrary level
     at a distance drawn from the Fibonacci events' distances. If the
     Fibonacci lines matter, F must hold (no break) more often than X and D, and lead to more price corrections. The time windows are tested
     the same way: does the next turn fall inside the projection windows more often than inside the same windows shifted (timing())? */
  function backtest(S, opt) { opt = opt || {}; var k = opt.k || 3, from = Math.max(60, opt.from || 60), out = { F: [], X: [], D: [], FT: [], n: 0 }, last = -99, lastD = -99, dists = [], Z = CY().zigzag(S, k);
    for (var t = from; t < S.n - 15; t++) { if (t - last < 5) continue; var P = CY().known(Z, t); if (P.length < 2) continue; var B0 = P[P.length - 1], A0 = P[P.length - 2];
      var sw = { A: { i: A0.i, p: opt.wick ? (A0.type === 'H' ? S.h[A0.i] : S.l[A0.i]) : A0.p }, B: { i: B0.i, p: opt.wick ? (B0.type === 'H' ? S.h[B0.i] : S.l[B0.i]) : B0.p, type: B0.type }, P: P };
      var px = S.c[t], atr = S.atr[t], up = B0.type === 'L'; if (!isF(atr) || atr <= 0 || t - B0.i < 2) continue;
      var near = function (ratios) { var best = null; ratios.forEach(function (r) { if (r === 0) return; var v = fanAt(sw.A, sw.B, r, t), d = up ? v - px : px - v; if (d > 0 && d <= 0.5 * atr && (!best || d < best.d)) best = { v: v, d: d, r: r }; }); return best; };
      var f = near(FR);
      if (!f) { if (t - lastD >= 5 && dists.length) { var dd = dists[(t * 7) % dists.length] * atr; lastD = t; out.D.push(grade(S, { t: t, up: up, pcDist: 1.5 * atr, H: 10, level: up ? px + dd : px - dd, win: { a: t + 1, b: t + 3 } })); } continue; }
      last = t; out.n++; dists.push(f.d / atr);
      var W = windows(sw, t), w = W.filter(function (x) { return x.a <= t + 10; })[0], base = { t: t, up: up, pcDist: 1.5 * atr, H: 10 };
      var g = function (lv, win) { return grade(S, Object.assign({}, base, { level: lv, win: win })); }, w3 = { a: t + 1, b: t + 3 };
      out.F.push(g(f.v, w3)); var x = near(XR); if (x) out.X.push(g(x.v, w3));
      if (w) out.FT.push(g(f.v, { a: Math.max(t + 1, w.a), b: Math.max(t + 1, w.b) })); }
    return out; }
  // timing: at each swing's confirmation, the projection windows of that swing; hit = the next opposite turn starts inside one of them.
  // control = projections with non-Fibonacci ratios (XK: same count, same range, same width rule)
  function timing(S, opt) { opt = opt || {}; var Z = CY().zigzag(S, opt.k || 3), hit = 0, ctl = 0, n = 0, cov = 0;
    for (var j = 2; j < Z.length - 1; j++) { var A = Z[j - 1], B = Z[j], N = Z[j + 1], t = B.t, T = B.i - A.i; if (!(T > 1)) continue;
      var W = TK.map(function (k) { var c = B.i + k * T, w = Math.max(1, Math.round(0.1 * k * T)); return [Math.round(c - w), Math.round(c + w)]; }).filter(function (w) { return w[1] > t; });
      if (!W.length) continue; n++; var inW = function (L, i) { return L.some(function (w) { return i >= w[0] && i <= w[1]; }); };
      var WX = XK.map(function (k) { var c = B.i + k * T, w = Math.max(1, Math.round(0.1 * k * T)); return [Math.round(c - w), Math.round(c + w)]; }).filter(function (w) { return w[1] > t; });
      if (inW(W, N.i)) hit++; if (inW(WX, N.i)) ctl++; }
    return { n: n, hit: n ? hit / n : null, ctl: n ? ctl / n : null, h: hit, c: ctl }; }
  function rates(A) { var R = A.filter(Boolean).filter(function (x) { return x.r !== 'open'; }), n = R.length, c = function (k) { return R.filter(function (x) { return x.r === k; }).length; };
    return { n: n, hold: n ? 1 - c('break') / n : null, pc: n ? c('pc') / n : null, tc: n ? c('tc') / n : null, late: n ? c('late') / n : null, brk: n ? c('break') / n : null, styleOk: n ? (c('pc') + c('tc')) / n : null }; }

  /* ---------- the live register: scenarios registered before their window, graded after it ---------- */
  function logLoad() { return (U() && U().store.get(LOG, null)) || { v: 1, f: [] }; }
  function register(key, sym, S, sc, note) { if (!sc || !sc.ok) return null; var L = logLoad(), id = key + '|' + sc.tf + '|' + sc.d + '|' + Math.round(sc.level);
    if (L.f.some(function (x) { return x.id === id; })) return null;
    var e = { id: id, key: key, sym: sym, tf: sc.tf, at: Date.now(), d: sc.d, ts: sc.ts, px: sc.px, atr: sc.atr, up: sc.up, level: sc.level, tools: sc.tools, win: sc.win, winD: [dOf(S, sc.win.a), dOf(S, sc.win.b)], pcDist: sc.pcDist, H: sc.H, target: sc.target, note: note || '', t0: sc.t, n0: S.n, res: null };
    L.f.push(e); L.f = L.f.slice(-2000); try { U().store.set(LOG, L); } catch (er) { return null; } return e; }
  function dOf(S, i) { return i < S.n ? (S.ts && S.ts[i] ? S.ts[i] : S.d[i]) : null; }
  // grading of a registered scenario: the series is re-aligned on the issue bar's date (new bars may have been added since)
  function gradeLog(key, S) { var L = logLoad(), ch = 0;
    L.f.forEach(function (e) { if (e.key !== key || e.res && !e.res.hold || e.tf !== S.tf) return; var t = -1; for (var i = S.n - 1; i >= 0; i--) { if (String(S.ts && S.ts[i] || S.d[i]) === String(e.ts || e.d)) { t = i; break; } } if (t < 0) return;
      var sh = t - e.t0, sc = { up: e.up, level: e.level, win: { a: e.win.a + sh, b: e.win.b + sh }, pcDist: e.pcDist, H: e.H }, r = grade(S, sc); if (r) { e.res = r; e.gradedAt = Date.now(); ch++; } });
    if (ch) try { U().store.set(LOG, L); } catch (er) { /* ignore */ } return ch; }
  function logStats(L) { var F = (L || logLoad()).f.filter(function (e) { return e.res && !e.res.hold; }); return Object.assign(rates(F.map(function (e) { return e.res; })), { registered: (L || logLoad()).f.length }); }

  Hub.timeprice = { VER: VER, FR: FR, XR: XR, RR: RR, TK: TK, LOG: LOG, BT: BT, IDK: IDK, TFFA: TFFA, series: series, weekly: weekly, fromTicks: fromTicks, record: record, ticks: ticks,
    fanAt: fanAt, swing: swing, levels: levels, windows: windows, scenario: scenario, grade: grade, backtest: backtest, timing: timing, rates: rates, logLoad: logLoad, register: register, gradeLog: gradeLog, logStats: logStats };
})(typeof window !== 'undefined' ? window : globalThis);
