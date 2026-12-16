/* =====================================================================
 * PER-SYMBOL TECHNICAL ANALYSIS — Altis market engine copy of Finance Hub's Hub.symta (hub/js/core/symta.js), run on the engine's own bars and flows.
 *
 * What it is: a DESCRIPTION of where the price stands against the usual technical tools, computed from the symbol's own daily bars
 * and its individual / institutional flows. What it is not: a signal. Nothing here is walk-forward tested; the only orders come from
 * the Action desk (hub.actiondesk.v1). Every line of the section says so once, at the top.
 *
 *   compute(rows, ct, opt)  rows: daily bars oldest first {date, open, high, low, close, last?, yclose?}
 *                           ct:   individual / institutional rows oldest first {date, buyI, sellI, buyN, sellN, buyIc, sellIc, approx?}
 *                           → a small JSON-safe summary (numbers only; the published file hub/data/symta.json holds one per symbol)
 *   book(snap)              live order book of one instrument from Hub.data.tse.session().by[insCode] → summary (desktop only)
 *   pe(info)                P/E from Hub.data.tse.quote() (TSETMC's estimatedEPS field) → summary
 *                           (extra.codal, from Hub.codal on the computer, adds the trailing-twelve-month P/E from Codal statements)
 *   lines(T, extra)         the summary as sections of Persian rows [{h, rows:[[label, value, tone]], note}] — one wording for both apps
 *
 * Methods (fixed, no fitted parameter):
 *   prices      back-adjusted for capital events: where a session's «yesterday price» differs from the previous close, every earlier
 *               bar is scaled by that ratio (the usual TSETMC adjustment); bars with no high / low use the close
 *   ATR         Wilder, 14 sessions
 *   swings      ZigZag: a turn is confirmed once the price moves 3 × ATR against it (2 × ATR for the floor / ceiling clusters)
 *   Fibonacci   retracements 0.236 … 0.786 and extensions 1.272 / 1.618 of the last confirmed swing
 *   Ichimoku    9 / 26 / 52; the cloud under today's price is the one computed 26 sessions ago, the cloud ahead is today's
 *   floor/ceil  swing turns within 1 ATR of each other form one level; its strength is the number of turns in it
 *   time-price  Fibonacci time projections (0.618, 1, 1.618, 2.618 × the swing's length in sessions) counted from the swing's end
 *   money flow  per-capita buy = individual buy value ÷ individual buyers; buyer power = per-capita buy ÷ per-capita sell
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var VER = 1, FIB = [0.236, 0.382, 0.5, 0.618, 0.786], EXT = [1.272, 1.618], TK = [0.618, 1, 1.618, 2.618];
  function isF(x) { return typeof x === 'number' && isFinite(x); }
  function r0(x) { return isF(x) ? Math.round(x) : null; }
  function r4(x) { return isF(x) ? Math.round(x * 1e4) / 1e4 : null; }
  function rp(x) { return isF(x) ? (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100) : null; }

  /* ---------- bars ---------- */
  function clean(rows) {
    var R = (rows || []).filter(function (r) { return r && r.date && (r.close > 0 || r.last > 0); }).map(function (r) {
      var c = r.close > 0 ? r.close : r.last;
      return { date: +r.date, c: c, h: r.high > 0 ? Math.max(r.high, c) : c, l: r.low > 0 ? Math.min(r.low, c) : c, y: r.yclose > 0 ? r.yclose : null, last: r.last > 0 ? r.last : null };
    }).sort(function (a, b) { return a.date - b.date; });
    var out = [], seen = {}; R.forEach(function (r) { if (!seen[r.date]) { seen[r.date] = 1; out.push(r); } else out[out.length - 1] = r; });
    return out;
  }
  // back-adjust: a session whose yesterday price differs from the previous close by more than 0.5 % marks a capital event
  function adjust(B) { var f = 1, n = 0, A = B.map(function (r) { return { date: r.date, c: r.c, h: r.h, l: r.l, last: r.last }; });
    for (var i = A.length - 1; i > 0; i--) { var y = B[i].y, pc = B[i - 1].c;
      if (y > 0 && pc > 0 && Math.abs(y / pc - 1) > 0.005) { f *= y / pc; n++; }
      if (f !== 1) { A[i - 1].c = B[i - 1].c * f; A[i - 1].h = B[i - 1].h * f; A[i - 1].l = B[i - 1].l * f; } }
    return { A: A, n: n }; }
  function atrOf(A, k) { k = k || 14; var out = new Array(A.length), s = 0;
    for (var i = 0; i < A.length; i++) { var tr = i ? Math.max(A[i].h - A[i].l, Math.abs(A[i].h - A[i - 1].c), Math.abs(A[i].l - A[i - 1].c)) : A[i].h - A[i].l;
      if (i < k) { s += tr; out[i] = s / (i + 1); } else out[i] = (out[i - 1] * (k - 1) + tr) / k; }
    return out; }

  /* ---------- swings: ZigZag on high / low, a turn confirmed after a move of k × ATR against it ---------- */
  function zigzag(A, atr, k) { var P = [], dir = 0, ext = { i: 0, p: A[0].c }, lo = { i: 0, p: A[0].l }, hi = { i: 0, p: A[0].h };
    for (var i = 1; i < A.length; i++) { var t = k * (atr[i] || 0); if (!(t > 0)) continue;
      if (dir === 0) { if (A[i].h > hi.p) hi = { i: i, p: A[i].h }; if (A[i].l < lo.p) lo = { i: i, p: A[i].l };
        if (hi.p - A[i].l >= t && hi.i < i) { P.push({ i: hi.i, p: hi.p, t: 'H' }); dir = -1; ext = { i: i, p: A[i].l }; }
        else if (A[i].h - lo.p >= t && lo.i < i) { P.push({ i: lo.i, p: lo.p, t: 'L' }); dir = 1; ext = { i: i, p: A[i].h }; } continue; }
      if (dir === 1) { if (A[i].h >= ext.p) ext = { i: i, p: A[i].h }; else if (ext.p - A[i].l >= t) { P.push({ i: ext.i, p: ext.p, t: 'H' }); dir = -1; ext = { i: i, p: A[i].l }; } }
      else { if (A[i].l <= ext.p) ext = { i: i, p: A[i].l }; else if (A[i].h - ext.p >= t) { P.push({ i: ext.i, p: ext.p, t: 'L' }); dir = 1; ext = { i: i, p: A[i].h }; } } }
    return { P: P, dir: dir, ext: ext }; }

  /* ---------- Ichimoku 9 / 26 / 52 ---------- */
  function mid(A, end, k) { var h = -Infinity, l = Infinity; for (var i = Math.max(0, end - k + 1); i <= end; i++) { if (A[i].h > h) h = A[i].h; if (A[i].l < l) l = A[i].l; } return (h + l) / 2; }
  function ichimoku(A) { var n = A.length, t = n - 1; if (n < 78) return null;
    var tk = mid(A, t, 9), kj = mid(A, t, 26), p = t - 26, sa = (mid(A, p, 9) + mid(A, p, 26)) / 2, sb = mid(A, p, 52), fa = (tk + kj) / 2, fb = mid(A, t, 52), c = A[t].c;
    var top = Math.max(sa, sb), bot = Math.min(sa, sb);
    return { tk: rp(tk), kj: rp(kj), sa: rp(sa), sb: rp(sb), fa: rp(fa), fb: rp(fb), pos: c > top ? 1 : c < bot ? -1 : 0, tkx: tk > kj ? 1 : tk < kj ? -1 : 0,
      chk: c > A[t - 26].c ? 1 : c < A[t - 26].c ? -1 : 0, fut: fa > fb ? 1 : fa < fb ? -1 : 0, thick: r4((top - bot) / c), kjd: r4(c / kj - 1) }; }

  /* ---------- the summary ---------- */
  function compute(rows, ct, opt) { opt = opt || {};
    var B = clean(rows); if (B.length < 30) return { v: VER, ok: false, why: 'کمتر از ۳۰ جلسه داده', n: B.length };
    B = B.slice(-(opt.max || 520)); var J = adjust(B), A = J.A, n = A.length, t = n - 1, c = A[t].c, atr = atrOf(A), at = atr[t];
    var T = { v: VER, ok: true, d: A[t].date, px: rp(B[t].c), n: n, adj: J.n, atr: rp(at), atrp: r4(at / c) };
    if (B[t].last > 0) T.lastGap = r4(B[t].last / B[t].c - 1);   // last trade against the closing (board) price

    // Fibonacci of the last confirmed swing
    var Z = zigzag(A, atr, 3), P = Z.P;
    if (P.length >= 2 || (P.length === 1 && Z.ext.i > P[0].i)) {
      var a = P.length >= 2 ? P[P.length - 2] : null, b = P[P.length - 1];
      // the swing used: the last completed leg a → b; if the leg after b is already larger than a → b, use b → current extreme
      var leg = a ? { A: a, B: b } : null, cur = { A: b, B: { i: Z.ext.i, p: Z.ext.p, t: b.t === 'H' ? 'L' : 'H' } };
      if (!leg || Math.abs(cur.B.p - cur.A.p) > Math.abs(leg.B.p - leg.A.p)) leg = cur;
      var up = leg.B.p > leg.A.p, span = leg.B.p - leg.A.p, L = [];
      FIB.forEach(function (r) { L.push([r, rp(leg.B.p - r * span)]); });
      EXT.forEach(function (r) { L.push([r, rp(leg.A.p + r * span)]); });   // extensions of the swing beyond its end
      var below = L.filter(function (x) { return x[1] < c; }).sort(function (x, y) { return y[1] - x[1]; })[0] || null,
        above = L.filter(function (x) { return x[1] > c; }).sort(function (x, y) { return x[1] - y[1]; })[0] || null;
      T.fib = { up: up ? 1 : 0, A: [A[leg.A.i].date, rp(leg.A.p)], B: [A[leg.B.i].date, rp(leg.B.p)], lv: L, sup: below, res: above, ret: r4((leg.B.p - c) / span) };
      // time-price: Fibonacci time projections of the swing's length, counted from its end
      var len = leg.B.i - leg.A.i, since = t - leg.B.i;
      if (len >= 3) { var W = TK.map(function (k) { var at0 = Math.round(k * len), w = Math.max(1, Math.round(0.1 * k * len)); return [k, at0 - w - since, at0 + w - since]; });
        var inW = W.filter(function (w) { return w[1] <= 0 && w[2] >= 0; })[0], next = W.filter(function (w) { return w[1] > 0; })[0];
        T.tp = { len: len, since: since, inW: inW ? inW[0] : null, next: next || null }; }
    }

    // floor / ceiling: clusters of swing turns (2 × ATR swings) within 1 ATR
    var Z2 = zigzag(A, atr, 2).P, G = [];
    Z2.forEach(function (p) { var g = G.filter(function (x) { return Math.abs(x.p - p.p) <= at; })[0]; if (g) { g.m.push(p); g.p = g.m.reduce(function (s, y) { return s + y.p; }, 0) / g.m.length; g.last = Math.max(g.last, p.i); } else G.push({ p: p.p, m: [p], last: p.i }); });
    var pick = function (want) { return G.filter(want).sort(function (x, y) { return y.m.length - x.m.length || Math.abs(x.p - c) - Math.abs(y.p - c); }); };
    var fl = pick(function (g) { return g.p < c && c - g.p <= 4 * at; })[0] || pick(function (g) { return g.p < c; }).sort(function (x, y) { return y.p - x.p; })[0],
      ce = pick(function (g) { return g.p > c && g.p - c <= 4 * at; })[0] || pick(function (g) { return g.p > c; }).sort(function (x, y) { return x.p - y.p; })[0];
    var hi = -Infinity, lo = Infinity; for (var i = Math.max(0, n - 240); i < n; i++) { if (A[i].h > hi) hi = A[i].h; if (A[i].l < lo) lo = A[i].l; }
    T.lv = { floor: fl ? [rp(fl.p), fl.m.length, A[fl.last].date] : null, ceil: ce ? [rp(ce.p), ce.m.length, A[ce.last].date] : null, hi: rp(hi), lo: rp(lo), yr: n >= 240 ? 1 : 0 };

    T.ich = ichimoku(A);
    if (ct && ct.length) { var val = {}; (rows || []).forEach(function (r) { if (r && r.date && r.val > 0) val[+r.date] = r.val; }); T.mf = flow(ct, B[t].date, val); }
    return T; }

  /* ---------- individual / institutional money flow ---------- */
  function flow(ct, lastDate, val) { val = val || {};
    var R = ct.filter(function (r) { return r && r.date && (r.buyI > 0 || r.sellI > 0) && r.date <= lastDate; }).sort(function (a, b) { return a.date - b.date; });
    if (R.length < 5) return null;
    var tail = function (k) { return R.slice(-k); }, sum = function (X, f) { return X.reduce(function (s, r) { return s + (+r[f] || 0); }, 0); };
    var cnt = function (r) { return r.buyIc > 0 && r.sellIc > 0; };
    // buyer power only over sessions that carry buyer / seller counts (the published history often has values without counts)
    var pw = function (X) { var Y = X.filter(cnt); if (Y.length < Math.min(3, X.length)) return null; return (sum(Y, 'buyI') / sum(Y, 'buyIc')) / (sum(Y, 'sellI') / sum(Y, 'sellIc')); };
    var net = function (X) { return sum(X, 'buyI') - sum(X, 'sellI'); }, last = R[R.length - 1], L5 = tail(5);
    var pcb = cnt(last) ? last.buyI / last.buyIc : null, pcs = cnt(last) ? last.sellI / last.sellIc : null;
    var pos5 = L5.filter(function (r) { return r.buyI - r.sellI > 0; }).length, bp5 = pw(L5), n5 = net(L5);
    // per session over the last 20: [date, per-capita buy, per-capita sell (million rial), individual net inflow (billion rial)]
    var pc20 = tail(20).map(function (r) { return [r.date, cnt(r) ? r0(r.buyI / r.buyIc / 1e6) : null, cnt(r) ? r0(r.sellI / r.sellIc / 1e6) : null, r0((r.buyI - r.sellI) / 1e9)]; });
    // «building inflow»: over the last 5 sessions the individuals' net buying is at least 5 % of the traded value, they were net buyers on
    // at least 3 of the 5, and (where counts exist) buyer power is 1.2 or more
    var v5 = L5.reduce(function (s, r) { return s + (val[r.date] || 0); }, 0), sh5 = v5 > 0 ? n5 / v5 : null;
    return { sh5: r4(sh5), d: last.date, stale: last.date !== lastDate ? 1 : 0, pcb: r0(pcb), pcs: r0(pcs), bp1: r4(pcb && pcs ? pcb / pcs : null), bp5: r4(bp5), bp20: r4(pw(tail(20))),
      nc20: tail(20).filter(cnt).length, net1: r0(net([last])), net5: r0(n5), net20: r0(net(tail(20))), pos5: pos5, build: sh5 != null && sh5 >= 0.05 && pos5 >= 3 && (bp5 == null || bp5 >= 1.2) ? 1 : 0,
      approx: R.slice(-20).some(function (r) { return r.approx; }) ? 1 : 0, s: pc20 }; }

  /* ---------- live order book (desktop, from the TSETMC market watch at the time of the request) ---------- */
  function book(s) { if (!s || !s.bl || !s.bl.length) return null; var b = s.bl, top = b[0], bidQ = 0, askQ = 0;
    b.forEach(function (q) { bidQ += q[1] || 0; askQ += q[3] || 0; });
    var up = s.upper > 0 ? s.upper : null, dn = s.lower > 0 ? s.lower : null, bid = top[0] || null, ask = top[2] || null;
    var queue = up && bid === up && !ask ? 'buy' : dn && ask === dn && !bid ? 'sell' : null;
    return { bid: bid, bidQ: top[1] || 0, ask: ask, askQ: top[3] || 0, spread: bid && ask ? r4(ask / bid - 1) : null, imb: bidQ + askQ > 0 ? r4((bidQ - askQ) / (bidQ + askQ)) : null,
      bidQ3: bidQ, askQ3: askQ, queue: queue, up: up, dn: dn, last: s.last || null, close: s.close || null, gap: s.last > 0 && s.close > 0 ? r4(s.last / s.close - 1) : null,
      date: s.date || null, hEven: s.hEven || null }; }
  function pe(q) { if (!q) return null; return { eps: isF(q.eps) && q.eps ? q.eps : null, pe: isF(q.pe) && q.eps ? r4(q.pe) : null, sector: isF(q.sectorPE) && q.sectorPE ? r4(q.sectorPE) : null, price: q.price || null, date: q.date || null }; }

  /* ---------- Persian rows (one wording for the desktop panel and the iPhone sheet) ---------- */
  var FD = '۰۱۲۳۴۵۶۷۸۹';
  function fa(s) { return String(s).replace(/\d/g, function (d) { return FD[d]; }).replace(/,/g, '٬').replace(/\./g, '٫'); }
  function num(x, d) { if (!isF(x)) return '—'; var s = Math.abs(x).toFixed(d == null ? (Math.abs(x) >= 100 ? 0 : 2) : d), p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (x < 0 ? '−' : '') + fa(p.join('.')); }
  function pc(x, d, sg) { if (!isF(x)) return '—'; return (sg && x > 0 ? '+' : '') + num(x * 100, d == null ? 1 : d) + '٪'; }
  function jd(n) { if (!n) return '—'; try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(+String(n).slice(0, 4), +String(n).slice(4, 6) - 1, +String(n).slice(6, 8), 12))); } catch (e) { return fa(n); } }
  function bil(x) { return isF(x) ? num(x / 1e9, Math.abs(x) >= 1e11 ? 0 : 1) + ' میلیارد ریال' : '—'; }
  function dist(v, c) { return isF(v) && isF(c) && c ? ' (' + pc(v / c - 1, 1, true) + ')' : ''; }
  function tone(x) { return x > 0 ? 'pos' : x < 0 ? 'neg' : ''; }

  function lines(T, X) { X = X || {}; var S = [];
    if (!T || !T.ok) return [{ h: 'تحلیل تکنیکال', rows: [], note: (T && T.why) || 'دادهٔ روزانهٔ این نماد در دسترس نیست.' }];
    var c = T.px;
    S.push({ h: 'وضعیت', rows: [['آخرین قیمت پایانی', num(c) + ' · ' + jd(T.d)], ['نوسان روزانهٔ معمول (ATR ۱۴)', num(T.atr) + ' (' + pc(T.atrp, 1) + ')'],
      T.adj ? ['تعدیل افزایش سرمایه / سود', fa(T.adj) + ' رویداد در بازهٔ بررسی؛ قیمت‌های قبل از آن تعدیل شده‌اند'] : null].filter(Boolean) });
    if (T.fib) { var F = T.fib, sw = (F.up ? 'صعودی' : 'نزولی') + ' از ' + num(F.A[1]) + ' (' + jd(F.A[0]) + ') تا ' + num(F.B[1]) + ' (' + jd(F.B[0]) + ')';
      S.push({ h: 'فیبوناچی', rows: [['موج مبنا', sw], ['بازگشت فعلی از موج', pc(F.ret, 1)],
        ['نزدیک‌ترین سطح پایین', F.sup ? fa(F.sup[0]) + ' ← ' + num(F.sup[1]) + dist(F.sup[1], c) : '—', 'neg'], ['نزدیک‌ترین سطح بالا', F.res ? fa(F.res[0]) + ' ← ' + num(F.res[1]) + dist(F.res[1], c) : '—', 'pos'],
        ['همهٔ سطوح', F.lv.map(function (l) { return fa(l[0]) + ': ' + num(l[1]); }).join(' · ')]] }); }
    if (T.ich) { var I = T.ich;
      S.push({ h: 'ایچیموکو', rows: [['قیمت و ابر', I.pos > 0 ? 'بالای ابر' : I.pos < 0 ? 'زیر ابر' : 'داخل ابر', tone(I.pos)], ['تنکان / کیجون', num(I.tk) + ' / ' + num(I.kj) + ' — ' + (I.tkx > 0 ? 'تنکان بالای کیجون' : I.tkx < 0 ? 'تنکان زیر کیجون' : 'برابر'), tone(I.tkx)],
        ['فاصله تا کیجون', pc(I.kjd, 1, true)], ['ابر امروز (سنکو A / B)', num(I.sa) + ' / ' + num(I.sb)], ['ابر ۲۶ جلسهٔ آینده', num(I.fa) + ' / ' + num(I.fb) + ' — ' + (I.fut > 0 ? 'سبز' : I.fut < 0 ? 'قرمز' : 'خنثی'), tone(I.fut)],
        ['چیکو', I.chk > 0 ? 'بالای قیمت ۲۶ جلسه قبل' : I.chk < 0 ? 'زیر قیمت ۲۶ جلسه قبل' : 'برابر', tone(I.chk)]] }); }
    else S.push({ h: 'ایچیموکو', rows: [], note: 'کمتر از ۷۸ جلسه داده؛ ایچیموکو محاسبه نمی‌شود.' });
    if (T.lv) { var V = T.lv;
      S.push({ h: 'کف و سقف تکنیکال', rows: [['کف', V.floor ? num(V.floor[0]) + dist(V.floor[0], c) + ' · ' + fa(V.floor[1]) + ' بار برگشت، آخرین ' + jd(V.floor[2]) : 'کفی زیر قیمت در دادهٔ موجود نیست', 'neg'],
        ['سقف', V.ceil ? num(V.ceil[0]) + dist(V.ceil[0], c) + ' · ' + fa(V.ceil[1]) + ' بار برگشت، آخرین ' + jd(V.ceil[2]) : 'سقفی بالای قیمت در دادهٔ موجود نیست', 'pos'],
        [V.yr ? 'بیشترین / کمترین ۵۲ هفته' : 'بیشترین / کمترین دادهٔ موجود', num(V.hi) + dist(V.hi, c) + ' / ' + num(V.lo) + dist(V.lo, c)]] }); }
    if (T.tp) { var P = T.tp;
      S.push({ h: 'زمان و قیمت', rows: [['طول موج مبنا', fa(P.len) + ' جلسه؛ ' + fa(P.since) + ' جلسه از پایان آن گذشته'],
        ['پنجرهٔ زمانی فیبوناچی', P.inW != null ? 'اکنون داخل پنجرهٔ ' + fa(P.inW) + ' برابر طول موج' : 'اکنون داخل پنجره نیست'],
        ['پنجرهٔ بعدی', P.next ? fa(P.next[0]) + ' برابر طول موج: ' + fa(P.next[1]) + ' تا ' + fa(P.next[2]) + ' جلسهٔ دیگر' : '—']],
        note: 'نسبت‌های زمانی فیبوناچی عرف تحلیل تکنیکال‌اند و در آزمون‌های این برنامه برتری‌شان بر نسبت‌های غیرفیبوناچی نشان داده نشده است.' }); }
    var M = T.mf;
    if (M) S.push({ h: 'قدرت خریدار و ورود پول', rows: [['سرانهٔ خرید / فروش حقیقی', num(M.pcb / 1e6, 0) + ' / ' + num(M.pcs / 1e6, 0) + ' میلیون ریال · ' + jd(M.d)],
      ['قدرت خریدار (روز / ۵ / ۲۰ جلسه)', num(M.bp1, 2) + ' / ' + num(M.bp5, 2) + ' / ' + num(M.bp20, 2), tone(isF(M.bp5) ? M.bp5 - 1 : isF(M.bp1) ? M.bp1 - 1 : 0)],
      ['ورود پول حقیقی (روز / ۵ / ۲۰ جلسه)', bil(M.net1) + ' / ' + bil(M.net5) + ' / ' + bil(M.net20), tone(M.net5)],
      ['روزهای ورود پول در ۵ جلسهٔ اخیر', fa(M.pos5) + ' از ۵'], ['سهم ورود خالص حقیقی از ارزش معاملات ۵ جلسه', pc(M.sh5, 1, true), tone(M.sh5)],
      ['ورود پول در حال شکل‌گیری', M.build ? 'بله: ورود خالص حقیقی ۵ جلسه دست‌کم ۵٪ ارزش معاملات، دست‌کم ۳ روز ورود' + (isF(M.bp5) ? '، قدرت خریدار ۵ جلسه ۱٫۲ یا بیشتر' : '') : 'نه', M.build ? 'pos' : '']],
      note: ((M.nc20 != null && M.nc20 < 10 ? 'تعداد خریداران و فروشندگان حقیقی فقط برای ' + fa(M.nc20) + ' جلسه از ۲۰ جلسهٔ اخیر در دادهٔ منتشرشده هست؛ قدرت خریدار چندروزه با کمتر از ۳ جلسه محاسبه نمی‌شود. ' : '') + (M.approx ? 'ارزش‌های حقیقی/حقوقی برخی روزها از حجم × قیمت پایانی برآورد شده‌اند. ' : '') + (M.stale ? 'آخرین دادهٔ حقیقی/حقوقی مال ' + jd(M.d) + ' است، نه آخرین جلسه.' : '')) || null });
    else S.push({ h: 'قدرت خریدار و ورود پول', rows: [], note: 'دادهٔ حقیقی/حقوقی این نماد در دسترس نیست.' });
    var K = X.book;
    if (K) S.push({ h: 'دفتر سفارش در برابر تابلو', rows: [['بهترین تقاضا / عرضه', num(K.bid) + ' (' + num(K.bidQ, 0) + ') / ' + num(K.ask) + ' (' + num(K.askQ, 0) + ')'],
      ['فاصلهٔ خرید و فروش', pc(K.spread, 2)], ['عدم‌تعادل سه سطح اول', pc(K.imb, 0, true) + ' (مثبت = تقاضای بیشتر)', tone(K.imb)],
      ['آخرین معامله در برابر قیمت پایانی', num(K.last) + ' / ' + num(K.close) + ' (' + pc(K.gap, 2, true) + ')', tone(K.gap)],
      ['صف', K.queue === 'buy' ? 'صف خرید در سقف مجاز روز' : K.queue === 'sell' ? 'صف فروش در کف مجاز روز' : 'صف نیست', K.queue === 'buy' ? 'pos' : K.queue === 'sell' ? 'neg' : ''],
      ['دامنهٔ مجاز روز', num(K.dn) + ' تا ' + num(K.up)]], note: 'لحظهٔ دریافت از TSETMC' + (X.bookAt ? ': ' + X.bookAt : '') + '.' });
    else S.push({ h: 'دفتر سفارش در برابر تابلو', rows: isF(T.lastGap) ? [['آخرین معامله در برابر قیمت پایانی (پایان جلسه)', pc(T.lastGap, 2, true), tone(T.lastGap)]] : [], note: X.bookWhy || 'دفتر سفارش زنده فقط در برنامهٔ رایانه (از TSETMC روی رایانهٔ شما) نشان داده می‌شود.' });
    var E = X.pe, Q = X.codal && X.codal.eps, qpx = (E && E.price) || T.px, qpe = Q && qpx > 0 && Q.ttm > 0 ? qpx / Q.ttm : null, VR = [];
    if (E && E.pe) VR.push(['P/E بر پایهٔ EPS برآوردی', num(E.pe, 1) + ' — EPS برآوردی ثبت‌شده در TSETMC: ' + num(E.eps, 0) + ' ریال']);
    if (Q) { VR.push(['P/E چهار فصل اخیر (کدال)', qpe ? num(qpe, 1) : 'معنادار نیست: سود ۱۲ ماه اخیر منفی یا صفر است', qpe ? '' : 'neg']);
      VR.push(['EPS چهار فصل اخیر', num(Q.ttm, 0) + ' ریال (' + Q.how + ')', tone(Q.ttm)]); }
    if (E && E.sector) VR.push(['P/E گروه', num(E.sector, 1)]);
    var vn = [];
    if (!(E && E.pe)) vn.push(X.peWhy || 'P/E بر پایهٔ EPS برآوردی TSETMC فقط در برنامهٔ رایانه گرفته می‌شود.');
    if (Q) vn.push('EPS چهار فصل از «' + Q.title + '» در کدال، دورهٔ ' + num(Q.months, 0) + ' ماهه منتهی به ' + Q.end + (Q.cons ? '، تلفیقی' : '') + (Q.audited ? '، حسابرسی‌شده' : '، حسابرسی‌نشده') + '؛ P/E با ' + (E && E.price ? 'قیمت لحظه‌ای TSETMC' : 'آخرین قیمت پایانی') + '. اگر میان این دوره‌ها افزایش سرمایه شده باشد، EPS دوره‌ها بر تعداد سهام متفاوت است و این جمع آن را تعدیل نمی‌کند.');
    else vn.push(X.codalWhy || 'P/E دوازده‌ماههٔ اخیر (TTM) از صورت‌های مالی کدال فقط در برنامهٔ رایانه گرفته می‌شود.');
    S.push({ h: 'ارزش‌گذاری (P/E)', rows: VR, note: vn.join(' ') });
    return S; }

  // individual net inflow per session, last 20 sessions (billion rial): bars up = net buying by individuals, down = net selling
  function flowSVG(T) { var M = T && T.mf, R = M && M.s ? M.s.filter(function (r) { return isF(r[3]); }) : []; if (R.length < 3) return '';
    var W = 320, H = 92, top = 6, bot = 18, mx = Math.max.apply(null, R.map(function (r) { return Math.abs(r[3]); }).concat([1])), z = top + (H - top - bot) / 2, k = (H - top - bot) / 2 / mx, bw = W / R.length;
    var bars = R.map(function (r, i) { var v = r[3], hgt = Math.max(1, Math.abs(v) * k), y = v >= 0 ? z - hgt : z;
      return '<rect x="' + (W - (i + 1) * bw + 1).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1, bw - 2).toFixed(1) + '" height="' + hgt.toFixed(1) + '" fill="var(' + (v >= 0 ? '--good' : '--crit') + ')"><title>' + jd(r[0]) + ': ' + num(v, 0) + ' میلیارد ریال</title></rect>'; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="ورود و خروج پول حقیقی، ۲۰ جلسهٔ اخیر">' +
      '<line x1="0" x2="' + W + '" y1="' + z.toFixed(1) + '" y2="' + z.toFixed(1) + '" stroke="var(--line)"/>' + bars +
      '<text x="' + (W - 2) + '" y="' + (H - 4) + '" font-size="10" fill="var(--muted)" text-anchor="end">' + jd(R[0][0]) + '</text>' +
      '<text x="2" y="' + (H - 4) + '" font-size="10" fill="var(--muted)" text-anchor="start">' + jd(R[R.length - 1][0]) + '</text></svg>'; }

  var NOTE = 'این بخش توصیف وضع قیمت است، نه سیگنال: هیچ‌کدام از این ابزارها آزمون رو‌به‌جلو نشده‌اند. دستور خرید و فروش فقط از میز اقدام می‌آید.';
  Hub.symta = { VER: VER, compute: compute, flow: flow, book: book, pe: pe, lines: lines, flowSVG: flowSVG, NOTE: NOTE, _zigzag: zigzag, _adjust: adjust, _clean: clean, _ichimoku: ichimoku };
  if (typeof module !== 'undefined' && module.exports) module.exports = Hub.symta;
})(typeof window !== 'undefined' ? window : globalThis);
