/* Altis · one quick read of TSETMC, shared by the page, its service worker and the cloud builder.
 *
 * Why (Amir, 2026-12-25: «وقتی برنامه از داخل ایران باز میشود، بتواند داده ها را به روزرسانی کند»): the published files
 * (market/data) are only as new as the last file that reached GitHub. TSETMC answers any page opened in Iran
 * (access-control-allow-origin: *, seen in the runs of market-screens.yml on 2026-12-14), and one answer, the market watch, holds every
 * instrument's prices, volume, value, trades and order book. So the page reads about a dozen answers itself and puts them over the
 * published file, on this device, within seconds; nothing is sent and no token is needed for that.
 *
 *   parse     TSETMC's answers → the compact read (the one copy: scripts/market/live.mjs uses these functions too)
 *   aggregate the counts, sums, sectors and ranked lists of the home page (the one copy: scripts/market/build.mjs uses it too)
 *   read      the requests; fetch and the clock are passed in
 *   overlay   the read over dash.json and all.json
 *   slim      the read trimmed to what the cloud reads, for the file a phone sends
 * Every number is a published TSETMC figure or plain arithmetic on published figures. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./jcal.js'), require('./bondcore.js'));
  else root.AltisLiveCore = factory(root.MKJ, root.MKBond);
})(typeof self !== 'undefined' ? self : this, function (J, BC) {
  'use strict';
  const TSE = 'https://cdn.tsetmc.com/api/';
  const n = (v) => { const x = Number(v); return isFinite(x) ? x : null; };
  const TEHRAN_MIN = 210, CLOSED = 13 * 60;
  function tehran(ms) { const d = new Date(ms + TEHRAN_MIN * 60e3); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }

  /* ---------- parse ---------- */
  function overview(j) {
    const o = (j && j.marketOverview) || {};
    return { date: n(o.marketActivityDEven), hEven: n(o.marketActivityHEven), state: String(o.marketState || ''), stateFa: String(o.marketStateTitle || ''),
      idx: n(o.indexLastValue), idxChg: n(o.indexChange), ew: n(o.indexEqualWeightedLastValue), ewChg: n(o.indexEqualWeightedChange),
      val: n(o.marketActivityQTotCap), vol: n(o.marketActivityQTotTran), trades: n(o.marketActivityZTotTran), mcap: n(o.marketValue) };
  }
  function indices(j, flow) {
    return ((j && j.indexB1) || []).filter((r) => r && r.insCode && n(r.xDrNivJIdx004) > 0).map((r) => ({
      id: String(r.insCode), name: String(r.lVal30 || '').trim(), flow, val: n(r.xDrNivJIdx004), chg: n(r.indexChange), chgP: n(r.xVarIdxJRfV),
      hi: n(r.xPhNivJIdx004), lo: n(r.xPbNivJIdx004), hEven: n(r.hEven) }));
  }
  // bv / av: value of the bids / asks in the order book rows TSETMC publishes with the market watch (up to three), price × volume
  const MWK = ['ins', 'sym', 'cs', 'last', 'close', 'yclose', 'open', 'high', 'low', 'vol', 'val', 'trades', 'upper', 'lower', 'shares', 'bp', 'bq', 'ap', 'aq', 'hEven', 'bv', 'av'];
  function watch(j) {
    return ((j && j.marketwatch) || []).filter((m) => m && m.insCode).map((m) => {
      const L = Array.isArray(m.blDs) ? m.blDs : [], b = L[0] || {};
      let bv = 0, av = 0;
      for (const r of L) { if (!r) continue; if (n(r.pmd) > 0 && n(r.qmd) > 0) bv += r.pmd * r.qmd; if (n(r.pmo) > 0 && n(r.qmo) > 0) av += r.pmo * r.qmo; }
      return [String(m.insCode), String(m.lva || '').trim(), String(m.csv == null ? '' : m.csv).trim(), n(m.pdv), n(m.pcl), n(m.py), n(m.pf), n(m.pmx), n(m.pmn),
        n(m.qtj), n(m.qtc), n(m.ztt), n(m.pMax), n(m.pMin), n(m.ztd), n(b.pmd), n(b.qmd), n(b.pmo), n(b.qmo), n(m.hEven), bv, av];
    });
  }
  // the five headline indices whose line of the day is read (Index/GetIndexB1LastDay)
  const DAYIDX = ['32097828799138957', '67130298613737946', '43685683301327984', '46342955726788357', '10523825119011581'];
  // [hhmm, value] points of today's index line
  // (only the newest session in the answer, so a read before the open never shows the previous day's line as today's)
  function dayLine(j) {
    const R = ((j && j.indexB1) || []).filter((r) => r && n(r.xDrNivJIdx004) > 0 && n(r.hEven) != null);
    const d = Math.max(0, ...R.map((r) => n(r.dEven) || 0));
    return { d, p: R.filter((r) => (n(r.dEven) || 0) === d).map((r) => [Math.floor(r.hEven / 100), r.xDrNivJIdx004]).sort((a, b) => a[0] - b[0]) };
  }
  const CTK = ['ins', 'buyIc', 'sellIc', 'buyIv', 'sellIv', 'buyNc', 'sellNc', 'buyNv', 'sellNv'];
  function clientTypes(j) {
    return ((j && j.clientTypeAllDto) || []).filter((c) => c && c.insCode != null).map((c) => [String(c.insCode), n(c.buy_CountI), n(c.sell_CountI), n(c.buy_I_Volume), n(c.sell_I_Volume),
      n(c.buy_CountN), n(c.sell_CountN), n(c.buy_N_Volume), n(c.sell_N_Volume)]);
  }
  /* the read from TSETMC's raw answers. raw = {at, o1, o2, i1, i2, mw, ct, day: {insCode: answer}}.
   * Throws when a required feed is missing or looks broken, so a partial read is never built. */
  function fromRaw(raw, src) {
    const ov1 = overview(raw.o1), ov2 = overview(raw.o2), w = watch(raw.mw), c = raw.ct ? clientTypes(raw.ct) : [];
    if (!(ov1.date > 20000000)) throw new Error('session date missing in the market overview');
    if (w.length < 1000) throw new Error(`only ${w.length} instruments in the market watch`);
    const out = { at: raw.at || new Date().toISOString(), src: src || TSE, ov: { 1: ov1, 2: ov2 }, idx: [...indices(raw.i1, 1), ...indices(raw.i2, 2)],
      mw: { __p: 1, k: MWK, r: w }, fi: { __p: 1, k: BC.FIK, r: BC.fixedIncome(raw.mw) }, ct: c.length >= 300 ? { __p: 1, k: CTK, r: c } : null, day: {} };
    // the index lines are optional: a failed one is left out and the tile shows its longer line instead
    for (const id of DAYIDX) { try { const L = dayLine((raw.day || {})[id]); if (L.d === ov1.date && L.p.length >= 2) out.day[id] = L.p; } catch (e) { /* left out */ } }
    return out;
  }
  const tradedIn = (L) => { const t = MWK.indexOf('trades'), c = MWK.indexOf('close'); return L.mw.r.filter((r) => r[t] > 0 && r[c] > 0).length; };

  /* ---------- small arithmetic ---------- */
  const r4 = (x) => x == null || !isFinite(x) ? null : Math.round(x * 1e4) / 1e4;
  const median = (a) => { const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const sum = (a) => a.reduce((s, x) => s + (x || 0), 0);
  const EPS = 0.0005;

  // today's row of one share from the market watch (null when it did not trade today)
  function liveRow(m) {
    if (!m || !(m.trades > 0)) return null;
    const p = m.last > 0 ? m.last : m.close, yc = m.yclose;
    if (!(p > 0) || !(yc > 0)) return null;
    let q = 0;
    if (m.upper > 0 && m.bp === m.upper && m.bq > 0 && !(m.aq > 0)) q = 1;
    else if (m.lower > 0 && m.ap === m.lower && m.aq > 0 && !(m.bq > 0)) q = -1;
    return { p, yc, chg: p / yc - 1, q, qv: q === 1 ? m.bp * m.bq : q === -1 ? m.ap * m.aq : 0, mcap: m.shares > 0 && m.close > 0 ? m.shares * m.close : null, bv: m.bv || 0, av: m.av || 0 };
  }

  /* the figures that depend only on today's rows: counts, official totals, crowd, sectors and ranked lists.
   * rows = shares that traded, as build.mjs makes them; o = {ov1, ov2, cs: optional name → TSETMC sector code} */
  function aggregate(rows, o) {
    const up = rows.filter((r) => r.c > EPS).length, down = rows.filter((r) => r.c < -EPS).length;
    const with20 = rows.filter((r) => r.ma20 != null), with50 = rows.filter((r) => r.ma50 != null);
    const bq = rows.filter((r) => r.q === 1), sq = rows.filter((r) => r.q === -1);
    const breadth = { n: rows.length, up, down, flat: rows.length - up - down, bq: bq.length, sq: sq.length, bqv: sum(bq.map((r) => r.qv)), sqv: sum(sq.map((r) => r.qv)),
      ma20: with20.length ? r4(with20.filter((r) => r.ma20).length / with20.length) : null, ma20n: with20.length,
      ma50: with50.length ? r4(with50.filter((r) => r.ma50).length / with50.length) : null, ma50n: with50.length };
    // market totals (official)
    const ov1 = o.ov1 || {}, ov2 = o.ov2 || {};
    const agg = (R) => ({ val: sum(R.map((r) => r.v)), vol: sum(R.map((r) => r.vol)), tr: sum(R.map((r) => r.tr)), mcap: sum(R.map((r) => r.mcap || 0)), n: R.length });
    const mk = (x) => x && x.date ? { val: x.val, vol: x.vol, tr: x.trades, mcap: x.mcap } : null;
    const market = { bourse: mk(ov1), fara: mk(ov2), mcap: (ov1.mcap || 0) + (ov2.mcap || 0) || null,
      shares: agg(rows), sharesB: agg(rows.filter((r) => r.mk === 'بورس')), sharesF: agg(rows.filter((r) => r.mk !== 'بورس')) };
    // today's individual buyers and sellers in shares (counts only: TSETMC gives counts and volumes while the session runs)
    const cr = rows.filter((r) => r.bic0 != null);
    const crowd = cr.length ? { n: cr.length, buyers: sum(cr.map((r) => r.bic0)), sellers: sum(cr.map((r) => r.sic0)),
      biv: sum(cr.map((r) => r.biv0)), siv: sum(cr.map((r) => r.siv0)), vol: sum(cr.map((r) => r.vol)) } : null;
    if (crowd) crowd.pwv = crowd.buyers && crowd.sellers && crowd.siv ? r4((crowd.biv / crowd.buyers) / (crowd.siv / crowd.sellers)) : null;
    // the order book rows TSETMC publishes with the market watch (up to three per share): value of all bids and of all asks
    const book = { bv: sum(rows.map((r) => r.bv)), av: sum(rows.map((r) => r.av)) };
    // sectors
    const secMap = new Map();
    for (const r of rows) { const s = secMap.get(r.ind) || { name: r.ind, cs: r.cs != null ? r.cs : ((o.cs || {})[r.ind] || ''), rows: [] }; s.rows.push(r); secMap.set(r.ind, s); }
    const sectors = [...secMap.values()].filter((s) => s.rows.length >= 2).map((s) => {
      const R = s.rows, best = (k) => R.filter((r) => r[k] != null).sort((a, b) => b[k] - a[k])[0];
      const bd = best('c'), bm = best('m1'), fl = R.filter((r) => r.sv);
      return { name: s.name, cs: s.cs, n: R.length, up: R.filter((r) => r.c > EPS).length, down: R.filter((r) => r.c < -EPS).length,
        med: r4(median(R.map((r) => r.c))), m1: r4(median(R.map((r) => r.m1))), val: sum(R.map((r) => r.v)), mcap: sum(R.map((r) => r.mcap || 0)),
        net: fl.length ? sum(fl.map((r) => r.net)) : null, bd: bd ? [bd.s, bd.c] : null, bm: bm ? [bm.s, bm.m1] : null };
    }).sort((a, b) => b.val - a.val);
    // ranked lists
    const pick = (r) => ({ s: r.s, n: r.n, ind: r.ind, p: r.p, c: r.c, m1: r.m1, v: r.v, vol: r.vol, tr: r.tr, net: r.net, pw: r.pw, qv: r.qv, mcap: r.mcap, ni: r.ni });
    const top = (f, k, dir, m = 15) => rows.filter(f).sort((a, b) => dir * (b[k] - a[k])).slice(0, m).map(pick);
    const liq = (r) => r.v >= 1e9;                                                       // at least 100 million toman traded: one tiny trade is not a move
    const lists = {
      up: top((r) => liq(r), 'c', 1), down: top((r) => liq(r), 'c', -1),
      mUp: top((r) => r.m1 != null, 'm1', 1), mDown: top((r) => r.m1 != null, 'm1', -1),
      val: top(() => true, 'v', 1), trades: top(() => true, 'tr', 1), mcap: top((r) => r.mcap != null, 'mcap', 1),
      bq: top((r) => r.q === 1, 'qv', 1), sq: top((r) => r.q === -1, 'qv', 1),
      // today's individual net volume as a share of the traded volume (exact: TSETMC publishes the individual volumes live)
      niIn: top((r) => r.ni != null && r.v >= 1e10 && r.ni > 0, 'ni', 1, 10), niOut: top((r) => r.ni != null && r.v >= 1e10 && r.ni < 0, 'ni', -1, 10)
    };
    // the best share of each industry: by today's change and by the one-month change
    const bestOf = (k, f) => { const by = new Map(); for (const r of rows) { if (r[k] == null || !f(r)) continue; const x = by.get(r.ind); if (!x || r[k] > x[k]) by.set(r.ind, r); } return [...by.values()].sort((a, b) => b[k] - a[k]).map(pick); };
    lists.secDay = bestOf('c', liq); lists.secMonth = bestOf('m1', () => true);
    return { breadth, market, crowd, book, sectors, lists, top };
  }

  /* ---------- read ---------- */
  /* o = {fetch, now, ms: time limit of one request, options: read the option market watch too, day: false leaves the index lines out}
   * → {raw, opt}: raw as fromRaw() reads it. The overview comes first and alone: when TSETMC cannot be reached (outside Iran, or
   * a VPN is on) the answer is known after a few seconds and nothing else is asked. Throws with .code = 'unreachable'. */
  function read(o) {
    const now = o.now || (() => Date.now()), ms = o.ms || 25e3;
    const one = (p, t) => {
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ac ? setTimeout(() => ac.abort(), t || ms) : null;
      return o.fetch(TSE + p, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: ac ? ac.signal : undefined })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((j) => { clearTimeout(tm); return j; }, (e) => { clearTimeout(tm); throw e; });
    };
    const two = (p, t) => one(p, t).catch(() => one(p, t));
    const opt = (P) => P.catch(() => null);
    return two('MarketData/GetMarketOverview/1', Math.min(ms, 9e3)).then((o1) => {
      const day = {};
      return Promise.all([two('MarketData/GetMarketOverview/2'), two('Index/GetIndexB1LastAll/All/1'), two('Index/GetIndexB1LastAll/All/2'), two(BC.MW), opt(two('ClientType/GetClientTypeAll')),
        o.options ? opt(one('Instrument/GetInstrumentOptionMarketWatch/0')) : null,
        ...(o.day === false ? [] : DAYIDX.map((id) => opt(one('Index/GetIndexB1LastDay/' + id)).then((x) => { if (x) day[id] = x; })))])
        .then((x) => ({ raw: { at: new Date(now()).toISOString(), o1, o2: x[0], i1: x[1], i2: x[2], mw: x[3], ct: x[4], day }, opt: x[5] }));
    }).catch((e) => { const x = new Error('TSETMC: ' + (e && e.name === 'AbortError' ? 'timeout' : (e && e.message) || e)); x.code = 'unreachable'; throw x; });
  }

  /* what a read is, at this moment: {session, traded, closed}. closed: the session's trading is over (13:00 Tehran on its day, or a later day) */
  function stateOf(L, nowMs) {
    const t = tehran(nowMs), s = L.ov[1].date, traded = tradedIn(L);
    return { session: s, traded, closed: s < t.ymd || (s === t.ymd && t.min >= CLOSED), today: s === t.ymd };
  }

  /* ---------- overlay ---------- */
  const objOf = (k, r) => { const o = {}; for (let i = 0; i < k.length; i++) o[k[i]] = r[i]; return o; };
  /* The read over the published pair (dash.json, all.json). Returns {dash, all, session, how} or {why} when it must not be used:
   * no trades yet, or a session older than the published one. how: 'same' = the published session, 'next' = the session right after it
   * (yesterday's close in the read equals the published closing price for at least 80% of the shares), 'gap' = a later session with one
   * or more missing in between. Figures that need past closes (month change, 20 and 50 session averages, 20-session value and range) come
   * from columns the builder adds to all.json; after a gap they are left empty, not guessed. */
  // the share of names whose previous close in this read is the published last close: high only when no session is missing in between
  function agree(A, L) {
    const K = A.k, X = (r, k) => { const i = K.indexOf(k); return i < 0 ? null : r[i]; }, y = L.mw.k.indexOf('yclose'), MW = new Map(L.mw.r.map((r) => [r[0], r[y]]));
    let both = 0, same = 0;
    for (const r of A.r) { const yc = MW.get(r[0]), cl = X(r, 'cl'); if (!(yc > 0) || !(cl > 0) || !X(r, 'td')) continue; both++; if (Math.abs(yc / cl - 1) <= 0.005) same++; }
    return { both, same, ok: both >= 100 && same / both >= 0.8 };
  }
  /* the days this read shows to have had no session, for jcal.sessions: [from, to] = none after `from` up to and including `to`.
   * at = ms of the read. Before 13:00 the read says nothing about its own day. */
  function quiet(D, A, L, at) {
    const st = L.ov[1].date, P = D && D.asOf && D.asOf.date; if (!P || !A || !A.r || !(st >= P)) return [];
    const back = (d) => J.toG(J.gd(d) - 1), t = tehran(at), thru = t.min >= CLOSED ? t.ymd : back(t.ymd);
    if (st > P && !agree(A, L).ok) return [];                                                  // a session may be missing: nothing is claimed
    if (st > P && tradedIn(L) >= 100) return [[P, back(st)]].concat(thru > st ? [[st, thru]] : []);
    return thru > P ? [[P, thru]] : [];
  }
  function overlay(D, A, L) {
    const st = L.ov[1].date, P = D && D.asOf && D.asOf.date;
    if (!P || !A || !A.r) return { why: 'no published file' };
    if (tradedIn(L) < 100) return { why: 'no trades', session: st };
    if (st < P) return { why: 'older', session: st };
    const K = A.k, X = (r, k) => { const i = K.indexOf(k); return i < 0 ? null : r[i]; };
    const MW = new Map(L.mw.r.map((r) => [r[0], objOf(L.mw.k, r)])), CT = new Map(L.ct ? L.ct.r.map((r) => [r[0], objOf(L.ct.k, r)]) : []);
    let how = 'same';
    if (st > P) {
      how = agree(A, L).ok ? 'next' : 'gap';
    }
    const ov1 = L.ov[1], ov2 = L.ov[2] || {}, hh = ov1.hEven || 0;
    const time = hh ? String(Math.floor(hh / 10000)).padStart(2, '0') + ':' + String(Math.floor(hh / 100) % 100).padStart(2, '0') : null;
    const open = /باز/.test(ov1.stateFa || '') && !/بسته/.test(ov1.stateFa || ''), jdate = J.toJ(J.gd(st));
    const rows = [], out = [];
    for (const r of A.r) {
      const m = MW.get(r[0]) || {}, t = liveRow(m), ct = CT.get(r[0]), x = objOf(K, r);
      const g = how === 'next' ? { ch: x.n19, a20: x.n20, a50: x.n50, v20: x.nv20, hi: x.nh20, lo: x.nl20 } : how === 'same' ? { ch: x.b19, a20: x.av20, a50: x.av50, v20: x.v20, hi: x.hi20, lo: x.lo20 } : {};
      const N = Object.assign({}, x, { v20: g.v20 == null ? null : g.v20, hi20: g.hi == null ? null : g.hi, lo20: g.lo == null ? null : g.lo, up: m.upper || null, lo: m.lower || null });
      N.p = t ? t.p : (m.close > 0 ? m.close : how === 'next' && x.cl > 0 ? x.cl : x.p); N.cl = m.close > 0 ? m.close : x.cl; N.mcap = m.shares > 0 ? m.shares * N.p : x.mcap;
      Object.assign(N, { c: null, v: 0, vol: 0, tr: 0, m1: null, a20: null, a50: null, ni: null, bic: null, sic: null, biv: null, siv: null, q: 0, qv: 0, td: 0 });
      if (t) {
        N.td = 1; N.c = r4(t.chg); N.v = m.val || 0; N.vol = m.vol || 0; N.tr = m.trades || 0; N.q = t.q; N.qv = t.qv;
        N.m1 = g.ch > 0 ? r4(g.ch * (1 + t.chg) - 1) : null; N.a20 = g.a20 > 0 ? (t.p > g.a20 ? 1 : 0) : null; N.a50 = g.a50 > 0 ? (t.p > g.a50 ? 1 : 0) : null;
        if (ct) { N.bic = ct.buyIc; N.sic = ct.sellIc; N.biv = ct.buyIv; N.siv = ct.sellIv; if (m.vol > 0 && ct.buyIv != null && ct.sellIv != null) N.ni = r4((ct.buyIv - ct.sellIv) / m.vol); }
        rows.push({ s: x.s, n: x.n, ind: x.ind, mk: x.mk, p: N.p, c: N.c, v: N.v, vol: N.vol, tr: N.tr, mcap: t.mcap, m1: N.m1, ma20: N.a20, ma50: N.a50, bic0: N.bic, sic0: N.sic, biv0: N.biv, siv0: N.siv,
          ni: N.ni, bv: t.bv, av: t.av, net: x.net, pw: x.pw, sv: x.net != null ? 1 : 0, q: t.q, qv: t.qv });
      }
      out.push(K.map((k) => (N[k] === undefined ? null : N[k])));
    }
    if (rows.length < 100) return { why: 'no trades', session: st };
    const cs = {}; (D.sectors || []).forEach((s) => { cs[s.name] = s.cs; });
    const G = aggregate(rows, { ov1, ov2, cs });
    const T = Object.assign({}, G.lists), by = new Map(rows.map((r) => [r.s, r]));
    // the settled session's money lists do not depend on this read
    ['inflow', 'outflow'].forEach((k) => { if (D.top && D.top[k]) T[k] = D.top[k]; });
    if (D.top && D.top.power) T.power = D.top.power.map((r) => { const x = by.get(r.s); return x ? Object.assign({}, r, { p: x.p, c: x.c, m1: x.m1, v: x.v, vol: x.vol, tr: x.tr, qv: x.qv, mcap: x.mcap, ni: x.ni }) : r; });
    // the 30-session lines: the last point is today's price; after a gap the old lines are not joined to today
    const sp = {};
    if (how !== 'gap') for (const s of Object.keys(D.sp || {})) { const L0 = D.sp[s], x = by.get(s); sp[s] = how === 'same' ? (x ? L0.slice(0, -1).concat([x.p]) : L0) : L0.slice(-29).concat(x ? [x.p] : []); }
    // indices: value and change from the read; the longer returns from the published line's own points
    const LI = new Map(L.idx.map((i) => [i.id, i])), ny = String(jdate).slice(0, 4) !== String(D.asOf.jdate || '').slice(0, 4);
    const idx = (D.idx || []).map((i) => {
      const x = LI.get(i.id); if (!x) return Object.assign({}, i, { day: how === 'same' ? i.day : null });
      const base = (ret) => (ret != null && i.val > 0 ? i.val / (1 + ret) : null), S = (i.spark || []), past = how === 'same' ? S.slice(0, -1) : S;
      const at = (k) => (past.length >= k ? past[past.length - k] : null), ch = (b) => (b > 0 ? r4(x.val / b - 1) : null);
      return Object.assign({}, i, { val: x.val, date: st, live: 1, chg: x.chg, chgP: x.chgP != null ? r4(x.chgP / 100) : null, hi: x.hi, lo: x.lo,
        w1: how === 'gap' ? null : ch(at(5)), m1: how === 'gap' ? null : ch(at(20)), m3: how === 'gap' ? null : ch(how === 'same' ? base(i.m3) : at(60)), ytd: ny ? null : ch(base(i.ytd)),
        spark: how === 'gap' ? [] : past.slice(-59).concat([x.val]), day: (L.day && L.day[i.id]) || (how === 'same' ? i.day : null) });
    });
    const hist = (D.breadth && D.breadth.hist) || [], today = [st, G.breadth.up, G.breadth.down, G.breadth.n];
    G.breadth.hist = how === 'gap' ? [today] : (how === 'same' ? hist.slice(0, -1) : hist.slice(-19)).concat([today]);
    const notes = ['این صفحه را همین دستگاه مستقیم از TSETMC خوانده است.'].concat((D.notes || []).filter((t) => !/^(دادهٔ امروز پس از پایان|بازار در لحظهٔ خواندن|تعداد خریداران و فروشندگان حقیقی امروز در این خواندن|[\d,]+ سهم امروز معامله نشده)/.test(t)),
      how === 'gap' ? ['بین آخرین جلسهٔ منتشرشده (' + D.asOf.jdate + ') و این جلسه دست‌کم یک جلسه هنوز به سامانه نرسیده است؛ بازده ماه و میانگین‌های ۲۰ و ۵۰ جلسه تا رسیدن آن نشان داده نمی‌شوند.'] : []);
    const asOf = Object.assign({}, D.asOf, { date: st, jdate, time, open, state: ov1.stateFa || null, read: L.at, device: 1 });
    return { how, session: st, traded: rows.length,
      dash: Object.assign({}, D, { asOf, idx, market: Object.assign(G.market, { book: G.book }), breadth: G.breadth, crowd: G.crowd, sectors: G.sectors, top: T, sp, notes,
        coverage: Object.assign({}, D.coverage, { traded: rows.length }) }),
      all: Object.assign({}, A, { asOf, date: st, time, open, r: out }) };
  }

  /* ---------- the read as a phone sends it: only the fields the cloud reads (live.mjs, relay-in.mjs, bonds.mjs) ---------- */
  const MWF = ['lva', 'lvc', 'csv', 'insCode', 'pdv', 'pcl', 'py', 'pf', 'pmx', 'pmn', 'qtj', 'qtc', 'ztt', 'pMax', 'pMin', 'ztd', 'hEven'];
  const pickF = (o, F) => { const x = {}; for (const f of F) if (o[f] != null) x[f] = o[f]; return x; };
  const IXF = ['insCode', 'lVal30', 'xDrNivJIdx004', 'indexChange', 'xVarIdxJRfV', 'xPhNivJIdx004', 'xPbNivJIdx004', 'hEven', 'dEven'];
  const CTF = ['insCode', 'buy_CountI', 'sell_CountI', 'buy_I_Volume', 'sell_I_Volume', 'buy_CountN', 'sell_CountN', 'buy_N_Volume', 'sell_N_Volume'];
  function slim(raw) {
    const ix = (j) => ({ indexB1: ((j && j.indexB1) || []).map((r) => pickF(r, IXF)) }), day = {};
    for (const id of Object.keys(raw.day || {})) day[id] = { indexB1: ((raw.day[id] && raw.day[id].indexB1) || []).map((r) => pickF(r, ['xDrNivJIdx004', 'hEven', 'dEven'])) };
    return { at: raw.at, o1: raw.o1, o2: raw.o2, i1: ix(raw.i1), i2: ix(raw.i2), day,
      mw: { marketwatch: ((raw.mw && raw.mw.marketwatch) || []).map((m) => { const x = pickF(m, MWF); x.blDs = (Array.isArray(m.blDs) ? m.blDs : []).filter((b) => b && (b.qmd > 0 || b.qmo > 0)).map((b) => pickF(b, ['pmd', 'qmd', 'pmo', 'qmo'])); return x; }) },
      ct: raw.ct ? { clientTypeAllDto: ((raw.ct && raw.ct.clientTypeAllDto) || []).map((c) => pickF(c, CTF)) } : null };
  }

  return { TSE, MWK, CTK, DAYIDX, TEHRAN_MIN, CLOSED, tehran, overview, indices, watch, dayLine, clientTypes, fromRaw, tradedIn, liveRow, aggregate, read, stateOf, quiet, overlay, slim, median, sum, r4 };
});
