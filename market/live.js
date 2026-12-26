/* Altis · the page brings itself up to date (Amir, 2026-12-25: «باید کاری کنی که وقتی برنامه از داخل ایران باز میشود، بتواند داده ها را به روزرسانی کند»).
 * Every opening, on the phone and in the Windows app, reads TSETMC directly (market/livecore.js) and puts the result over the
 * published files dash.json and all.json, so the home page, the watch, the map, the filters and the ranking show the session of this
 * moment even when nothing has reached GitHub. No tap and no token is needed for that. During the session it reads again every five
 * minutes while the page is in view. A line under the menu always says what is shown: the session, its hour, when it was read, and,
 * when TSETMC did not answer, that the update failed and which date the shown data has.
 * Signals and forecasts are built in the cloud: relay.js sends this same read there when a token is saved. */
(function () {
  'use strict';
  const M = window.MK, C = window.AltisLiveCore; if (!M || !C) return;
  const fa = M.fa, esc = M.esc, J = window.MKJ;
  const jd = (d) => { try { return fa(J.toJ(J.gd(d))); } catch (e) { return '—'; } };
  const hm = (t) => fa(new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }));
  const S = { busy: null, at: 0, R: null, L: null, code: null, why: '', sent: '' }, P = {};
  let memo = null;
  const tail = [];                                       // relay.js adds its step here: what to do with a finished read

  const raw = (f) => fetch('data/' + f + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  // a published file built after the close from the same session is complete; a read of this device adds nothing to it
  function settled(D, st) { const a = D && D.asOf; return !!(a && a.date === st && !a.open && a.read && (() => { const t = C.tehran(Date.parse(a.read)); return t.ymd > st || t.min >= C.CLOSED; })()); }
  function over() {
    if (!S.L || !P.dash || !P.all) return null;
    const key = P.dash.builtAt + '|' + P.all.builtAt + '|' + S.L.at; if (memo && memo.key === key) return memo;
    let o; try { o = settled(P.dash, S.L.ov[1].date) ? { why: 'published' } : C.overlay(P.dash, P.all, S.L); } catch (e) { o = { why: 'error: ' + (e && e.message || e) }; }
    memo = Object.assign({ key }, o); return memo;
  }
  // app.js and pages.js pass each file they read through here
  function patch(f, j) {
    const k = f === 'dash.json' ? 'dash' : f === 'all.json' ? 'all' : null; if (!k || !j) return j;
    P[k] = j; if (!S.L) return j;
    const other = k === 'dash' ? 'all' : 'dash';
    return (P[other] ? Promise.resolve() : raw(other + '.json').then((x) => { P[other] = x; }, () => {})).then(() => { const o = over(); return (o && o[k]) || j; });
  }

  // the published page was read from BrsApi and no newer price can be there: less than 25 minutes old, or read after the close with no trading day since
  function fromCloud(a, now) {
    if (!a || a.src !== 'BrsApi' || !a.read || !a.date) return false; const r = Date.parse(a.read), n = C.tehran(now), t = C.tehran(r); if (now - r < 25 * 6e4) return true;
    if (a.open || !(t.ymd > a.date || t.min >= C.CLOSED)) return false;
    for (let d = J.gd(a.date) + 1, end = J.gd(n.ymd); d <= end; d++) if (J.trading(d) && (d < end || n.min >= 9 * 60)) return false; return true;
  }

  function bar() {
    let el = document.getElementById('livebar');
    if (!el) { const m = document.getElementById('menu'); if (!m) return; el = document.createElement('div'); el.id = 'livebar'; el.setAttribute('role', 'status'); m.parentNode.insertBefore(el, m.nextSibling); }
    const pub = P.dash && P.dash.asOf, o = memo, again = ' <button class="btn sm" data-live="again">دوباره</button>';
    let cls = '', t = '';
    if (S.busy && !S.L) t = 'در حال خواندن تازه‌ترین قیمت‌ها از TSETMC…';
    // TSETMC did not answer this device, but the cloud's own read (BrsApi) is of the newest session: nothing is out of date, and no VPN has to be touched
    else if (S.code === 'fail' && fromCloud(pub, S.tried)) t = 'دادهٔ جلسهٔ ' + fa(pub.jdate) + (pub.time ? ' ساعت ' + fa(pub.time) : '') + ' · خودکار از BrsApi، ' + hm(Date.parse(pub.read));
    else if (S.code === 'fail') { cls = 'bad'; t = 'به‌روزرسانی انجام نشد (' + hm(S.tried) + '): TSETMC جواب نداد. اگر VPN روشن است خاموشش کنید.' + (pub ? ' این صفحه دادهٔ ' + ((o && o.dash) ? jd(o.session) : fa(pub.jdate)) + ' را نشان می‌دهد.' : '') + again; }
    else if (S.L && o) {
      const a = o.dash ? o.dash.asOf : pub, at = hm(S.at);
      if (o.dash) t = 'به‌روز شد ' + at + ' · مستقیم از TSETMC · جلسهٔ ' + fa(a.jdate) + (a.time ? ' ساعت ' + fa(a.time) : '') + (a.open ? ' (بازار باز)' : '');
      else if (o.why === 'published' || o.why === 'no trades') t = 'بررسی شد ' + at + ' · تازه‌ترین جلسه همین است: ' + (pub ? fa(pub.jdate) : '—');
      else { cls = 'bad'; t = 'دادهٔ خوانده‌شده از TSETMC قابل استفاده نبود؛ دادهٔ ' + (pub ? fa(pub.jdate) : '—') + ' نشان داده می‌شود.' + again; }
    }
    if (S.sent) t += (t ? ' · ' : '') + S.sent;
    el.className = 'livebar ' + cls; el.innerHTML = t; el.style.display = t ? '' : 'none';
  }

  function run(force) {
    if (S.busy) return S.busy;
    if (!force && Date.now() - (S.tried || 0) < 60e3) return Promise.resolve(S);
    if (navigator.onLine === false) { S.tried = Date.now(); S.code = 'fail'; bar(); return Promise.resolve(S); }
    S.tried = Date.now(); const tn = C.tehran(S.tried);
    // the option watch (about 1 MB) is only for the file sent to the cloud, after the close
    S.busy = C.read({ fetch: (u, o) => fetch(u, o), options: !!(window.AltisLive && window.AltisLive.wantOptions && window.AltisLive.wantOptions() && tn.min >= C.CLOSED) })
      .then((R) => { S.L = C.fromRaw(R.raw); S.R = R; S.at = Date.now(); S.code = 'ok'; S.why = ''; }, (e) => { S.code = 'fail'; S.why = String(e && e.message || e).slice(0, 160); })
      .catch((e) => { S.code = 'fail'; S.why = String(e && e.message || e).slice(0, 160); })
      .then(() => { S.busy = null; return S.code === 'ok' ? M.reload().then(() => { over(); }) : null; }, () => { S.busy = null; })
      .then(() => { bar(); if (S.code === 'ok') tail.forEach((f) => { try { f(S); } catch (e) { /* its own page says so */ } }); return S; });
    bar(); return S.busy;
  }
  function inSession() { const d = new Date(Date.now() + C.TEHRAN_MIN * 60e3), w = d.getUTCDay(), m = d.getUTCHours() * 60 + d.getUTCMinutes(); return w !== 4 && w !== 5 && m >= 525 && m <= 770; }

  // the days this device's own read shows to have had no session (a holiday), for the validity of a buy list (jcal.sessions)
  function quiet() { try { return S.L && P.dash && P.all ? C.quiet(P.dash, P.all, S.L, S.at) : []; } catch (e) { return []; } }
  window.AltisLive = { quiet, run, patch, bar, fromCloud, state: S, core: C, after: (f) => tail.push(f), note: (t) => { S.sent = t || ''; bar(); }, over: () => memo };
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-live="again"]')) run(true); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(false); });
  window.addEventListener('online', () => run(true));
  setInterval(() => { if (!document.hidden && inSession() && Date.now() - (S.tried || 0) > 290e3) run(false); }, 30e3);
  setTimeout(() => run(true), 50);
})();
