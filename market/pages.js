/* Altis · market menu pages (phase 2): watch and portfolio, market map, market tape reading, ready filters, symbol
 * ranking, and the symbol page with its order book, individual and institutional trading, shareholders and Codal letters.
 *
 * Two sources:
 *   data/all.json   every share in one row (scripts/market/build.mjs), rebuilt every five to ten minutes during the session
 *   TSETMC itself   the symbol page reads cdn.tsetmc.com straight from the browser: TSETMC answers any site
 *                   (access-control-allow-origin: *), so the order book, prices and trading by individuals are as of the moment
 *                   the page asks, not as of the last file.
 * Every number is a published TSETMC figure or plain arithmetic on published figures. The ranking is this platform's own
 * formula, written out on its page. Nothing here is a buy or sell call. */
(function () {
  'use strict';
  var M = window.MK; if (!M) return;
  var fa = M.fa, num = M.num, pct = M.pct, esc = M.esc, tone = M.tone, b = M.b, toman = M.toman, cnt = M.cnt;
  var TSE = 'https://cdn.tsetmc.com/api/';
  var A = null, Aload = null, timer = null, el = null, R = [];
  var S = { q: '', ind: '', mine: 0, sort: 'v', dir: -1, lim: 60, map: 'c', mk: '', f: {}, liq: 1e10, rk: '', rlim: 50, tl: {} };
  var live = {};          // live prices read from TSETMC for the watch list and the portfolio: ins -> { p, c, t }

  /* ---------- storage on this device only ---------- */
  function ls(k, d) { try { var v = JSON.parse(localStorage.getItem('mk.' + k)); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem('mk.' + k, JSON.stringify(v)); } catch (e) {} }

  /* ---------- data ---------- */
  function all(again) {
    if (A && !again) return Promise.resolve(A);
    if (!Aload || again) Aload = M.get('all.json').then(function (j) {
      var k = j.k; j.rows = j.r.map(function (x) { var o = {}; for (var i = 0; i < k.length; i++) o[k[i]] = x[i]; return o; });
      j.by = {}; j.bySym = {}; j.rows.forEach(function (r) { j.by[r.ins] = r; j.bySym[r.s] = r; });
      j.inds = Array.from(new Set(j.rows.map(function (r) { return r.ind; }))).sort(function (a, c) { return a.localeCompare(c, 'fa'); });
      A = j; return j;
    }).catch(function (e) { Aload = null; throw e; });
    return Aload;
  }
  // reads the file again; the rows on screen stay until the new ones are here (until 2026-12-25 this returned the old rows unread)
  function reloadAll() { return all(true).catch(function () { return A; }); }
  function tse(p, ms) {
    var ctl = window.AbortController ? new AbortController() : null; if (ctl) setTimeout(function () { ctl.abort(); }, ms || 20000);
    return fetch(TSE + p, { cache: 'no-store', signal: ctl ? ctl.signal : undefined }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function scnt(v) { return typeof v === 'number' && isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + cnt(Math.abs(v)) : '—'; }
  function ratio(a, c) { return a != null && c > 0 ? a / c : null; }
  function power(r) { return r.bic >= 20 && r.sic >= 20 && r.siv > 0 ? (r.biv / r.bic) / (r.siv / r.sic) : null; }
  function vr(r) { return r.td && r.v20 > 0 ? r.v / r.v20 : null; }
  function link(r) { return '<a class="symlink" href="#/sym/' + esc(r.ins) + '"><span class="sym">' + esc(r.s) + '</span><span class="sn">' + esc(r.n) + '</span></a>'; }
  function card(span, title, sub, body, id) { return '<section class="card ' + span + '"' + (id ? ' id="' + id + '"' : '') + '><div class="hd"><h2>' + title + '</h2>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + body + '</section>'; }
  function asOf() { return A ? 'دادهٔ ' + b(fa(A.asOf.jdate)) + ' ساعت ' + b(fa(A.time || '—')) : ''; }
  function boot(t) { return '<div class="boot"><div class="spin"></div><p>' + (t || 'در حال خواندن…') + '</p></div>'; }
  function fail(t) { return '<div class="empty">' + t + '</div>'; }
  function tbl(cols, rows, sortable) {
    if (!rows.length) return fail('نمادی با این شرط نیست.');
    return '<div class="scroll"><table class="rows"><thead><tr>' + cols.map(function (c) {
      var on = sortable && c.k && S.sort === c.k;
      return '<th' + (c.l ? ' class="l"' : '') + '>' + (sortable && c.k ? '<button class="th' + (on ? ' on' : '') + '" data-sort="' + c.k + '">' + c.h + (on ? (S.dir < 0 ? ' ↓' : ' ↑') : '') + '</button>' : c.h) + '</th>';
    }).join('') + '</tr></thead><tbody>' + rows.map(function (r, i) { return '<tr>' + cols.map(function (c) { return '<td' + (c.l ? ' class="l"' : '') + '>' + c.f(r, i) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  var COL = {
    sym: { h: 'نماد', f: link },
    p: { h: 'آخرین قیمت', l: 1, k: 'p', f: function (r) { return b(num(r.p)); } },
    c: { h: 'تغییر امروز', l: 1, k: 'c', f: function (r) { return r.td ? b(pct(r.c), tone(r.c)) : '<span class="dim">معامله نشد</span>'; } },
    v: { h: 'ارزش معاملات', l: 1, k: 'v', f: function (r) { return r.td ? b(toman(r.v)) : '—'; } },
    vol: { h: 'حجم', l: 1, k: 'vol', f: function (r) { return b(cnt(r.vol)); } },
    mcap: { h: 'ارزش بازار', l: 1, k: 'mcap', f: function (r) { return b(toman(r.mcap)); } },
    m1: { h: 'تغییر ماه', l: 1, k: 'm1', f: function (r) { return b(pct(r.m1), tone(r.m1)); } },
    ni: { h: 'خالص حقیقی امروز', l: 1, k: 'ni', f: function (r) { return r.ni == null ? '—' : b(pct(r.ni, 1), tone(r.ni)); } },
    vr: { h: 'حجم نسبی', l: 1, k: 'vr', f: function (r) { var x = vr(r); return x == null ? '—' : b(fa(x.toFixed(1)).replace('.', '٫') + '×'); } },
    pw: { h: 'قدرت خریدار حقیقی', l: 1, k: 'pwT', f: function (r) { var x = power(r); return x == null ? '—' : b(fa(x.toFixed(2)).replace('.', '٫'), x >= 1 ? 'good' : 'crit'); } }
  };

  /* ================= watch and portfolio ================= */
  function watchRows() {
    var q = S.q.trim(), mine = ls('watch', []), set = {}; mine.forEach(function (x) { set[x] = 1; });
    var L = A.rows.filter(function (r) {
      if (S.mine && !set[r.ins]) return false;
      if (S.ind && r.ind !== S.ind) return false;
      if (q && r.s.indexOf(q) < 0 && r.n.indexOf(q) < 0) return false;
      return true;
    });
    var k = S.sort, key = k === 'vr' ? vr : k === 'pwT' ? power : function (r) { return r[k]; };
    L.sort(function (a, c) { var x = key(a), y = key(c); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return S.dir * (x - y); });
    return L;
  }
  function watchTable() {
    var L = watchRows(), mine = ls('watch', []), show = L.slice(0, S.lim);
    var star = { h: '', f: function (r) { var on = mine.indexOf(r.ins) >= 0; return '<button class="star' + (on ? ' on' : '') + '" data-star="' + esc(r.ins) + '" aria-label="دیده‌بان من">' + (on ? '★' : '☆') + '</button>'; } };
    var lp = { h: 'آخرین قیمت', l: 1, k: 'p', f: function (r) { var x = live[r.ins]; return x ? b(num(x.p)) + ' <span class="lv" title="زنده از TSETMC">●</span>' : b(num(r.p)); } };
    var lc = { h: 'تغییر امروز', l: 1, k: 'c', f: function (r) { var x = live[r.ins]; return x ? b(pct(x.c), tone(x.c)) : COL.c.f(r); } };
    var h = tbl([star, COL.sym, lp, lc, COL.v, COL.mcap, COL.m1, COL.ni, COL.vr], show, 1);
    if (L.length > S.lim) h += '<button class="more" data-act="wmore">نمایش ' + num(Math.min(60, L.length - S.lim)) + ' نماد دیگر از ' + num(L.length) + '</button>';
    return '<div class="counts"><span>' + num(L.length) + ' نماد</span></div>' + h;
  }
  function pfRows() { return ls('pf', []); }
  function pfBody() {
    var P = pfRows();
    var form = '<div class="pf-form"><input id="pfs" list="symlist" placeholder="نماد" autocomplete="off"><input id="pfq" inputmode="numeric" placeholder="تعداد سهم"><input id="pfc" inputmode="numeric" placeholder="میانگین خرید (ریال)"><button class="btn" data-act="pfadd">افزودن</button></div>';
    if (!P.length) return form + '<p class="note">نمادهای خریده‌شده را با تعداد و میانگین قیمت خرید وارد کنید تا ارزش روز و سود و زیان هر کدام حساب شود. این فهرست فقط روی همین دستگاه ذخیره می‌شود و به جایی فرستاده نمی‌شود.</p>';
    var tot = 0, cost = 0, rows = P.map(function (x, i) {
      var r = A.by[x.ins] || {}, lv = live[x.ins], p = lv ? lv.p : r.p, val = p > 0 ? p * x.qty : null, cs = x.qty * x.cost;
      if (val != null) { tot += val; cost += cs; }
      return { i: i, r: r, x: x, p: p, val: val, pl: val != null ? val - cs : null, plp: val != null && cs > 0 ? val / cs - 1 : null, lv: !!lv };
    });
    var h = tbl([
      { h: 'نماد', f: function (o) { return o.r.ins ? link(o.r) : esc(o.x.s); } },
      { h: 'تعداد', l: 1, f: function (o) { return b(num(o.x.qty)); } },
      { h: 'میانگین خرید', l: 1, f: function (o) { return b(num(o.x.cost)); } },
      { h: 'قیمت روز', l: 1, f: function (o) { return b(num(o.p)) + (o.lv ? ' <span class="lv" title="زنده از TSETMC">●</span>' : ''); } },
      { h: 'ارزش روز', l: 1, f: function (o) { return b(toman(o.val)); } },
      { h: 'سود و زیان', l: 1, f: function (o) { return o.pl == null ? '—' : b(toman(o.pl, true), tone(o.pl)) + ' <span class="dim">' + b(pct(o.plp, 1), tone(o.plp)) + '</span>'; } },
      { h: 'سهم از پرتفوی', l: 1, f: function (o) { return o.val != null && tot > 0 ? b(pct(o.val / tot, 1, false)) : '—'; } },
      { h: '', l: 1, f: function (o) { return '<button class="x" data-pfdel="' + o.i + '" aria-label="حذف">×</button>'; } }
    ], rows);
    var sum = '<div class="stats" style="margin-bottom:10px"><div class="stat"><div class="t">ارزش روز پرتفوی</div><div class="v">' + b(toman(tot)) + '</div></div><div class="stat"><div class="t">بهای خرید</div><div class="v">' + b(toman(cost)) + '</div></div><div class="stat"><div class="t">سود و زیان</div><div class="v">' + b(toman(tot - cost, true), tone(tot - cost)) + '</div><div class="s">' + b(pct(cost > 0 ? tot / cost - 1 : null, 1), tone(tot - cost)) + '</div></div></div>';
    return sum + h + form + '<p class="note">قیمت روز: آخرین قیمت معامله‌شده؛ نقطهٔ سبز یعنی همین حالا از TSETMC خوانده شد. کارمزد خرید و فروش در سود و زیان نیامده است. این فهرست فقط روی همین دستگاه ذخیره می‌شود.</p>';
  }
  function datalist() { return '<datalist id="symlist">' + A.rows.map(function (r) { return '<option value="' + esc(r.s) + '">' + esc(r.n) + '</option>'; }).join('') + '</datalist>'; }
  function watch() {
    var inds = '<select id="wind"><option value="">همهٔ صنعت‌ها</option>' + A.inds.map(function (x) { return '<option' + (x === S.ind ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
    var bar = '<div class="tools"><input id="wq" type="search" placeholder="جست‌وجوی نماد یا نام شرکت" value="' + esc(S.q) + '" autocomplete="off">' + inds +
      '<div class="tabs" data-mine><button class="' + (S.mine ? '' : 'on') + '" data-mine-k="0">همهٔ نمادها</button><button class="' + (S.mine ? 'on' : '') + '" data-mine-k="1">دیده‌بان من (' + num(ls('watch', []).length) + ')</button></div></div>';
    el.innerHTML = card('span12', 'پرتفوی من', asOf(), '<div id="pf">' + pfBody() + '</div>') + card('span12', 'دیده‌بان', 'ستاره کنار هر نماد آن را به دیده‌بان شما اضافه می‌کند', bar + '<div id="wt">' + watchTable() + '</div>') + datalist();
    livePrices();
  }
  // live prices for the symbols in the watch list and the portfolio, read from TSETMC directly (at most 40, every minute)
  function livePrices() {
    var ids = Array.from(new Set(ls('watch', []).concat(pfRows().map(function (x) { return x.ins; })))).slice(0, 40);
    if (!ids.length) return;
    Promise.all(ids.map(function (id) {
      return tse('ClosingPrice/GetClosingPriceInfo/' + id, 15000).then(function (j) { var c = j.closingPriceInfo || {}; if (c.pDrCotVal > 0 && c.priceYesterday > 0) live[id] = { p: c.pDrCotVal, c: c.pDrCotVal / c.priceYesterday - 1, t: c.hEven }; }).catch(function () {});
    })).then(function () { if (R[0] !== 'watch') return; var w = document.getElementById('wt'), p = document.getElementById('pf'); if (w) w.innerHTML = watchTable(); if (p && !document.activeElement.closest('.pf-form')) p.innerHTML = pfBody(); });
  }

  /* ================= market map (treemap by market value, coloured by change) ================= */
  function squarify(items, x, y, w, h) {
    var out = [], total = items.reduce(function (s, i) { return s + i.v; }, 0); if (!(total > 0) || w <= 0 || h <= 0) return out;
    var L = items.map(function (i) { return { it: i, a: i.v / total * w * h }; });
    function worst(row, side) { var s = 0, mx = 0, mn = Infinity; row.forEach(function (r) { s += r.a; mx = Math.max(mx, r.a); mn = Math.min(mn, r.a); }); return Math.max(side * side * mx / (s * s), (s * s) / (side * side * mn)); }
    var i = 0;
    while (i < L.length) {
      var side = Math.min(w, h), row = [L[i]], j = i + 1;
      while (j < L.length && worst(row.concat([L[j]]), side) <= worst(row, side)) { row.push(L[j]); j++; }
      var s = row.reduce(function (t, r) { return t + r.a; }, 0);
      if (w >= h) { var cw = s / h, cy = y; row.forEach(function (r) { var rh = r.a / cw; out.push({ it: r.it, x: x, y: cy, w: cw, h: rh }); cy += rh; }); x += cw; w -= cw; }
      else { var ch = s / w, cx = x; row.forEach(function (r) { var rw = r.a / ch; out.push({ it: r.it, x: cx, y: y, w: rw, h: ch }); cx += rw; }); y += ch; h -= ch; }
      i = j;
    }
    return out;
  }
  function rtl(L, W) { L.forEach(function (o) { o.x = W - o.x - o.w; }); return L; }
  function heat(v, cap) {
    if (v == null) return '#0d1626';
    var t = Math.max(-1, Math.min(1, v / cap)), a = Math.abs(t), base = [13, 22, 38], to = t >= 0 ? [27, 140, 92] : [196, 58, 64];
    var c = base.map(function (x, k) { return Math.round(x + (to[k] - x) * Math.pow(a, 0.75)); });
    return 'rgb(' + c.join(',') + ')';
  }
  function map() {
    var key = S.map, cap = key === 'm1' ? 0.25 : 0.06;
    var L = A.rows.filter(function (r) { return r.mcap > 0 && (!S.mk || (S.mk === 'b' ? r.mk === 'بورس' : r.mk !== 'بورس')); });
    var g = {}; L.forEach(function (r) { (g[r.ind] = g[r.ind] || []).push(r); });
    var groups = Object.keys(g).map(function (k) { var rs = g[k].sort(function (a, c) { return c.mcap - a.mcap; }); return { name: k, v: rs.reduce(function (s, r) { return s + r.mcap; }, 0), rs: rs }; }).sort(function (a, c) { return c.v - a.v; });
    var W = Math.max(320, Math.min(1252, (el.clientWidth || 1200) - 2)), H = Math.round(W >= 700 ? W * 0.58 : W * 1.7), svg = '';
    rtl(squarify(groups, 0, 0, W, H), W).forEach(function (G) {
      var hdr = G.w > 60 && G.h > 40 ? 15 : 0, kids = rtl(squarify(G.it.rs.map(function (r) { return { v: r.mcap, r: r }; }), 0, 0, G.w - 2, G.h - hdr - 2), G.w - 2);
      kids.forEach(function (K) { K.x += G.x + 1; K.y += G.y + hdr + 1; });
      svg += '<g><rect x="' + G.x.toFixed(1) + '" y="' + G.y.toFixed(1) + '" width="' + G.w.toFixed(1) + '" height="' + G.h.toFixed(1) + '" fill="#050a14" stroke="#03060d" stroke-width="2"/>';
      if (hdr) svg += '<text x="' + (G.x + G.w - 5).toFixed(1) + '" y="' + (G.y + 11).toFixed(1) + '" class="tg">' + esc(G.it.name.length > G.w / 7 ? G.it.name.slice(0, Math.floor(G.w / 7)) + '…' : G.it.name) + '</text>';
      kids.forEach(function (K) {
        var r = K.it.r, v = r[key], f = Math.max(9, Math.min(20, Math.min(K.w / (r.s.length * 0.62 + 1), K.h / 2.6)));
        svg += '<a href="#/sym/' + esc(r.ins) + '"><rect x="' + K.x.toFixed(1) + '" y="' + K.y.toFixed(1) + '" width="' + Math.max(0, K.w - 1).toFixed(1) + '" height="' + Math.max(0, K.h - 1).toFixed(1) + '" fill="' + heat(r.td || key === 'm1' ? v : null, cap) + '"><title>' + esc(r.s + ' · ' + r.n + ' · ' + (v == null ? '—' : pct(v)) + ' · ارزش بازار ' + toman(r.mcap)) + '</title></rect>';
        if (K.w > 30 && K.h > 20) svg += '<text x="' + (K.x + K.w / 2).toFixed(1) + '" y="' + (K.y + K.h / 2 - (K.h > f * 2.4 ? f * 0.15 : -f * 0.35)).toFixed(1) + '" class="ts" font-size="' + f.toFixed(1) + '">' + esc(r.s) + '</text>';
        if (K.w > 34 && K.h > f * 2.4) svg += '<text x="' + (K.x + K.w / 2).toFixed(1) + '" y="' + (K.y + K.h / 2 + f * 0.95).toFixed(1) + '" class="tp" font-size="' + (f * 0.72).toFixed(1) + '">' + esc(v == null ? '—' : pct(v, 1)) + '</text>';
        svg += '</a>';
      });
      svg += '</g>';
    });
    var tabs = '<div class="tools"><div class="tabs" data-map><button class="' + (key === 'c' ? 'on' : '') + '" data-map-k="c">تغییر امروز</button><button class="' + (key === 'm1' ? 'on' : '') + '" data-map-k="m1">تغییر یک ماه</button></div>' +
      '<div class="tabs" data-mk><button class="' + (!S.mk ? 'on' : '') + '" data-mk-k="">همه</button><button class="' + (S.mk === 'b' ? 'on' : '') + '" data-mk-k="b">بورس</button><button class="' + (S.mk === 'f' ? 'on' : '') + '" data-mk-k="f">فرابورس</button></div></div>';
    var scale = '<div class="legend">' + [-1, -0.5, 0, 0.5, 1].map(function (t) { return '<span><i style="background:' + heat(t * cap, cap) + ';width:18px;height:10px"></i>' + pct(t * cap, 0) + '</span>'; }).join('') + '<span><i style="background:#0d1626;width:18px;height:10px"></i>امروز معامله نشد</span></div>';
    el.innerHTML = card('span12 mapcard', 'نقشهٔ بازار', asOf() + ' · اندازهٔ هر خانه: ارزش بازار، رنگ: تغییر قیمت', tabs + '<div class="tmap"><svg viewBox="0 0 ' + W + ' ' + H + '" style="direction:ltr" role="img" aria-label="نقشهٔ بازار">' + svg + '</svg></div>' + scale +
      '<p class="note">' + num(L.length) + ' سهم در ' + num(groups.length) + ' صنعت. هر خانه به صفحهٔ همان نماد می‌رود.</p>');
  }

  /* ================= market tape reading ================= */
  var TAPE = [
    { k: 'pwUp', t: 'قوی‌ترین خریدار حقیقی امروز', s: 'سرانهٔ حجم خرید حقیقی ÷ سرانهٔ حجم فروش حقیقی', f: function (r) { return r.td && r.v >= 1e10 && power(r) != null; }, v: power, dir: -1, col: COL.pw },
    { k: 'pwDn', t: 'ضعیف‌ترین خریدار حقیقی امروز', s: 'همان نسبت، از کمترین', f: function (r) { return r.td && r.v >= 1e10 && power(r) != null; }, v: power, dir: 1, col: COL.pw },
    { k: 'vol', t: 'حجم غیرعادی', s: 'ارزش معاملات امروز ÷ میانگین ۲۰ جلسه', f: function (r) { return r.v >= 1e10 && vr(r) >= 2; }, v: vr, dir: -1, col: COL.vr },
    { k: 'niIn', t: 'ورود حقیقی امروز', s: 'خالص خرید حقیقی ÷ حجم کل امروز', f: function (r) { return r.v >= 1e10 && r.ni > 0; }, v: function (r) { return r.ni; }, dir: -1, col: COL.ni },
    { k: 'niOut', t: 'خروج حقیقی امروز', s: 'خالص فروش حقیقی ÷ حجم کل امروز', f: function (r) { return r.v >= 1e10 && r.ni < 0; }, v: function (r) { return r.ni; }, dir: 1, col: COL.ni },
    { k: 'hi', t: 'عبور از سقف ۲۰ جلسه', s: 'آخرین قیمت بالاتر از بیشترین پایانی ۲۰ جلسهٔ قبل', f: function (r) { return r.td && r.hi20 > 0 && r.p > r.hi20; }, v: function (r) { return r.p / r.hi20 - 1; }, dir: -1, col: { h: 'بالای سقف', l: 1, f: function (r) { return b(pct(r.p / r.hi20 - 1, 1), 'good'); } } },
    { k: 'lo', t: 'شکست کف ۲۰ جلسه', s: 'آخرین قیمت پایین‌تر از کمترین پایانی ۲۰ جلسهٔ قبل', f: function (r) { return r.td && r.lo20 > 0 && r.p < r.lo20; }, v: function (r) { return r.p / r.lo20 - 1; }, dir: 1, col: { h: 'زیر کف', l: 1, f: function (r) { return b(pct(r.p / r.lo20 - 1, 1), 'crit'); } } },
    { k: 'bq', t: 'صف خرید نسبت به میانگین معاملات', s: 'ارزش صف ÷ میانگین ارزش ۲۰ جلسه', f: function (r) { return r.q === 1 && r.v20 > 0; }, v: function (r) { return r.qv / r.v20; }, dir: -1, col: { h: 'صف ÷ میانگین', l: 1, f: function (r) { return b(fa((r.qv / r.v20).toFixed(2)).replace('.', '٫') + '×', 'good'); } } },
    { k: 'sq', t: 'صف فروش نسبت به میانگین معاملات', s: 'ارزش صف ÷ میانگین ارزش ۲۰ جلسه', f: function (r) { return r.q === -1 && r.v20 > 0; }, v: function (r) { return r.qv / r.v20; }, dir: -1, col: { h: 'صف ÷ میانگین', l: 1, f: function (r) { return b(fa((r.qv / r.v20).toFixed(2)).replace('.', '٫') + '×', 'crit'); } } },
    { k: 'div', t: 'خرید حقیقی در سهم منفی', s: 'قیمت بیش از ۲٪ پایین و خالص خرید حقیقی بیش از ۱۰٪ حجم', f: function (r) { return r.v >= 1e10 && r.c < -0.02 && r.ni > 0.1; }, v: function (r) { return r.ni; }, dir: -1, col: COL.ni }
  ];
  function tapeList(T) {
    var L = A.rows.filter(T.f).sort(function (a, c) { return T.dir * (T.v(c) - T.v(a)) * -1; });
    var lim = S.tl[T.k] ? L.length : 8;
    var h = '<div class="scroll"><table class="rows"><thead><tr><th>نماد</th><th class="l">' + T.col.h + '</th><th class="l">تغییر امروز</th></tr></thead><tbody>' + L.slice(0, lim).map(function (r) { return '<tr><td>' + link(r) + '</td><td class="l">' + T.col.f(r) + '</td><td class="l">' + COL.c.f(r) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    if (!L.length) h = fail('امروز نمادی در این فهرست نیست.');
    if (L.length > 8) h += '<button class="more" data-tl="' + T.k + '">' + (S.tl[T.k] ? 'نمایش کمتر' : 'نمایش همه (' + num(L.length) + ')') + '</button>';
    return card('span6', T.t, T.s, h);
  }
  function tape() {
    el.innerHTML = '<div class="pagehd span12"><h1>تابلوخوانی بازار</h1><span class="sub">' + asOf() + ' · فقط نمادهایی که امروز دست‌کم ۱ میلیارد تومان معامله شدند</span></div>' + TAPE.map(tapeList).join('') +
      '<p class="note span12">تعداد و حجم خرید و فروش حقیقی امروز عدد منتشرشدهٔ TSETMC در طول جلسه است. «قدرت خریدار» اینجا با حجم حساب می‌شود، چون TSETMC ارزش ریالی حقیقی را فقط پس از تسویهٔ جلسه منتشر می‌کند؛ نسبت حجمی و ریالی در یک روز فقط به اختلاف میانگین قیمت خرید و فروش وابسته است. برای هر نماد، صفحهٔ نماد دفتر سفارش و معاملات حقیقی را همین حالا از TSETMC می‌خواند.</p>';
  }

  /* ================= ready filters ================= */
  var FILTERS = [
    ['bq', 'صف خرید', 'بهترین سفارش خرید روی سقف مجاز قیمت و فروشنده‌ای در دفتر نیست', function (r) { return r.q === 1; }],
    ['sq', 'صف فروش', 'بهترین سفارش فروش روی کف مجاز قیمت و خریداری در دفتر نیست', function (r) { return r.q === -1; }],
    ['up20', 'بالای میانگین ۲۰ و ۵۰ جلسه', 'آخرین قیمت بالاتر از میانگین پایانی ۲۰ و ۵۰ جلسهٔ قبل', function (r) { return r.a20 === 1 && r.a50 === 1; }],
    ['dn20', 'زیر میانگین ۲۰ و ۵۰ جلسه', 'آخرین قیمت پایین‌تر از هر دو میانگین', function (r) { return r.a20 === 0 && r.a50 === 0; }],
    ['vol2', 'حجم بیش از ۲ برابر', 'ارزش معاملات امروز دست‌کم ۲ برابر میانگین ۲۰ جلسه', function (r) { var x = vr(r); return x != null && x >= 2; }],
    ['hi20', 'عبور از سقف ۲۰ جلسه', 'آخرین قیمت بالاتر از بیشترین پایانی ۲۰ جلسهٔ قبل', function (r) { return r.td && r.hi20 > 0 && r.p > r.hi20; }],
    ['lo20', 'شکست کف ۲۰ جلسه', 'آخرین قیمت پایین‌تر از کمترین پایانی ۲۰ جلسهٔ قبل', function (r) { return r.td && r.lo20 > 0 && r.p < r.lo20; }],
    ['niIn', 'ورود حقیقی بیش از ۲۰٪', 'خالص خرید حقیقی امروز دست‌کم ۲۰٪ حجم کل', function (r) { return r.ni != null && r.ni >= 0.2; }],
    ['niOut', 'خروج حقیقی بیش از ۲۰٪', 'خالص فروش حقیقی امروز دست‌کم ۲۰٪ حجم کل', function (r) { return r.ni != null && r.ni <= -0.2; }],
    ['pw2', 'قدرت خریدار حقیقی بیش از ۲', 'سرانهٔ حجم خرید حقیقی امروز دست‌کم ۲ برابر سرانهٔ فروش، با ۲۰ خریدار و ۲۰ فروشندهٔ حقیقی یا بیشتر', function (r) { var x = power(r); return x != null && x >= 2; }],
    ['pwS', 'قدرت خریدار جلسهٔ تسویه‌شده بیش از ۱٫۵', 'سرانهٔ ریالی خرید به فروش حقیقی در آخرین جلسهٔ پایان‌یافته', function (r) { return r.pw != null && r.pw >= 1.5; }],
    ['m20', 'رشد ماهانه بیش از ۲۰٪', 'تغییر ۲۰ جلسه با تعدیل افزایش سرمایه و سود نقدی', function (r) { return r.m1 != null && r.m1 >= 0.2; }],
    ['m20d', 'افت ماهانه بیش از ۲۰٪', 'تغییر ۲۰ جلسه کمتر از منفی ۲۰٪', function (r) { return r.m1 != null && r.m1 <= -0.2; }],
    ['nearUp', 'نزدیک سقف مجاز بدون صف', 'آخرین قیمت در ۱٪ زیر سقف مجاز روز و صف خرید نیست', function (r) { return r.td && r.up > 0 && r.p >= r.up * 0.99 && r.q !== 1; }],
    ['big', 'ارزش بازار بالای ۱۰۰ همت', 'تعداد سهام × آخرین قیمت', function (r) { return r.mcap >= 1e15; }]
  ];
  var LIQ = [[0, 'بدون شرط'], [1e10, 'میانگین روزانه ≥ ۱ میلیارد ت'], [1e11, '≥ ۱۰ میلیارد ت'], [1e12, '≥ ۱۰۰ میلیارد ت']];
  function filterRows() {
    var on = FILTERS.filter(function (F) { return S.f[F[0]]; });
    var L = A.rows.filter(function (r) { if (S.liq && !(r.v20 >= S.liq)) return false; for (var i = 0; i < on.length; i++) if (!on[i][3](r)) return false; return true; });
    var k = S.sort, key = k === 'vr' ? vr : k === 'pwT' ? power : function (r) { return r[k]; };
    L.sort(function (a, c) { var x = key(a), y = key(c); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return S.dir * (x - y); });
    return { on: on, L: L };
  }
  function filters() {
    var base = A.rows.filter(function (r) { return !S.liq || r.v20 >= S.liq; });
    var chips = FILTERS.map(function (F) { var n = base.filter(F[3]).length; return '<button class="chip' + (S.f[F[0]] ? ' on' : '') + '" data-flt="' + F[0] + '" title="' + esc(F[2]) + '">' + F[1] + ' <span class="dim">' + num(n) + '</span></button>'; }).join('');
    var liq = '<select id="fliq">' + LIQ.map(function (x) { return '<option value="' + x[0] + '"' + (S.liq === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>';
    var o = filterRows(), defs = o.on.length ? '<ul class="notes">' + o.on.map(function (F) { return '<li><b>' + F[1] + ':</b> ' + F[2] + '</li>'; }).join('') + '</ul>' : '<p class="note">یک یا چند فیلتر را انتخاب کنید؛ نمادهایی نشان داده می‌شوند که همهٔ شرط‌های انتخاب‌شده را با هم دارند. عدد کنار هر فیلتر تعداد نمادهای آن به‌تنهایی است.</p>';
    var res = o.on.length ? '<div class="counts"><span>' + num(o.L.length) + ' نماد</span></div>' + tbl([COL.sym, COL.p, COL.c, COL.v, COL.vr, COL.ni, COL.pw, COL.m1], o.L.slice(0, 200), 1) : '';
    el.innerHTML = card('span12', 'فیلترهای آماده', asOf(), '<div class="tools"><label class="lbl">نقدشوندگی ' + liq + '</label>' + (o.on.length ? '<button class="more" data-act="fclear">پاک کردن فیلترها</button>' : '') + '</div><div class="chips">' + chips + '</div>' + defs + res);
  }

  /* ================= ranking: this platform's own formula ================= */
  var RANK = [
    ['m1', 'بازده یک ماه', 25, function (r) { return r.m1; }, 'تغییر ۲۰ جلسه با تعدیل افزایش سرمایه و سود نقدی'],
    ['tr', 'روند', 15, function (r) { return r.a20 == null || r.a50 == null ? null : (r.a20 + r.a50) / 2; }, 'بالای میانگین ۲۰ جلسه و بالای میانگین ۵۰ جلسه، هر کدام نیمی از امتیاز'],
    ['liq', 'نقدشوندگی', 15, function (r) { return r.v20; }, 'میانگین ارزش معاملات ۲۰ جلسهٔ قبل'],
    ['ni', 'ورود حقیقی امروز', 15, function (r) { return r.ni; }, 'خالص خرید حقیقی ÷ حجم کل امروز'],
    ['pw', 'قدرت خریدار حقیقی (آخرین جلسه)', 15, function (r) { return r.pw; }, 'سرانهٔ خرید ÷ سرانهٔ فروش حقیقی، ارقام ریالی آخرین جلسهٔ پایان‌یافته'],
    ['vr', 'حجم نسبی امروز', 15, vr, 'ارزش معاملات امروز ÷ میانگین ۲۰ جلسه']
  ];
  var RKL = null;        // the ranked list as last drawn, for the Excel file
  function ranking() {
    var U = A.rows.filter(function (r) { return r.td && r.v20 >= 1e10; });
    var pr = {};
    RANK.forEach(function (C) {
      if (C[0] === 'tr') return;
      var vals = U.map(C[3]).filter(function (x) { return x != null && isFinite(x); }).sort(function (a, c) { return a - c; });
      pr[C[0]] = function (x) { if (x == null || !isFinite(x) || !vals.length) return null; var lo = 0, hi = vals.length; while (lo < hi) { var m = (lo + hi) >> 1; if (vals[m] < x) lo = m + 1; else hi = m; } var lo2 = lo; hi = vals.length; while (lo2 < hi) { var m2 = (lo2 + hi) >> 1; if (vals[m2] <= x) lo2 = m2 + 1; else hi = m2; } return ((lo + lo2) / 2) / vals.length * 100; };
    });
    var L = U.map(function (r) {
      var sc = {}, w = 0, t = 0;
      RANK.forEach(function (C) { var x = C[3](r), s = C[0] === 'tr' ? (x == null ? null : x * 100) : pr[C[0]](x); sc[C[0]] = s; if (s != null) { w += C[2]; t += C[2] * s; } });
      return { r: r, sc: sc, score: w >= 60 ? t / w : null, part: w < 100 };
    }).filter(function (o) { return o.score != null && (!S.rk || o.r.ind === S.rk); }).sort(function (a, c) { return c.score - a.score; });
    RKL = L;
    var inds = '<select id="rind"><option value="">همهٔ صنعت‌ها</option>' + A.inds.map(function (x) { return '<option' + (x === S.rk ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
    var formula = '<div class="formula"><p>امتیاز هر نماد از ۰ تا ۱۰۰ است: میانگین وزنی شش جزء. هر جزء رتبهٔ صدکی نماد در میان همهٔ سهم‌های امروز است (۱۰۰ یعنی بهترین)، جز «روند» که مستقیم ۰، ۵۰ یا ۱۰۰ است. اگر جزئی برای نمادی منتشر نشده باشد، وزنش میان بقیه پخش می‌شود و نماد با علامت * مشخص است؛ نمادی که کمتر از ۶۰٪ وزن را دارد رتبه نمی‌گیرد.</p><ul class="notes">' +
      RANK.map(function (C) { return '<li><b>' + C[1] + ' (' + num(C[2]) + '٪):</b> ' + C[4] + '</li>'; }).join('') + '</ul><p class="note">جامعه: ' + num(U.length) + ' سهم که امروز معامله شدند و میانگین معاملات ۲۰ جلسه‌شان دست‌کم ۱ میلیارد تومان است. این رتبه‌بندی وضعیت امروز را توصیف می‌کند؛ پیش‌بینی بازده نیست. فرمول رتبه‌بندی فیبو منتشر نشده است و این فرمول خود این سامانه است.</p></div>';
    var cols = [{ h: '#', f: function (o, i) { return b(num(i + 1)); } }, { h: 'نماد', f: function (o) { return o.part ? link(o.r).replace('</span><span class="sn">', ' <span class="dim">*</span></span><span class="sn">') : link(o.r); } },
      { h: 'امتیاز', l: 1, f: function (o) { return '<b class="num">' + fa(o.score.toFixed(1)).replace('.', '٫') + '</b>'; } }]
      .concat(RANK.map(function (C) { return { h: C[1], l: 1, f: function (o) { var s = o.sc[C[0]]; return s == null ? '<span class="dim">—</span>' : '<span class="num sc" style="--s:' + s.toFixed(0) + '">' + fa(s.toFixed(0)) + '</span>'; } }; }))
      .concat([COL.c].map(function (c) { return { h: c.h, l: 1, f: function (o) { return c.f(o.r); } }; }));
    var h = tbl(cols, L.slice(0, S.rlim));
    if (L.length > S.rlim) h += '<button class="more" data-act="rmore">نمایش ۵۰ نماد دیگر از ' + num(L.length) + '</button>';
    el.innerHTML = card('span12', 'رتبه‌بندی نمادها', asOf(), formula) + card('span12', 'جدول رتبه‌بندی', '<label class="lbl">' + inds + '</label>', h);
  }

  /* ================= symbol page: read live from TSETMC ================= */
  var SY = { ins: null, d: {}, err: {}, day: null, ct: null, tr: null };
  function jd(g) { try { return new Date(g).toLocaleDateString('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return ''; } }
  function ymdJ(n) { var s = String(n); return jd(s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) + 'T12:00:00'); }
  function hms(h) { h = Number(h) || 0; var s = String(h).padStart(6, '0'); return fa(s.slice(0, 2) + ':' + s.slice(2, 4) + ':' + s.slice(4, 6)); }
  function symLoad(ins, part) {
    var P = {
      cp: ['ClosingPrice/GetClosingPriceInfo/' + ins, 'closingPriceInfo'], bl: ['BestLimits/' + ins, 'bestLimits'], ct: ['ClientType/GetClientType/' + ins + '/1/0', 'clientType'],
      ii: ['Instrument/GetInstrumentInfo/' + ins, 'instrumentInfo'], sh: ['Shareholder/GetInstrumentShareHolderLast/' + ins, 'shareHolder'], cd: ['Codal/GetPreparedDataByInsCode/10/' + ins, 'preparedData']
    };
    var keys = part || Object.keys(P);
    return Promise.all(keys.map(function (k) {
      return tse(P[k][0]).then(function (j) { if (SY.ins !== ins) return; SY.d[k] = j[P[k][1]]; delete SY.err[k]; }).catch(function () { if (SY.ins === ins) SY.err[k] = 1; });
    }));
  }
  function symSearch() {
    var top = A.rows.filter(function (r) { return r.td; }).sort(function (a, c) { return c.v - a.v; }).slice(0, 24);
    el.innerHTML = card('span12', 'نماد و سهامداران', 'دفتر سفارش، معاملات حقیقی و حقوقی، سهامداران عمده و اطلاعیه‌های کدال هر نماد',
      '<div class="tools"><input id="sq" list="symlist" type="search" placeholder="نماد را بنویسید" autocomplete="off"><button class="btn" data-act="sgo">نمایش</button></div><h3 class="grp">پرمعامله‌ترین‌های امروز</h3><div class="chips">' +
      top.map(function (r) { return '<a class="chip" href="#/sym/' + esc(r.ins) + '">' + esc(r.s) + '</a>'; }).join('') + '</div>') + datalist();
  }
  function sym(ins) {
    if (!ins) return symSearch();
    if (SY.ins !== ins) { SY = { ins: ins, d: {}, err: {}, day: null, ct: null, tr: null }; el.innerHTML = boot('در حال خواندن نماد از TSETMC…'); symLoad(ins).then(function () { if (SY.ins === ins && R[0] === 'sym') { symDraw(); symDaily(ins); } }); return; }
    symDraw();
  }
  function symDaily(ins) {
    tse('ClosingPrice/GetClosingPriceDailyList/' + ins + '/0', 40000).then(function (j) { if (SY.ins !== ins) return; SY.day = (j.closingPriceDaily || []).filter(function (x) { return x.pClosing > 0; }).sort(function (a, c) { return a.dEven - c.dEven; }); })
      .catch(function () { SY.day = []; }).then(function () { if (SY.ins === ins && R[0] === 'sym') { var c = document.getElementById('sday'); if (c) c.outerHTML = symDayCard(); } });
  }
  function symDayCard() {
    var D = SY.day;
    if (!D) return card('span12', 'قیمت پایانی روزانه', 'یک سال', boot(), 'sday');
    if (!D.length) return card('span12', 'قیمت پایانی روزانه', '', fail('سابقهٔ روزانه از TSETMC نرسید.'), 'sday');
    // adjusted for capital increases and cash dividends: where a session's reference price (priceYesterday) differs from the
    // previous session's closing price, every earlier price is scaled by that ratio, so the line shows the holder's return
    var adj = new Array(D.length), f = 1; adj[D.length - 1] = D[D.length - 1].pClosing;
    for (var i = D.length - 1; i > 0; i--) { var py = D[i].priceYesterday, pc = D[i - 1].pClosing; if (py > 0 && pc > 0 && py !== pc) f *= py / pc; adj[i - 1] = pc * f; }
    D.forEach(function (x, k) { x.adj = adj[k]; });
    var L = D.slice(-250), W = Math.max(320, Math.min(1250, (el.clientWidth || 900) - 34)), H = 230, VH = 46, lo = Infinity, hi = -Infinity, vmax = 0;
    L.forEach(function (x) { lo = Math.min(lo, x.adj); hi = Math.max(hi, x.adj); vmax = Math.max(vmax, x.qTotTran5J || 0); });
    var pad = (hi - lo) * 0.06 || 1, X = function (i) { return 4 + i / (L.length - 1 || 1) * (W - 70); }, Y = function (v) { return 8 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (H - VH - 24); };
    var line = L.map(function (x, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x.adj).toFixed(1); }).join(''), s = '';
    for (var g = 0; g <= 3; g++) { var v = lo - pad + (hi - lo + 2 * pad) * g / 3; s += '<line x1="4" x2="' + (W - 66) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="var(--line)"/><text x="' + (W - 60) + '" y="' + (Y(v) + 4).toFixed(1) + '" fill="var(--dim)" font-size="11">' + num(Math.round(v)) + '</text>'; }
    L.forEach(function (x, i) { var hgt = vmax ? (x.qTotTran5J || 0) / vmax * VH : 0; s += '<rect x="' + (X(i) - 1).toFixed(1) + '" y="' + (H - 18 - hgt).toFixed(1) + '" width="2" height="' + hgt.toFixed(1) + '" fill="' + (x.pClosing >= x.priceYesterday ? 'rgba(47,208,138,.45)' : 'rgba(255,90,95,.45)') + '"/>'; });
    [0, Math.floor(L.length / 2), L.length - 1].forEach(function (i, n) { s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 3) + '" fill="var(--dim)" font-size="11" text-anchor="' + (n === 0 ? 'start' : n === 2 ? 'end' : 'middle') + '">' + ymdJ(L[i].dEven) + '</text>'; });
    s += '<path d="' + line + '" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>';
    var f0 = L[0].adj, e = L[L.length - 1].adj;
    return card('span12 chart', 'قیمت پایانی روزانه', num(L.length) + ' جلسهٔ اخیر · تغییر ' + b(pct(e / f0 - 1, 1), tone(e / f0 - 1)) + ' · ستون‌ها: حجم', '<svg viewBox="0 0 ' + W + ' ' + H + '" style="height:auto;aspect-ratio:' + W + ' / ' + H + '">' + s + '</svg><p class="note">قیمت پایانی هر جلسه از TSETMC، تعدیل‌شده با افزایش سرمایه و سود نقدی: هر جا قیمت مرجع یک جلسه با پایانی جلسهٔ قبل فرق دارد، قیمت‌های پیش از آن به همان نسبت تعدیل شده‌اند؛ نمودار شمعی و اندیکاتورها در بخش تحلیل تکنیکال می‌آیند.</p>', 'sday');
  }
  function symDraw() {
    var d = SY.d, cp = d.cp || {}, ii = d.ii || {}, r = A.by[SY.ins] || {}, st = cp.instrumentState || {}, inst = ii;
    var name = r.s || (ii.lVal18AFC || ''), full = r.n || ii.lVal30 || '';
    var p = cp.pDrCotVal, y = cp.priceYesterday, cl = cp.pClosing, th = ii.staticThreshold || {};
    var head = '<div class="symhd"><div><h1>' + esc(name) + '</h1><div class="muted">' + esc(full) + (r.ind ? ' · ' + esc(r.ind) : '') + (st.cEtavalTitle ? ' · <span class="' + (/مجاز/.test(st.cEtavalTitle) && !/متوقف/.test(st.cEtavalTitle) ? 'good' : 'crit') + '">' + esc(st.cEtavalTitle) + '</span>' : '') + '</div></div>' +
      '<div class="symp">' + (p > 0 ? '<div class="v">' + b(num(p)) + ' <span class="' + tone(p - y) + '">' + b(pct(p / y - 1)) + '</span></div><div class="muted">پایانی ' + b(num(cl)) + ' <span class="' + tone(cl - y) + '">' + b(pct(cl / y - 1)) + '</span> · ساعت ' + hms(cp.hEven) + '</div>' : (SY.err.cp ? '<div class="muted">قیمت از TSETMC نرسید</div>' : '')) + '</div>' +
      '<button class="btn ghost" data-act="srefresh">تازه‌سازی</button></div>';
    var stats = cp.pDrCotVal > 0 ? '<div class="stats">' + [
      ['بازهٔ امروز', b(num(cp.priceMin)) + ' تا ' + b(num(cp.priceMax))], ['اولین قیمت', b(num(cp.priceFirst))], ['قیمت دیروز', b(num(y))],
      ['بازهٔ مجاز', th.psGelStaMin ? b(num(th.psGelStaMin)) + ' تا ' + b(num(th.psGelStaMax)) : '—'], ['تعداد معاملات', b(num(cp.zTotTran))], ['حجم', b(cnt(cp.qTotTran5J))], ['ارزش', b(toman(cp.qTotCap))]
    ].map(function (x) { return '<div class="stat"><div class="t">' + x[0] + '</div><div class="v sm">' + x[1] + '</div></div>'; }).join('') + '</div>' : '';
    // order book
    var bl = (d.bl || []).slice().sort(function (a, c) { return a.number - c.number; }), book;
    if (bl.length) {
      var mx = Math.max.apply(null, bl.map(function (x) { return Math.max(x.qTitMeDem || 0, x.qTitMeOf || 0); })) || 1;
      book = '<div class="scroll"><table class="rows book"><thead><tr><th>تعداد</th><th>حجم خرید</th><th>قیمت خرید</th><th class="l">قیمت فروش</th><th class="l">حجم فروش</th><th class="l">تعداد</th></tr></thead><tbody>' +
        bl.map(function (x) { return '<tr><td>' + b(num(x.zOrdMeDem)) + '</td><td class="bk"><i class="bb" style="width:' + ((x.qTitMeDem || 0) / mx * 100).toFixed(0) + '%"></i>' + b(num(x.qTitMeDem)) + '</td><td class="good">' + b(num(x.pMeDem)) + '</td><td class="l crit">' + b(num(x.pMeOf)) + '</td><td class="l bk"><i class="sb" style="width:' + ((x.qTitMeOf || 0) / mx * 100).toFixed(0) + '%"></i>' + b(num(x.qTitMeOf)) + '</td><td class="l">' + b(num(x.zOrdMeOf)) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    } else book = fail(SY.err.bl ? 'دفتر سفارش از TSETMC نرسید.' : 'دفتر سفارش خالی است.');
    // individual and institutional
    var ct = d.ct, ctH;
    if (ct && (ct.buy_I_Volume + ct.buy_N_Volume) > 0) {
      var tv = ct.buy_I_Volume + ct.buy_N_Volume, pcB = ct.buy_CountI > 0 ? ct.buy_I_Volume / ct.buy_CountI : null, pcS = ct.sell_CountI > 0 ? ct.sell_I_Volume / ct.sell_CountI : null;
      var row = function (t, bv, bc, sv, sc) { return '<tr><td>' + t + '</td><td class="l">' + b(cnt(bv)) + ' <span class="dim">' + b(pct(bv / tv, 0, false)) + '</span></td><td class="l">' + b(num(bc)) + '</td><td class="l">' + b(cnt(sv)) + ' <span class="dim">' + b(pct(sv / tv, 0, false)) + '</span></td><td class="l">' + b(num(sc)) + '</td></tr>'; };
      ctH = '<div class="scroll"><table class="rows"><thead><tr><th></th><th class="l">حجم خرید</th><th class="l">خریدار</th><th class="l">حجم فروش</th><th class="l">فروشنده</th></tr></thead><tbody>' +
        row('حقیقی', ct.buy_I_Volume, ct.buy_CountI, ct.sell_I_Volume, ct.sell_CountI) + row('حقوقی', ct.buy_N_Volume, ct.buy_CountN, ct.sell_N_Volume, ct.sell_CountN) + '</tbody></table></div>' +
        '<div class="stats" style="margin-top:10px">' + [
          ['خالص حقیقی', b(scnt(ct.buy_I_Volume - ct.sell_I_Volume)) + ' سهم', tone(ct.buy_I_Volume - ct.sell_I_Volume)],
          ['سرانهٔ خرید حقیقی', pcB ? b(cnt(pcB)) + ' سهم' : '—', ''], ['سرانهٔ فروش حقیقی', pcS ? b(cnt(pcS)) + ' سهم' : '—', ''],
          ['قدرت خریدار حقیقی', pcB && pcS ? b(fa((pcB / pcS).toFixed(2)).replace('.', '٫')) : '—', pcB && pcS ? (pcB >= pcS ? 'good' : 'crit') : '']
        ].map(function (x) { return '<div class="stat"><div class="t">' + x[0] + '</div><div class="v sm ' + x[2] + '">' + x[1] + '</div></div>'; }).join('') + '</div>' +
        '<p class="note">حجم و تعداد امروز تا همین لحظه. قدرت خریدار = سرانهٔ حجم خرید ÷ سرانهٔ حجم فروش حقیقی.</p>';
    } else ctH = fail(SY.err.ct ? 'معاملات حقیقی و حقوقی از TSETMC نرسید.' : 'امروز معامله‌ای ثبت نشده است.');
    // key figures
    var eps = ii.eps || {}, e = Number(eps.estimatedEPS), pe = e > 0 && (p || cl) > 0 ? (p || cl) / e : null;
    var kf = d.ii ? '<div class="stats">' + [
      ['EPS پیش‌بینی شرکت', isFinite(e) && eps.estimatedEPS != null ? b(num(e)) + ' ریال' : '—'], ['P/E', pe ? b(fa(pe.toFixed(1)).replace('.', '٫')) : '—'], ['P/E گروه', eps.sectorPE ? b(fa(Number(eps.sectorPE).toFixed(1)).replace('.', '٫')) : '—'],
      ['تعداد سهام', inst.zTitad ? b(cnt(inst.zTitad)) : '—'], ['حجم مبنا', inst.baseVol ? b(cnt(inst.baseVol)) : '—'], ['سهام شناور', inst.kAjCapValCpsIdx ? b(fa(String(inst.kAjCapValCpsIdx))) + '٪' : '—'], ['ارزش بازار', r.mcap ? b(toman(r.mcap)) : '—'], ['بازار', esc(inst.flowTitle || r.mk || '—')]
    ].map(function (x) { return '<div class="stat"><div class="t">' + x[0] + '</div><div class="v sm">' + x[1] + '</div></div>'; }).join('') + '</div><p class="note">EPS همان رقم پیش‌بینی شرکت است که TSETMC منتشر می‌کند؛ P/E = آخرین قیمت ÷ همین EPS.</p>' : fail(SY.err.ii ? 'مشخصات نماد از TSETMC نرسید.' : '');
    // shareholders
    var sh = d.sh || [], shH = sh.length ? tbl([
      { h: 'سهامدار', f: function (x) { return '<span class="wrap">' + esc(x.shareHolderName) + '</span>'; } }, { h: 'تعداد سهم', l: 1, f: function (x) { return b(cnt(x.numberOfShares)); } },
      { h: 'درصد', l: 1, f: function (x) { return b(fa(Number(x.perOfShares).toFixed(2)).replace('.', '٫') + '٪'); } },
      { h: 'تغییر', l: 1, f: function (x) { return x.changeAmount ? b(scnt(x.changeAmount), x.changeAmount > 0 ? 'good' : 'crit') : '<span class="dim">—</span>'; } }
    ], sh.slice().sort(function (a, c) { return c.perOfShares - a.perOfShares; })) + '<p class="note">سهامداران بالای ۱٪ به آخرین گزارش TSETMC.</p>' : fail(SY.err.sh ? 'فهرست سهامداران از TSETMC نرسید.' : 'سهامدار عمده‌ای گزارش نشده است.');
    // Codal letters
    var cd = d.cd || [], cdH = cd.length ? '<ul class="letters">' + cd.map(function (x) {
      var u = typeof x.url === 'string' && /^\/[A-Za-z]/.test(x.url) ? 'https://www.codal.ir' + x.url : null;
      return '<li><span class="dim num">' + esc(jd(x.publishDateTime_Gregorian || x.sentDateTime_Gregorian)) + '</span> ' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(x.title) + '</a>' : esc(x.title)) + '</li>';
    }).join('') + '</ul><p class="note">فهرست اطلاعیه‌ها از TSETMC؛ متن هر اطلاعیه در کدال باز می‌شود.</p>' : fail(SY.err.cd ? 'اطلاعیه‌ها از TSETMC نرسید.' : 'اطلاعیه‌ای نیست.');
    // settled individual money, on demand
    var hist = SY.ct ? symCtHist() : '<button class="btn ghost" data-act="sct">نمایش پول حقیقی ۲۰ جلسهٔ اخیر</button>';
    var trades = SY.tr ? symTrades() : '<button class="btn ghost" data-act="str">نمایش معاملات امروز</button>';
    el.innerHTML = '<section class="card span12">' + head + stats + '</section>' +
      card('span6', 'دفتر سفارش', 'پنج ردیف اول', book) + card('span6', 'حقیقی و حقوقی امروز', '', ctH) +
      card('span12', 'مشخصات نماد', '', kf) + (SY.day ? symDayCard() : card('span12', 'قیمت پایانی روزانه', 'یک سال', boot(), 'sday')) +
      card('span6', 'پول حقیقی جلسه‌های تسویه‌شده', 'ارقام قطعی ریالی', hist, 'sct') + card('span6', 'معاملات امروز', '', trades, 'str') +
      card('span6', 'سهامداران عمده', '', shH) + card('span6', 'اطلاعیه‌های کدال', 'ده اطلاعیهٔ آخر', cdH) +
      '<p class="note span12">همهٔ ارقام این صفحه همین حالا از TSETMC (cdn.tsetmc.com) خوانده شده است.</p>';
    if (timer) clearInterval(timer);
    timer = setInterval(function () { if (R[0] !== 'sym' || document.hidden) return; var ins = SY.ins; symLoad(ins, ['cp', 'bl', 'ct']).then(function () { if (SY.ins === ins && R[0] === 'sym' && !document.activeElement.closest('input')) symDraw(); }); }, 30000);
  }
  function symCtHist() {
    var L = (SY.ct || []).filter(function (x) { return x.buy_I_Value != null; }).sort(function (a, c) { return c.recDate - a.recDate; }).slice(0, 20);
    if (!L.length) return fail('سابقه از TSETMC نرسید.');
    return tbl([
      { h: 'جلسه', f: function (x) { return '<span class="num">' + esc(ymdJ(x.recDate)) + '</span>'; } },
      { h: 'خالص حقیقی', l: 1, f: function (x) { var n = x.buy_I_Value - x.sell_I_Value; return b(toman(n, true), tone(n)); } },
      { h: 'سرانهٔ خرید', l: 1, f: function (x) { return x.buy_I_Count > 0 ? b(toman(x.buy_I_Value / x.buy_I_Count)) : '—'; } },
      { h: 'قدرت خریدار', l: 1, f: function (x) { var q = x.buy_I_Count > 0 && x.sell_I_Count > 0 && x.sell_I_Value > 0 ? (x.buy_I_Value / x.buy_I_Count) / (x.sell_I_Value / x.sell_I_Count) : null; return q == null ? '—' : b(fa(q.toFixed(2)).replace('.', '٫'), q >= 1 ? 'good' : 'crit'); } }
    ], L);
  }
  function symTrades() {
    var T = (SY.tr || []).filter(function (x) { return !x.canceled; });
    if (!T.length) return fail('امروز معامله‌ای نیست یا از TSETMC نرسید.');
    var big = T.slice().sort(function (a, c) { return c.qTitTran * c.pTran - a.qTitTran * a.pTran; }).slice(0, 10);
    var last = T.slice().sort(function (a, c) { return c.nTran - a.nTran; }).slice(0, 15);
    var cols = [{ h: 'ساعت', f: function (x) { return '<span class="num">' + hms(x.hEven) + '</span>'; } }, { h: 'حجم', l: 1, f: function (x) { return b(num(x.qTitTran)); } }, { h: 'قیمت', l: 1, f: function (x) { return b(num(x.pTran)); } }, { h: 'ارزش', l: 1, f: function (x) { return b(toman(x.qTitTran * x.pTran)); } }];
    return '<div class="counts"><span>' + num(T.length) + ' معامله</span></div><h3 class="grp">بزرگ‌ترین معاملات</h3>' + tbl(cols, big) + '<h3 class="grp">آخرین معاملات</h3>' + tbl(cols, last);
  }

  /* ================= router entry and events ================= */
  function render(route, target) {
    el = target; R = route; if (timer) { clearInterval(timer); timer = null; }
    if (!A) { el.innerHTML = boot(); all().then(function () { if (R === route) draw(); }).catch(function () { el.innerHTML = '<div class="boot"><p>فهرست نمادها خوانده نشد. اتصال را بررسی کنید.</p></div>'; }); return; }
    draw();
  }
  /* ---------- the pages that live in their own files ----------
   * When a page's script did not load or stopped with an error, the page is fetched once more (a fresh copy, past any cache);
   * if it still does not come up, the actual reason is shown, with a button to try again. */
  var PG = { ta: ['MarketTA', 'ta.js', 'تحلیل تکنیکال'], opt: ['MarketOptions', 'options.js', 'اختیار معامله'], fa: ['MarketFundamental', 'fundamental.js', 'تحلیل بنیادی'],
    funds: ['MarketFunds', 'funds.js', 'صندوق‌ها'], fc: ['MarketForecast', 'forecast.js', 'پیش‌بینی'], bond: ['MarketBonds', 'bonds.js', 'اوراق'], com: ['MarketCommodity', 'commodity.js', 'کالا و آتی'],
    relay: ['MarketRelay', 'relay.js', 'فرستادن داده'], fw: ['MarketFundWatch', 'fundwatch.js', 'پیگیری صندوق‌ها'], mf: ['AltisFlow', 'flow.js', 'جریان پول'] };
  var SERR = {}, RETRY = {};
  function scriptName(u) { return String(u || '').split('#')[0].split('?')[0].split('/').pop(); }
  window.addEventListener('error', function (e) {
    var t = e && e.target, f;
    if (t && t.tagName === 'SCRIPT') { f = scriptName(t.src); if (f) SERR[f] = 'فایل صفحه بارگیری نشد (اتصال یا حافظهٔ موقت)'; return; }
    f = scriptName(e && e.filename); if (f) SERR[f] = String((e && e.message) || 'خطای ناشناخته') + (e && e.lineno ? ' · خط ' + e.lineno : '');
  }, true);
  function page(k) {
    var p = PG[k], X = window[p[0]];
    if (X && X.render) { try { X.render(R, el, TAAPI); } catch (err) { el.innerHTML = fail('صفحهٔ ' + p[2] + ' هنگام نمایش خطا داد: ' + esc(String(err && err.message || err)) + ' <button class="btn sm" data-pg-retry="' + k + '">دوباره</button>'); } return; }
    if (RETRY[p[1]] === 2) { el.innerHTML = fail('صفحهٔ ' + p[2] + ' باز نشد' + (SERR[p[1]] ? ': ' + esc(SERR[p[1]]) : '.') + ' <button class="btn sm" data-pg-retry="' + k + '">دوباره بارگیری کن</button>'); return; }
    if (RETRY[p[1]] === 1) { el.innerHTML = boot(); return; }
    RETRY[p[1]] = 1; el.innerHTML = boot();
    var s = document.createElement('script'), route = R;
    s.src = p[1] + '?r=' + Date.now();
    s.onload = s.onerror = function () { RETRY[p[1]] = window[p[0]] ? 0 : 2; if (R === route) draw(); };
    document.head.appendChild(s);
  }
  function draw() {
    var k = R[0];
    if (k === 'watch') watch(); else if (k === 'map') map(); else if (k === 'tape') tape(); else if (k === 'filters') filters(); else if (k === 'rank') ranking(); else if (k === 'sym') sym(R[1]);
    else if (PG[k]) page(k);
    else el.innerHTML = fail('این بخش پیدا نشد.');
    if (k === 'watch') { timer = setInterval(function () { if (!document.hidden) livePrices(); }, 60000); }
  }
  // the file is rebuilt every five to ten minutes; the page reads it again every two minutes (app.js calls render again)
  setInterval(function () { if (!document.hidden && A && R[0] && R[0] !== 'sym' && R[0] !== 'ta' && R[0] !== 'opt' && R[0] !== 'funds' && R[0] !== 'com' && R[0] !== 'fa' && R[0] !== 'fc' && R[0] !== 'bond' && R[0] !== 'relay' && R[0] !== 'fw') reloadAll().then(function () { if (!document.activeElement.closest('input,select')) draw(); }); }, 120000);

  document.addEventListener('click', function (e) {
    var pg = e.target.closest && e.target.closest('[data-pg-retry]');
    if (pg) { var q = PG[pg.getAttribute('data-pg-retry')]; if (q) { RETRY[q[1]] = 0; delete SERR[q[1]]; draw(); } return; }
    if (!el || !el.contains(e.target)) return;
    var t;
    if ((t = e.target.closest('[data-sort]'))) { var k = t.getAttribute('data-sort'); if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = -1; } draw(); return; }
    if ((t = e.target.closest('[data-star]'))) { var id = t.getAttribute('data-star'), w = ls('watch', []), i = w.indexOf(id); if (i >= 0) w.splice(i, 1); else w.push(id); lsSet('watch', w); document.getElementById('wt').innerHTML = watchTable(); livePrices(); return; }
    if ((t = e.target.closest('[data-mine-k]'))) { S.mine = +t.getAttribute('data-mine-k'); S.lim = 60; draw(); return; }
    if ((t = e.target.closest('[data-map-k]'))) { S.map = t.getAttribute('data-map-k'); draw(); return; }
    if ((t = e.target.closest('[data-mk-k]'))) { S.mk = t.getAttribute('data-mk-k'); draw(); return; }
    if ((t = e.target.closest('[data-flt]'))) { var f = t.getAttribute('data-flt'); S.f[f] = !S.f[f]; draw(); return; }
    if ((t = e.target.closest('[data-tl]'))) { var q = t.getAttribute('data-tl'); S.tl[q] = !S.tl[q]; draw(); return; }
    if ((t = e.target.closest('[data-pfdel]'))) { var P = pfRows(); P.splice(+t.getAttribute('data-pfdel'), 1); lsSet('pf', P); document.getElementById('pf').innerHTML = pfBody(); return; }
    if (!(t = e.target.closest('[data-act]'))) return;
    var a = t.getAttribute('data-act');
    if (a === 'wmore') { S.lim += 60; document.getElementById('wt').innerHTML = watchTable(); }
    else if (a === 'rmore') { S.rlim += 50; draw(); }
    else if (a === 'fclear') { S.f = {}; draw(); }
    else if (a === 'pfadd') {
      var s = (document.getElementById('pfs').value || '').trim(), qty = Number(fa2en(document.getElementById('pfq').value)), cost = Number(fa2en(document.getElementById('pfc').value)), r = A.bySym[s];
      if (!r || !(qty > 0) || !(cost > 0)) { t.textContent = 'نماد، تعداد و قیمت را کامل بنویسید'; setTimeout(function () { t.textContent = 'افزودن'; }, 2500); return; }
      var P2 = pfRows(); P2.push({ ins: r.ins, s: r.s, qty: qty, cost: cost }); lsSet('pf', P2); document.getElementById('pf').innerHTML = pfBody(); livePrices();
    }
    else if (a === 'sgo') { var v = (document.getElementById('sq').value || '').trim(), rr = A.bySym[v] || A.rows.filter(function (x) { return x.s.indexOf(v) === 0 || x.n.indexOf(v) >= 0; })[0]; if (rr) location.hash = '#/sym/' + rr.ins; }
    else if (a === 'srefresh') { var ins = SY.ins; t.disabled = true; symLoad(ins).then(function () { if (SY.ins === ins) symDraw(); }); }
    else if (a === 'sct') { var i2 = SY.ins; t.textContent = 'در حال خواندن…'; tse('ClientType/GetClientTypeHistory/' + i2, 40000).then(function (j) { if (SY.ins === i2) SY.ct = j.clientType || []; }).catch(function () { SY.ct = []; }).then(function () { var c = document.getElementById('sct'); if (c && SY.ins === i2) c.outerHTML = card('span6', 'پول حقیقی جلسه‌های تسویه‌شده', 'ارقام قطعی ریالی', symCtHist(), 'sct'); }); }
    else if (a === 'str') { var i3 = SY.ins; t.textContent = 'در حال خواندن…'; tse('Trade/GetTrade/' + i3, 60000).then(function (j) { if (SY.ins === i3) SY.tr = j.trade || []; }).catch(function () { SY.tr = []; }).then(function () { var c = document.getElementById('str'); if (c && SY.ins === i3) c.outerHTML = card('span6', 'معاملات امروز', '', symTrades(), 'str'); }); }
  });
  function fa2en(s) { return String(s || '').replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }).replace(/[٬,\s]/g, ''); }
  document.addEventListener('input', function (e) {
    if (!el || !el.contains(e.target)) return;
    if (e.target.id === 'wq') { S.q = fa2en(e.target.value) === e.target.value ? e.target.value : e.target.value; S.lim = 60; document.getElementById('wt').innerHTML = watchTable(); }
  });
  document.addEventListener('change', function (e) {
    if (!el || !el.contains(e.target)) return;
    if (e.target.id === 'wind') { S.ind = e.target.value; S.lim = 60; document.getElementById('wt').innerHTML = watchTable(); }
    else if (e.target.id === 'fliq') { S.liq = Number(e.target.value); draw(); }
    else if (e.target.id === 'rind') { S.rk = e.target.value; S.rlim = 50; draw(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'sq') { var btn = el && el.querySelector('[data-act="sgo"]'); if (btn) btn.click(); } });

  /* ================= Excel of the pages in this file (button: market/export.js) =================
   * The rows are those of the page with its search, filters and order, but all of them, not only the ones shown so far. */
  var XC = {
    s: ['نماد', function (r) { return r.s; }], n: ['نام', function (r) { return r.n; }], ind: ['صنعت', function (r) { return r.ind; }], mk: ['بازار', function (r) { return r.mk; }],
    p: ['آخرین قیمت', function (r) { return live[r.ins] ? live[r.ins].p : r.p; }], c: ['تغییر امروز', function (r) { return live[r.ins] ? live[r.ins].c : r.td ? r.c : null; }, 'p'],
    v: ['ارزش معاملات (ریال)', function (r) { return r.td ? r.v : null; }], vol: ['حجم', function (r) { return r.td ? r.vol : null; }], tr: ['تعداد معامله', function (r) { return r.td ? r.tr : null; }], mcap: ['ارزش بازار (ریال)', function (r) { return r.mcap; }],
    m1: ['تغییر ماه', function (r) { return r.m1; }, 'p'], ni: ['خالص حقیقی امروز ÷ حجم', function (r) { return r.ni; }, 'p'], vr: ['حجم نسبی (برابر میانگین ۲۰ جلسه)', function (r) { return vr(r); }], pw: ['قدرت خریدار حقیقی', function (r) { return power(r); }]
  };
  function xcols(k) { return k.split(' ').map(function (x) { return XC[x]; }); }
  function xlSym(X) {
    var d = SY.d, cp = d.cp || {}, ii = d.ii || {}, th = ii.staticThreshold || {}, ct = d.ct, r = A.by[SY.ins] || {}, eps = ii.eps || {}, e = parseFloat(eps.estimatedEPS), pr = cp.pDrCotVal || cp.pClosing, R1 = 'ریال', S = [];
    if (!d.cp && !d.ii && !d.sh) return null;
    var y = cp.priceYesterday;
    S.push(X.kv('خلاصه', [['نماد', r.s || ii.lVal18AFC || ''], ['نام', r.n || ii.lVal30 || ''], ['صنعت', r.ind || ''], ['بازار', ii.flowTitle || r.mk || ''], ['وضعیت', (cp.instrumentState || {}).cEtavalTitle || ''],
      ['آخرین قیمت', X.n(cp.pDrCotVal), R1], ['تغییر آخرین', y > 0 && cp.pDrCotVal > 0 ? X.p(cp.pDrCotVal / y - 1) : null], ['قیمت پایانی', X.n(cp.pClosing), R1], ['تغییر پایانی', y > 0 && cp.pClosing > 0 ? X.p(cp.pClosing / y - 1) : null], ['قیمت دیروز', X.n(y), R1],
      ['اولین قیمت', X.n(cp.priceFirst), R1], ['کمترین', X.n(cp.priceMin), R1], ['بیشترین', X.n(cp.priceMax), R1], ['کف مجاز', X.n(th.psGelStaMin), R1], ['سقف مجاز', X.n(th.psGelStaMax), R1],
      ['تعداد معاملات', X.n(cp.zTotTran), 'معامله'], ['حجم', X.n(cp.qTotTran5J), 'سهم'], ['ارزش معاملات', X.n(cp.qTotCap), R1], ['ارزش بازار', X.n(r.mcap), R1], ['تعداد سهام', X.n(ii.zTitad), 'سهم'], ['حجم مبنا', X.n(ii.baseVol), 'سهم'],
      ['EPS پیش‌بینی شرکت', X.n(e), R1], ['P/E', e > 0 && pr > 0 ? pr / e : null], ['P/E گروه', X.n(parseFloat(eps.sectorPE))]]));
    if ((d.bl || []).length) S.push(X.sheet('دفتر سفارش', [['ردیف', function (x) { return x.number; }], ['تعداد خریدار', function (x) { return x.zOrdMeDem; }], ['حجم خرید', function (x) { return x.qTitMeDem; }], ['قیمت خرید', function (x) { return x.pMeDem; }], ['قیمت فروش', function (x) { return x.pMeOf; }], ['حجم فروش', function (x) { return x.qTitMeOf; }], ['تعداد فروشنده', function (x) { return x.zOrdMeOf; }]], d.bl.slice().sort(function (a, c) { return a.number - c.number; })));
    if (ct) S.push(['حقیقی و حقوقی', ['گروه', 'حجم خرید', 'تعداد خریدار', 'حجم فروش', 'تعداد فروشنده', 'سرانهٔ خرید', 'سرانهٔ فروش'],
      [['حقیقی', 'I'], ['حقوقی', 'N']].map(function (g) { var bv = ct['buy_' + g[1] + '_Volume'], bc = ct['buy_Count' + g[1]], sv = ct['sell_' + g[1] + '_Volume'], sc = ct['sell_Count' + g[1]]; return [g[0], X.n(bv), X.n(bc), X.n(sv), X.n(sc), bc > 0 ? bv / bc : null, sc > 0 ? sv / sc : null]; }), []]);
    if (SY.day && SY.day.length) S.push(X.sheet('قیمت روزانه', [['تاریخ', function (x) { return X.j(x.dEven); }], ['اولین', function (x) { return x.priceFirst; }], ['بیشترین', function (x) { return x.priceMax; }], ['کمترین', function (x) { return x.priceMin; }], ['پایانی', function (x) { return x.pClosing; }], ['پایانی تعدیل‌شده', function (x) { return x.adj; }], ['آخرین معامله', function (x) { return x.pDrCotVal; }], ['تعداد معامله', function (x) { return x.zTotTran; }], ['حجم', function (x) { return x.qTotTran5J; }], ['ارزش (ریال)', function (x) { return x.qTotCap; }]], SY.day.slice().reverse()));
    if (SY.ct && SY.ct.length) S.push(X.sheet('پول حقیقی', [['جلسه', function (x) { return X.j(x.recDate); }], ['خرید حقیقی (ریال)', function (x) { return x.buy_I_Value; }], ['فروش حقیقی (ریال)', function (x) { return x.sell_I_Value; }], ['خالص حقیقی (ریال)', function (x) { return x.buy_I_Value - x.sell_I_Value; }], ['تعداد خریدار', function (x) { return x.buy_I_Count; }], ['تعداد فروشنده', function (x) { return x.sell_I_Count; }]], SY.ct.filter(function (x) { return x.buy_I_Value != null; }).sort(function (a, c) { return c.recDate - a.recDate; })));
    if (SY.tr && SY.tr.length) S.push(X.sheet('معاملات امروز', [['ساعت', function (x) { var t = String(x.hEven || 0).padStart(6, '0'); return t.slice(0, 2) + ':' + t.slice(2, 4) + ':' + t.slice(4, 6); }], ['شماره', function (x) { return x.nTran; }], ['حجم', function (x) { return x.qTitTran; }], ['قیمت', function (x) { return x.pTran; }], ['ارزش (ریال)', function (x) { return x.qTitTran * x.pTran; }]], SY.tr.filter(function (x) { return !x.canceled; }).sort(function (a, c) { return a.nTran - c.nTran; })));
    if (d.sh) S.push(X.sheet('سهامداران عمده', [['سهامدار', function (x) { return x.shareHolderName; }], ['تعداد سهم', function (x) { return x.numberOfShares; }], ['درصد', function (x) { return X.n(+x.perOfShares) == null ? null : +x.perOfShares / 100; }, 'p'], ['تغییر (سهم)', function (x) { return x.changeAmount || null; }]], d.sh.slice().sort(function (a, c) { return c.perOfShares - a.perOfShares; })));
    if (d.cd) S.push(X.sheet('اطلاعیه‌های کدال', [['تاریخ', function (x) { return X.j(x.publishDateTime_Gregorian || x.sentDateTime_Gregorian); }], ['عنوان', function (x) { return X.link(x.title, typeof x.url === 'string' && /^\/[A-Za-z]/.test(x.url) ? 'https://www.codal.ir' + x.url : ''); }]], d.cd));
    return { name: 'symbol', sheets: S, info: [['نماد', r.s || ''], ['منبع', 'TSETMC، خوانده‌شده در همین دستگاه']].concat(Object.keys(SY.err).length ? [['نرسید', 'بخشی از داده‌های این نماد از TSETMC نرسید و در فایل نیست']] : []) };
  }
  function xl(R0) {
    var X = window.MKX, k = R0[0]; if (!X || !A) return null;
    var info = [['جلسه', A.asOf.jdate], ['ساعت داده', A.time || ''], ['منبع', 'TSETMC']], o = null;
    if (k === 'watch') {
      var mine = ls('watch', []), P = pfRows(), S1 = [];
      if (P.length) S1.push(X.sheet('پرتفوی من', [['نماد', function (x) { return x.s; }], ['نام', function (x) { return (A.by[x.ins] || {}).n || ''; }], ['تعداد', function (x) { return x.qty; }], ['میانگین خرید (ریال)', function (x) { return x.cost; }], ['قیمت روز', function (x) { return px(x); }], ['بهای خرید (ریال)', function (x) { return x.qty * x.cost; }], ['ارزش روز (ریال)', function (x) { return px(x) ? px(x) * x.qty : null; }], ['سود و زیان (ریال)', function (x) { return px(x) ? (px(x) - x.cost) * x.qty : null; }], ['بازده', function (x) { return px(x) ? px(x) / x.cost - 1 : null; }, 'p']], P));
      S1.push(X.sheet(S.mine ? 'دیده‌بان من' : 'دیده‌بان', xcols('s n ind mk p c v vol tr mcap m1 ni vr pw').concat([['در دیده‌بان من', function (r) { return mine.indexOf(r.ins) >= 0 ? 'بله' : ''; }]]), watchRows()));
      o = { name: 'watch', sheets: S1 }; if (S.q) info.push(['جست‌وجو', S.q]); if (S.ind) info.push(['صنعت', S.ind]);
    } else if (k === 'map') {
      o = { name: 'map', sheets: [X.sheet('نقشهٔ بازار', xcols('ind s n mk mcap p c m1 v'), A.rows.filter(function (r) { return r.mcap > 0 && (!S.mk || (S.mk === 'b' ? r.mk === 'بورس' : r.mk !== 'بورس')); }).sort(function (a, c) { return a.ind.localeCompare(c.ind, 'fa') || c.mcap - a.mcap; }))] };
    } else if (k === 'tape') {
      o = { name: 'tape', sheets: TAPE.map(function (T) { return X.sheet(T.t, xcols('s n ind').concat([[T.col.h, T.v, T.k === 'hi' || T.k === 'lo' || /^(ni|div)/.test(T.k) ? 'p' : '']], xcols('p c v')), A.rows.filter(T.f).sort(function (a, c) { return T.dir * (T.v(a) - T.v(c)); })); }) }; TAPE.forEach(function (T) { info.push([T.t, T.s]); });
    } else if (k === 'filters') {
      var f = filterRows(), base = A.rows.filter(function (r) { return !S.liq || r.v20 >= S.liq; });
      o = { name: 'filters', sheets: [] };
      if (f.on.length) o.sheets.push(X.sheet('نتیجهٔ فیلتر', xcols('s n ind p c v vr ni pw m1 mcap'), f.L));
      o.sheets.push(X.sheet('فیلترها', [['فیلتر', function (F) { return F[1]; }], ['تعریف', function (F) { return F[2]; }], ['تعداد نماد', function (F) { return base.filter(F[3]).length; }], ['انتخاب‌شده', function (F) { return S.f[F[0]] ? 'بله' : ''; }]], FILTERS));
      if (!f.on.length) FILTERS.forEach(function (F) { o.sheets.push(X.sheet(F[1], xcols('s n ind p c v vr ni pw m1'), base.filter(F[3]).sort(function (a, c) { return c.v - a.v; }))); });
      info.push(['نقدشوندگی', (LIQ.filter(function (x) { return x[0] === S.liq; })[0] || ['', ''])[1]]);
    } else if (k === 'rank') {
      if (!RKL) return null;
      o = { name: 'rank', sheets: [X.sheet('رتبه‌بندی', [['رتبه', function (x, i) { return i + 1; }], ['نماد', function (x) { return x.r.s; }], ['نام', function (x) { return x.r.n; }], ['صنعت', function (x) { return x.r.ind; }], ['امتیاز', function (x) { return x.score; }]]
        .concat(RANK.map(function (C) { return ['امتیاز ' + C[1], function (x) { return x.sc[C[0]]; }]; }), [['همهٔ اجزا موجود است', function (x) { return x.part ? 'نه' : 'بله'; }], ['تغییر امروز', function (x) { return x.r.c; }, 'p']]), RKL),
        X.sheet('فرمول', [['جزء', function (C) { return C[1]; }], ['وزن', function (C) { return C[2] / 100; }, 'p'], ['تعریف', function (C) { return C[4]; }]], RANK)] };
      if (S.rk) info.push(['صنعت', S.rk]);
    } else if (k === 'sym') {
      if (R0[1]) return SY.ins === R0[1] ? xlSym(X) : null;
      o = { name: 'symbols', sheets: [X.sheet('نمادها', xcols('s n ind mk p c v vol tr mcap m1'), A.rows.slice().sort(function (a, c) { return c.v - a.v; }))] };
    }
    if (o) o.info = info; return o;
    function px(x) { return live[x.ins] ? live[x.ins].p : (A.by[x.ins] || {}).p || null; }
  }

  var TAAPI = { tse: tse, rows: function () { return A.rows; }, by: function (i) { return A.by[i]; }, bySym: function (x) { return A.bySym[x]; }, asOf: function () { return A && A.asOf; }, datalist: datalist };
  window.MarketPages = { render: render, xl: xl, fresh: function () { return A ? reloadAll() : Promise.resolve(); } };
})();
