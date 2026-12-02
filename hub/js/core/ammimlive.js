/* Finance Hub — AMMIM in operation (directive 34): today's forecasts on the latest data with the stored (frozen) models, the live register
   (every forecast recorded before its outcome and graded after h sessions), automatic DEMOTION of an approved output whose live record turns
   negative over ≥ 10 independent outcomes (never an automatic promotion — that needs a new walk-forward test), versions and rollback, the
   pre-registered H-ECM confirmatory register, and what the central decision reads (forKey). */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {}, AM = Hub.ammim; if (!AM || !Hub.ammimlab) return;
  var AL = Hub.ammimlab, isF = AM.isF;
  function U() { return Hub.util; }
  function S() { return U() && U().store; }
  function get(k) { var s = S(); return s ? (s.getRO ? s.getRO(k, null) : s.get(k, null)) : null; }
  function load() { var L = S() && S().get(AM.KEY, null); return L && L.v === AM.VER ? L : null; }
  function loadRO() { var L = get(AM.KEY); return L && L.v === AM.VER ? L : null; }
  function nowRO() { var N = get(AM.NOWK); return N && N.v === AM.VER ? N : null; }

  /* ---------- the family assets from the stores (mirrors the harness) ---------- */
  var GOLD = ['mesghal', 'geram18', 'geram24', 'sekee', 'sekeb', 'nim', 'rob', 'gerami'];
  function series() { var m = {}; try { Hub.cycles.seriesList().forEach(function (x) { m[x.key] = x; }); } catch (e) { /* no data */ } return m; }
  function ser(rows) { rows = (rows || []).filter(function (r) { return r && r.close > 0 && !r.live; }); return { d: rows.map(function (r) { return r.date; }), c: rows.map(function (r) { return r.close; }), h: rows.map(function (r) { return r.high > 0 ? r.high : r.close; }), l: rows.map(function (r) { return r.low > 0 ? r.low : r.close; }) }; }
  function mk(key, sym, rows) { var s = ser(rows); s.key = key; s.sym = sym; return s; }
  function idx(name) { var T = get('hub.longview.v1'), d = T && T.data && T.data[name] && T.data[name].d; if (!d) return null; var r = d.__p ? d.r : d; return r.map(function (x) { return { date: x[0], close: x[1], high: x[2], low: x[3] }; }); }
  function raw(k) { var st = ['hub.sig-gold.v1', 'hub.sig-fx.v1', 'hub.sigglobal.v1']; for (var i = 0; i < st.length; i++) { var S2 = get(st[i]), r = S2 && S2.data && S2.data[k]; if (r && r.length) return { rows: r, sym: k }; } return null; }
  function family(f, m) { m = m || series(); var g = function (k) { var x = m['g:' + k] || raw(k); return x ? mk('g:' + k, x.sym || k, x.rows) : null; }, x = function (k) { var y = m['x:' + k] || raw(k); return y ? mk('x:' + k, y.sym || k, y.rows) : null; }, sv = function (k) { var y = m[k] || raw(k.replace(/^[gx]:/, '')); return y ? ser(y.rows) : null; };
    var usd = sv('g:price_dollar_rl'), ons = sv('g:ons'), ext = { usd: usd, ons: ons }, keep = function (a) { return a.filter(function (z) { return z && z.c.length >= 750; }); };
    if (f === 'gold') return { A: keep(GOLD.map(g)), ext: ext };
    if (f === 'fx') return { A: keep(['price_dollar_rl', 'price_eur', 'price_aed', 'crypto-tether-irr'].map(g)), ext: { usd: usd, ons: ons, teth: sv('g:crypto-tether-irr') } };
    if (f === 'crypto') return { A: keep(['btc', 'eth'].map(x)), ext: { btc: sv('x:btc'), eth: sv('x:eth'), ons: ons } };
    if (f === 'cmdty') return { A: keep(['brent', 'wti', 'ng', 'copper', 'alu'].map(x)), ext: { brent: sv('x:brent'), ons: ons } };
    if (f === 'world') return { A: keep([g('ons'), x('ust10')]), ext: { brent: sv('x:brent') } };
    if (f === 'index') { var t = idx('شاخص کل بورس'), e = idx('شاخص هم‌وزن بورس'); if (!t || !e) return { A: [], ext: {} }; return { A: [mk('i:tot', 'شاخص کل بورس', t), mk('i:eqw', 'شاخص هم‌وزن بورس', e)], ext: { usd: usd, ons: ons, tot: ser(t), eqw: ser(e) } }; }
    var STK = U().store.get('hub.sigstocks.v1', null), TE = Hub.tradeEngine, A = []; if (!STK || !STK.watch || !TE || !TE.prep) return { A: [], ext: {} };
    var pick = function (w) { var ft = w.ftype || ''; return f === 'stock' ? !ft && !/صندوق/.test(w.sector || '') : f === 'eqfund' ? /^(equity|mixed|index|sector|lev)$/.test(ft) : f === 'fixed' ? ft === 'fixed' : f === 'cfund' ? /^(commodity|gold)$/.test(ft) : false; };
    STK.watch.forEach(function (w) { if (w.active === false || !pick(w)) return; var d = STK.data[w.symbol], px = d && d.px; if (px && px.__p) px = null; if (!px || px.length < 750) return; var R = px.filter(function (r) { return r && !r.live && r.close > 0; }), X = TE.prep(R);
      A.push({ key: 's:' + w.symbol, sym: w.symbol, d: X.d, c: X.c, h: X.h, l: X.l, v: X.v, val: X.val, lock: X.lock, sector: w.sector || '-' }); });
    return { A: A, ext: f === 'cfund' ? { usd: usd, ons: ons, gold: sv('g:mesghal') } : { usd: usd } }; }

  /* ---------- today's forecasts with the stored models (one family per slice) ---------- */
  var BUSY = false;
  function rescore(opt) { opt = opt || {}; var L = loadRO(); if (!L || !L.models || BUSY) return Promise.resolve(null); BUSY = true; var old = nowRO(), fams = Object.keys(L.models), out = { v: AM.VER, at: Date.now(), by: old && (!old.ver || old.ver === L.ver) ? Object.assign({}, old.by) : {}, ver: L.ver },   // keep forecasts this device cannot recompute (e.g. shares on a phone)
       m = series(), i = 0, t0 = Date.now();
    return new Promise(function (res) { var step = function () { if (i >= fams.length || (opt.stop && opt.stop())) { BUSY = false; if (Object.keys(out.by).length) { try { U().store.set(AM.NOWK, out); } catch (e) { /* full */ } register(out); try { rankGrade(); rankLog(out); } catch (e) { /* the register must never break a rescore */ } } res({ n: Object.keys(out.by).length, ms: Date.now() - t0 }); return; }
        var f = fams[i++]; try { one(f, L, m, out); } catch (e) { out.err = (out.err || []).concat([f + ': ' + (e && e.message)]); } if (opt.progress) opt.progress(i, fams.length); setTimeout(step, 30); }; setTimeout(step, 0); }); }
  function one(f, L, m, out) { var F = family(f, m); if (!F.A.length) return; var Ms = L.models[f], any = Object.keys(Ms)[0]; if (!any) return; var need33 = Object.keys(L.fam[f].h).some(function (h) { return Object.values(L.fam[f].h[h].t).some(function (x) { return (x.st === 'approved' || x.st === 'trial') && /PREV/.test(x.sel); }); });
    var P = AL.build(f, F.A, F.ext, { last: true, names: Ms[any].names, need33: need33 });
    Object.keys(Ms).forEach(function (h) { var M = AL.attach(P, Ms[h]), H = L.fam[f].h[h]; P.A.forEach(function (x, ai) { var t = x.n - 1; if (!isF(x.F.m60[t])) return;
        var o = out.by[x.a.key] = out.by[x.a.key] || { fam: f, sym: x.a.sym, h: {} }, e = o.h[h] = { d: x.a.d[t], px: x.a.c[t], s: Math.round(x.O.sd20(t) * Math.sqrt(+h) * 1e5) / 1e5, g: x.rg[t], p: {}, b0: {} };
        Object.keys(H.t).forEach(function (tg) { var s = H.t[tg]; if (s.st !== 'approved' && s.st !== 'trial') return; e.p[tg] = AL.selPred(P, M, s.sel, tg, ai, t, (H.adp || {})[tg], (H.W || {})[tg]).map(r4); e.b0[tg] = AL.selPred(P, M, 'B0', tg, ai, t).map(r4); }); }); });
    if (f === 'gold' && L.hecm) P.A.forEach(function (x) { var t = x.n - 1, z = x.F.ecm[t]; if (isF(z) && out.by[x.a.key]) out.by[x.a.key].hecm = { d: x.a.d[t], z: r4(z), p: r4(AM.sig(L.hecm.b[0] + L.hecm.b[1] * z)) }; }); }
  function r4(v) { return isF(v) ? Math.round(v * 1e4) / 1e4 : null; }

  /* ---------- the live register and grading ---------- */
  function hash(s) { var x = 2166136261; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  function sampled(key, fam) { return fam !== 'stock' || hash(key) % 10 === 0; }   // shares: a fixed 10 % sample (storage)
  function register(N) { var G = U().store.get(AM.LOGK, null) || { v: 1, f: [], e: [] }, have = {}; G.f.forEach(function (x) { have[x.id] = 1; }); var L = loadRO();
    Object.keys(N.by).forEach(function (k) { var o = N.by[k]; if (!sampled(k, o.fam)) return; Object.keys(o.h).forEach(function (h) { var e = o.h[h]; Object.keys(e.p).forEach(function (tg) { var id = k + '|' + h + '|' + tg + '|' + e.d; if (have[id]) return; var st = L && L.fam[o.fam] && L.fam[o.fam].h[h] && L.fam[o.fam].h[h].t[tg];
          G.f.push({ id: id, k: k, f: o.fam, h: +h, tg: tg, d: e.d, p: e.p[tg], b0: e.b0[tg], sel: st ? st.sel : null, st: st ? st.st : null, ver: N.ver, at: Date.now(), res: null }); have[id] = 1; }); });
      if (o.hecm) { var id2 = k + '|hecm|' + o.hecm.d; if (!have[id2] && o.hecm.d >= ((L && L.hecm && L.hecm.from) || 0)) { G.e.push({ id: id2, k: k, d: o.hecm.d, p: o.hecm.p, base: L.hecm.base, res: null }); have[id2] = 1; } } });
    G.f = G.f.slice(-12000); G.e = (G.e || []).slice(-3000); try { U().store.set(AM.LOGK, G); } catch (e) { /* full */ } return G.f.length; }
  function grade() { var G = U().store.get(AM.LOGK, null); if (!G) return 0; var m = series(), cache = {}, ch = 0, A = function (k) { if (cache[k] !== undefined) return cache[k]; var x = m[k], o = null;
      if (x) o = ser(x.rows); else if (/^s:/.test(k)) { var STK = U().store.get('hub.sigstocks.v1', null), d = STK && STK.data[k.slice(2)]; if (d && d.px && !d.px.__p && Hub.tradeEngine) { var X = Hub.tradeEngine.prep(d.px.filter(function (r) { return r && !r.live && r.close > 0; })); o = { d: X.d, c: X.c, h: X.h, l: X.l }; } }
      else if (k === 'i:tot' || k === 'i:eqw') { var rr = idx(k === 'i:tot' ? 'شاخص کل بورس' : 'شاخص هم‌وزن بورس'); o = rr ? ser(rr) : null; } return (cache[k] = o); };
    G.f.forEach(function (e) { if (e.res) return; var s = A(e.k); if (!s) return; var t = s.d.indexOf(e.d); if (t < 0 || t + e.h >= s.c.length) return; var y = AM.targetAt(s, t, e.h); if (!y) return; var a = AM.lossOne(e.tg, e.p, y), b = AM.lossOne(e.tg, e.b0, y); if (!isF(a) || !isF(b)) return; e.res = { l: r4(a), b: r4(b), at: Date.now() }; ch++; });
    (G.e || []).forEach(function (e) { if (e.res) return; var s = A(e.k); if (!s) return; var t = s.d.indexOf(e.d); if (t < 0 || t + 60 >= s.c.length) return; var up = s.c[t + 60] > s.c[t] ? 1 : 0; e.res = { up: up, l: r4((e.p - up) * (e.p - up)), b: r4((e.base - up) * (e.base - up)) }; ch++; });
    if (ch) { try { U().store.set(AM.LOGK, G); } catch (e) { /* full */ } demote(G); } try { ch += rankGrade(); } catch (e) { /* ignore */ } return ch; }
  // live skill per family × horizon × target; an APPROVED output with live skill < 0 over ≥ 10 independent outcomes becomes «trial» (new version)
  /* ---------- H-RANK (directive 37): confirmatory forward test of the share rank edge ----------
     Pre-registered in claude/directive-37-edge-preregistration.md (+ H-RANK section). Every session the app rescores, the WHOLE cross-section of share
     scores (P(up) − P(down), h = 20, frozen models) is recorded BEFORE the outcome exists; 20 sessions later each share is graded: entry at the next
     open, exit at the close of t+20, 2.2 % round-trip cost, not executable when limit-locked at t or t+1. Rules graded from the same cross-section:
     top 5/10/20/30/50 % by score (primary: top 20 %) and score ≥ 0.2 / ≥ 0.4. Edge = mean net return of the picks − mean net return of all executable shares that day. */
  var RKK = 'hub.amrank.v1', RQ = [0.05, 0.1, 0.2, 0.3, 0.5], RT = [0.2, 0.4], RH = 20, RCOST = 0.022;
  function rankLog(N) { var L = loadRO(), by = N.by, D = 0;
    var cnt = {}; Object.keys(by).forEach(function (k) { var o = by[k]; if (o.fam !== 'stock') return; var e = o.h && o.h['20']; if (e && e.p && e.p.T1) cnt[e.d] = (cnt[e.d] || 0) + 1; });   // the forecast date is the one most shares share (a single share with a later bar must not decide it)
    Object.keys(cnt).forEach(function (d) { d = +d; if (!D || cnt[d] > cnt[D] || (cnt[d] === cnt[D] && d > D)) D = d; }); if (!D) return 0;
    var G = U().store.get(RKK, null) || { v: 1, h: RH, cost: RCOST, from: D, syms: [], dates: {}, order: [], res: {} }; if (G.dates[D]) return 0;
    var ix = {}, I = [], Sc = []; G.syms.forEach(function (s, i) { ix[s] = i; });
    Object.keys(by).forEach(function (k) { var o = by[k]; if (o.fam !== 'stock') return; var e = o.h && o.h['20']; if (!e || e.d !== D || !e.p || !e.p.T1) return; var sc = e.p.T1[0] - e.p.T1[1]; if (!isF(sc)) return;
      if (ix[k] === undefined) { ix[k] = G.syms.length; G.syms.push(k); } I.push(ix[k]); Sc.push(Math.round(sc * 10000)); });
    if (I.length < 100) return 0;   // a partial cross-section (e.g. a phone) is never recorded
    G.dates[D] = { i: I, s: Sc, ver: L && L.ver || 0, n: I.length, at: Date.now() }; G.order.push(D); G.order.sort(function (a, b) { return a - b; }); U().store.set(RKK, G); return I.length; }
  function rankGrade() { var G = U().store.get(RKK, null); if (!G) return 0; var pend = G.order.filter(function (d) { return !G.res[d]; }); if (!pend.length) return 0;
    var STK = U().store.get('hub.sigstocks.v1', null), TE = Hub.tradeEngine; if (!STK || !STK.data || !TE || !TE.prep) return 0; var cache = {}, A = function (k) { if (cache[k] !== undefined) return cache[k]; var d = STK.data[k.slice(2)], o = null;
      if (d && d.px && !d.px.__p) o = TE.prep(d.px.filter(function (r) { return r && !r.live && r.close > 0; })); return (cache[k] = o); };
    var ch = 0;
    pend.forEach(function (D) { var E = G.dates[D], R = new Array(E.i.length), have = 0, ex = [];
      E.i.forEach(function (si, j) { var X = A(G.syms[si]); R[j] = null; if (!X) return; var t = X.d.indexOf(D); if (t < 0) return; if (t + RH >= X.n) { R[j] = undefined; return; } have++;
        var e = t + 1; if (X.lock[t] > 0 || X.lock[e] > 0 || !(X.o[e] > 0)) return; var r = X.c[t + RH] / X.o[e] - 1 - RCOST; if (isF(r)) { R[j] = r; ex.push({ s: E.s[j] / 10000, r: r }); } });
      if (have < 0.8 * E.i.length || ex.length < 50) return;   // grade only when the horizon has passed for (almost) every share
      ex.sort(function (a, b) { return b.s - a.s; }); var mean = function (a) { return a.reduce(function (x, y) { return x + y.r; }, 0) / a.length; }, all = mean(ex), q = {}, t = {};
      RQ.forEach(function (p) { q[p] = mean(ex.slice(0, Math.max(1, Math.floor(ex.length * p)))); }); RT.forEach(function (th) { var P2 = ex.filter(function (x) { return x.s >= th; }); t[th] = { n: P2.length, m: P2.length ? mean(P2) : null }; });
      G.res[D] = { n: ex.length, all: all, q: q, t: t, r: R.map(function (v) { return v === null || v === undefined ? null : Math.round(v * 1e4); }), at: Date.now() }; ch++; });
    if (ch) { try { U().store.set(RKK, G); } catch (e) { /* full */ } } return ch; }
  // statistics of the register: edge per rule, moving-block bootstrap over dates (block 20), pre-registered looks at 10 and 23 non-overlapping 20-date blocks (α = 0.025 each)
  function rankStats(G) { G = G || get(RKK); var o = { logged: G ? G.order.length : 0, dates: 0, blocks: 0, look: 0, rules: {}, from: G ? G.from : null }; if (!G) return o; var ds = G.order.filter(function (d) { return G.res[d]; }); o.dates = ds.length; o.blocks = Math.floor(ds.length / 20); o.look = o.blocks >= 23 ? 2 : o.blocks >= 10 ? 1 : 0;
    var seed = 20261201, rnd = function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    var rules = [['q20', 'سهم‌های ۲۰٪ برتر امتیاز (قاعدهٔ اصلی)', function (r) { return r.q[0.2] - r.all; }], ['q10', '۱۰٪ برتر', function (r) { return r.q[0.1] - r.all; }], ['q50', '۵۰٪ برتر', function (r) { return r.q[0.5] - r.all; }], ['t02', 'امتیاز ≥ ۰٫۲', function (r) { return r.t[0.2].n ? r.t[0.2].m - r.all : 0; }], ['t04', 'امتیاز ≥ ۰٫۴ (قاعدهٔ فعلی)', function (r) { return r.t[0.4].n ? r.t[0.4].m - r.all : 0; }]];
    rules.forEach(function (ru) { var d = ds.map(function (D) { return ru[2](G.res[D]); }), n = d.length; if (!n) { o.rules[ru[0]] = { fa: ru[1], n: 0 }; return; } var m = d.reduce(function (a, b) { return a + b; }, 0) / n, p = null, pos = 0, nb = Math.floor(n / 20), bl = 0;
      for (var i = 0; i + 20 <= n; i += 20) { var bm = d.slice(i, i + 20).reduce(function (a, b) { return a + b; }, 0) / 20; if (bm > 0) pos++; bl++; }
      if (n >= 40) { var z = d.map(function (x) { return x - m; }), nbk = Math.ceil(n / 20), ge = 0; for (var b = 0; b < 2000; b++) { var s = 0, k = 0; for (var j = 0; j < nbk; j++) { var st = Math.floor(rnd() * Math.max(1, n - 19)); for (var u = 0; u < 20 && k < n; u++, k++) s += z[st + u]; } if (s / n >= m) ge++; } p = (1 + ge) / 2001; }
      o.rules[ru[0]] = { fa: ru[1], n: n, mean: m, p: p, posBlocks: pos, blocks: bl }; });
    var q = o.rules.q20; o.verdict = !o.look ? 'collect' : (q.p !== null && q.p < 0.025 && q.mean > 0) ? 'confirmed' : 'not-confirmed'; return o; }
  function liveStats(G) { G = G || get(AM.LOGK); var o = {}; ((G && G.f) || []).forEach(function (e) { if (!e.res) return; var k = e.f + '|' + e.h + '|' + e.tg, x = o[k] = o[k] || { n: 0, l: 0, b: 0, dates: {} }; x.n++; x.l += e.res.l; x.b += e.res.b; x.dates[e.d] = 1; });
    Object.keys(o).forEach(function (k) { var x = o[k], h = +k.split('|')[1]; x.skill = x.b > 0 ? 1 - x.l / x.b : null; x.indep = Math.floor(Object.keys(x.dates).length / h); delete x.dates; }); return o; }
  function demote(G) { var L = load(); if (!L) return; var S2 = liveStats(G), ch = [];
    Object.keys(S2).forEach(function (k) { var p = k.split('|'), x = S2[k], t = L.fam[p[0]] && L.fam[p[0]].h[p[1]] && L.fam[p[0]].h[p[1]].t[p[2]]; if (t && t.st === 'approved' && x.indep >= 10 && x.skill < 0) { t.st = 'trial'; t.why = 'تنزل خودکار: مهارت زنده ' + x.skill.toFixed(3) + ' روی ' + x.indep + ' نتیجهٔ مستقل منفی شد'; t.demoted = Date.now(); ch.push(k); } });
    if (ch.length) { snap(L, 'تنزل خودکار ' + ch.length + ' خروجی'); try { U().store.set(AM.KEY, L); } catch (e) { /* full */ } } }
  function status(L) { var o = {}; Object.keys(L.fam).forEach(function (f) { Object.keys(L.fam[f].h).forEach(function (h) { Object.keys(L.fam[f].h[h].t).forEach(function (tg) { var x = L.fam[f].h[h].t[tg]; o[f + '|' + h + '|' + tg] = x.st + ':' + x.sel; }); }); }); return o; }
  function snap(L, note) { L.ver = (L.ver || 1) + 1; L.hist = (L.hist || []).concat([{ ver: L.ver, at: Date.now(), note: note }]).slice(-30); L.snaps = (L.snaps || []).concat([{ ver: L.ver, at: Date.now(), st: status(L) }]).slice(-5); }
  function rollback(ver) { var L = load(); if (!L) return false; var s = (L.snaps || []).filter(function (x) { return x.ver === ver; })[0]; if (!s) return false;
    Object.keys(s.st).forEach(function (k) { var p = k.split('|'), q = s.st[k].split(':'), t = L.fam[p[0]] && L.fam[p[0]].h[p[1]] && L.fam[p[0]].h[p[1]].t[p[2]]; if (t) { t.st = q[0]; t.sel = q[1]; } }); snap(L, 'بازگشت به نسخهٔ ' + ver); try { U().store.set(AM.KEY, L); return true; } catch (e) { return false; } }

  /* ---------- what the central decision reads ---------- */
  var HMAP = { S: '5', M: '20', L: '60' };
  // the asset's place among its family today by the direction score P(up) − P(down) (1 = best). The historical test (directive 35) found that
  // the TOP 20 % of shares by this score beat all executable entries by ≈ 1.3 points per 20 sessions after costs, while a fixed threshold did not hold up.
  var RKM = { at: null, r: {} };
  function rankOf(N, fam, h, key) { if (RKM.at !== N.at) { RKM.at = N.at; RKM.r = {}; } var k = fam + '|' + h; if (!RKM.r[k]) { var L = []; Object.keys(N.by).forEach(function (kk) { var o = N.by[kk]; if (o.fam !== fam || o.ext) return; var e = o.h[h];   /* d41: extension assets (300–749 sessions) are scored, never ranked against the validated panel */ if (e && e.p.T1) L.push([kk, e.p.T1[0] - e.p.T1[1]]); });
      L.sort(function (a, b) { return b[1] - a[1]; }); var m = {}; L.forEach(function (x, i) { m[x[0]] = L.length > 1 ? 1 - i / (L.length - 1) : 1; }); RKM.r[k] = m; } return RKM.r[k][key]; }
  function forKey(key, hzc) { var N = nowRO(), L = loadRO(); if (!N || !L) return null; var o = N.by[key]; if (!o) return null; var h = HMAP[hzc] || '20', e = o.h[h]; if (!e) return null; var T = L.fam[o.fam] && L.fam[o.fam].h[h]; if (!T) return null;
    var out = { fam: o.fam, h: +h, d: e.d, px: e.px, s: e.s, ver: L.ver, st: {}, p: e.p, b0: e.b0 }; Object.keys(T.t).forEach(function (tg) { out.st[tg] = T.t[tg].st; });
    if (o.ext || e.ext) { out.ext = 1; out.n = o.n || null; Object.keys(out.st).forEach(function (tg) { if (out.st[tg] === 'approved') out.st[tg] = 'trial'; }); }   // d41: the model is validated on the panel, not on this short history → never above «trial»
    var c = AM.FAM[o.fam] || {}, cost = (c.cost || 0) + 2 * (c.slip || 0); if (e.p.T5 && e.s > 0) out.ev = r4(e.p.T5[0] * 1 - (1 - e.p.T5[0]) * 0.5 - cost / e.s);   // expected R of the standard trade (+s / −0.5s), in units of s
    if (e.p.T1) { out.score = r4(e.p.T1[0] - e.p.T1[1]); out.rank = r4(rankOf(N, o.fam, h, key)); out.top20 = !out.ext && out.rank >= 0.8 && o.fam === 'stock' && T.t.T1 && T.t.T1.st === 'approved'; }
    if (o.hecm && L.hecm && L.hecm.st) out.hecm = { p: o.hecm.p, z: o.hecm.z, d: o.hecm.d, base: L.hecm.base, st: L.hecm.st };   // gold: the ECM direction model for 60 sessions
    if (e.p.T2 && e.s > 0) out.band = e.p.T2.map(function (z) { return e.px * Math.exp(z * e.s); }); if (e.p.T3 && e.s > 0) out.range = [e.px * Math.exp(-e.p.T3[1] * e.s), e.px * Math.exp(e.p.T3[0] * e.s)]; return out; }

  Hub.ammimlive = { rankLog: rankLog, rankGrade: rankGrade, rankStats: rankStats, RKK: RKK, family: family, rescore: rescore, register: register, grade: grade, liveStats: liveStats, rollback: rollback, forKey: forKey, load: load, loadRO: loadRO, nowRO: nowRO, sampled: sampled, status: status };
})(typeof window !== 'undefined' ? window : globalThis);
