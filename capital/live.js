/* نقشهٔ افزایش سرمایه · دادهٔ روز یک نماد
   دو راه، به این ترتیب:
   ۱. TSETMC مستقیم (cdn.tsetmc.com)؛ این سرور به هر سایتی اجازهٔ خواندن می‌دهد، ولی معمولاً فقط از اینترنت داخل ایران در دسترس است.
   ۲. فایل‌هایی که آلتیس روی همین سایت منتشر می‌کند (../market/data/all.json و ../hub/data/codal.json)؛ تاریخشان همیشه نشان داده می‌شود.
   بخش ریسک فقط از فایل‌های منتشرشدهٔ آلتیس می‌آید (forecast.json و engine/symta.json و ستون v20 در all.json)؛
   هیچ قیمتی از این دو فایل خوانده نمی‌شود و قیمت همیشه از TSETMC یا فایل قیمت می‌آید.
   آخرین دادهٔ درست با تاریخش روی همین دستگاه می‌ماند و هرگز به‌جای دادهٔ امروز نشان داده نمی‌شود.
   متن قوانین و مقررات هیچ‌وقت خودکار عوض نمی‌شود. */
(function (root) {
  'use strict';
  const TSE = 'https://cdn.tsetmc.com/api/';
  const ALL = '../market/data/all.json', CODAL = '../hub/data/codal.json';
  const FCF = '../market/data/forecast.json', TAF = '../market/data/engine/symta.json';
  const OLD_DAYS = 7; // دادهٔ ریسکی که تاریخش بیش از ۷ روز پیش باشد «قدیمی» علامت می‌خورد
  const KEY = 'ci-live-v1';

  const http = (url, ms) => {
    if (typeof fetch !== 'function') return Promise.reject(new Error('no fetch'));
    const c = typeof AbortController === 'function' ? new AbortController() : null;
    const t = c ? setTimeout(() => c.abort(), ms || 12000) : 0;
    return fetch(url, { cache: 'no-store', signal: c ? c.signal : undefined })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .finally(() => clearTimeout(t));
  };
  const why = e => !e ? '' : e.name === 'AbortError' ? 'پاسخ نیامد' : /HTTP \d+/.test(e.message) ? e.message : 'اجازهٔ خواندن داده نشد یا اتصال برقرار نشد';

  /* تاریخ‌ها */
  const g2j = d => { try { return d.toLocaleDateString('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return ''; } };
  const ymd = n => { const s = String(n || ''); return s.length === 8 ? new Date(s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) + 'T12:00:00') : null; };
  const jOf = n => { const d = ymd(n); return d ? g2j(d) : ''; };
  const hms = h => { const s = String(Number(h) || 0).padStart(6, '0'); return s.slice(0, 2) + ':' + s.slice(2, 4); };
  const now = () => new Date();
  const stamp = d => g2j(d) + ' ' + d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false });

  /* حافظهٔ دستگاه */
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } }
  };

  /* ---------- فهرست نمادها از فایل آلتیس ---------- */
  let IDX = null, IDXP = null;
  function index(force) {
    if (IDX && !force) return Promise.resolve(IDX);
    if (IDXP && !force) return IDXP;
    IDXP = http(ALL, 15000).then(j => {
      const k = j.k || [], at = n => k.indexOf(n);
      const I = { ins: at('ins'), s: at('s'), n: at('n'), p: at('p'), mcap: at('mcap'), mk: at('mk'), v20: at('v20') };
      if (I.ins < 0 || I.s < 0 || I.p < 0) throw new Error('format');
      const rows = (j.r || []).map(r => ({ ins: String(r[I.ins]), s: r[I.s], n: I.n >= 0 ? r[I.n] : '', p: r[I.p], mcap: I.mcap >= 0 ? r[I.mcap] : null, mk: I.mk >= 0 ? r[I.mk] : '', v20: I.v20 >= 0 ? r[I.v20] : null }));
      const a = j.asOf || {};
      IDX = { rows, by: Object.fromEntries(rows.map(r => [r.s, r])), date: a.date || j.date, jdate: a.jdate || jOf(a.date || j.date), time: a.time || j.time || '', src: a.src || 'TSETMC', builtAt: j.builtAt || '' };
      const st = store.get(); st.idx = { rows: rows.map(r => [r.ins, r.s, r.n]), jdate: IDX.jdate, savedAt: Date.now() }; store.set(st);
      return IDX;
    }).catch(e => { IDXP = null; throw e; });
    return IDXP;
  }
  /* فهرست ذخیره‌شده برای وقتی که اینترنت نیست؛ فقط نام نمادها، بدون قیمت */
  function savedNames() { const s = store.get().idx; return s ? s.rows.map(r => ({ ins: r[0], s: r[1], n: r[2] })) : []; }

  /* ---------- TSETMC مستقیم ---------- */
  function tse(ins) {
    const part = (p, key) => http(TSE + p, 12000).then(j => { const v = j && j[key]; if (v == null) throw new Error('format'); return v; });
    return Promise.allSettled([
      part('ClosingPrice/GetClosingPriceInfo/' + ins, 'closingPriceInfo'),
      part('Instrument/GetInstrumentInfo/' + ins, 'instrumentInfo'),
      part('ClosingPrice/GetClosingPriceDailyList/' + ins + '/80', 'closingPriceDaily'),
      part('Codal/GetPreparedDataByInsCode/10/' + ins, 'preparedData')
    ]).then(([cp, ii, dl, cd]) => {
      const o = { ok: {}, err: {} };
      if (cp.status === 'fulfilled') {
        const c = cp.value, p = c.pClosing > 0 ? c.pClosing : c.pDrCotVal;
        if (p > 0) { o.price = p; o.last = c.pDrCotVal; o.time = c.hEven ? hms(c.hEven) : ''; o.ok.cp = 1; } else o.err.cp = 'قیمتی نیامد';
      } else o.err.cp = why(cp.reason);
      if (ii.status === 'fulfilled' && ii.value.zTitad > 0) { o.shares = ii.value.zTitad; o.ok.ii = 1; } else o.err.ii = ii.status === 'fulfilled' ? 'تعداد سهام نیامد' : why(ii.reason);
      if (dl.status === 'fulfilled') {
        const d = (dl.value || []).filter(x => x.pClosing > 0 && x.dEven > 0).sort((a, b) => a.dEven - b.dEven);
        if (d.length) {
          const last = ymd(d[d.length - 1].dEven), from = new Date(last); from.setMonth(from.getMonth() - 3);
          const lim = +from.toISOString().slice(0, 10).replace(/-/g, ''), w = d.filter(x => x.dEven > lim);
          o.avg = w.reduce((s, x) => s + x.pClosing, 0) / w.length; o.avgN = w.length; o.date = d[d.length - 1].dEven; o.ok.dl = 1;
        } else o.err.dl = 'سابقهٔ قیمتی نیامد';
      } else o.err.dl = why(dl.reason);
      if (cd.status === 'fulfilled') {
        o.letters = (cd.value || []).filter(x => x && x.title).map(x => {
          const g = x.publishDateTime_Gregorian || x.sentDateTime_Gregorian, u = typeof x.url === 'string' && /^\/[A-Za-z]/.test(x.url) ? 'https://www.codal.ir' + x.url : '';
          return { title: x.title, t: g ? g2j(new Date(g)) : '', url: u };
        });
        o.ok.cd = 1;
      } else o.err.cd = why(cd.reason);
      return o;
    });
  }

  /* نماد را مستقیم در TSETMC پیدا می‌کند؛ برای وقتی که فایل آلتیس نرسید یا نماد در آن نبود */
  const fn = t => String(t || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim();
  function find(sym) {
    const q = encodeURIComponent, go = x => http(TSE + 'Instrument/GetInstrumentSearch/' + q(x), 12000).then(j => (j && j.instrumentSearch) || []);
    return go(sym).then(l => l.length || !/[یک]/.test(sym) ? l : go(sym.replace(/ی/g, 'ي').replace(/ک/g, 'ك'))).then(l => {
      const hit = l.filter(x => fn(x.lVal18AFC) === fn(sym) && !/حذف/.test(x.lVal30 || '')).sort((a, b) => (b.lastDate || 0) - (a.lastDate || 0))[0];
      if (!hit) throw new Error('notfound');
      return { ins: String(hit.insCode), s: sym, n: fn(hit.lVal30) };
    });
  }

  /* ---------- اطلاعیه‌های کدال از فایل آلتیس ---------- */
  let CD = null;
  function codal(sym) {
    const pick = j => {
      const st = (j.stores || {})['hub.codal.v1'] || {}, rec = (st.data || {})[sym];
      return { at: st.at ? new Date(st.at) : (j.publishedAt ? new Date(j.publishedAt) : null), letters: rec ? (rec.letters || []).map(x => ({ title: x.title, t: String(x.t || '').slice(0, 10), url: /^https:\/\/(www\.)?codal\.ir\//.test(x.url || '') ? x.url : '' })) : null };
    };
    if (CD) return Promise.resolve(pick(CD));
    return http(CODAL, 20000).then(j => { CD = j; return pick(j); });
  }
  const isCI = t => /افزایش\s*سرمایه/.test(t || '');


  /* ---------- ریسک سهم در مهلت حق تقدم، از فایل‌های منتشرشدهٔ آلتیس ---------- */
  const ageOld = d => { const x = d instanceof Date ? d : ymd(d); return !x || (Date.now() - x.getTime()) / 864e5 > OLD_DAYS; };
  const isNum = v => typeof v === 'number' && isFinite(v);
  let FCJ = null, TAJ = null;
  const getFC = () => FCJ ? Promise.resolve(FCJ) : http(FCF, 25000).then(j => { if (!j || !Array.isArray(j.fc)) throw new Error('format'); FCJ = j; return j; });
  const getTA = () => TAJ ? Promise.resolve(TAJ) : http(TAF, 25000).then(j => { const st = j && j.stores && j.stores['hub.symta.v1']; if (!st || !st.by) throw new Error('format'); TAJ = st; return st; });
  function risk(sym) {
    return Promise.allSettled([getFC(), getTA()]).then(([fc, ta]) => {
      const o = { diag: {} };
      if (ta.status === 'fulfilled') {
        const st = ta.value, m = st.meta || {}, x = st.by[sym];
        o.diag.ta = 'موفق، جلسهٔ ' + jOf(m.lastSession);
        if (x && x.ok !== false && isNum(x.atrp) && x.atrp > 0) o.atr = { v: x.atrp, d: x.d, jd: jOf(x.d), old: ageOld(x.d) };
        else o.atrMiss = true;
      } else o.diag.ta = 'ناموفق (' + why(ta.reason) + ')';
      if (fc.status === 'fulfilled') {
        const j = fc.value, desk = (j.src && j.src.desk) || {};
        o.diag.fc = 'موفق، ' + (desk.dataThrough ? 'دادهٔ تا ' + desk.dataThrough : 'فایل ' + (j.builtAt ? g2j(new Date(j.builtAt)) : ''));
        const r = j.fc.find(x => x.key === 's:' + sym && x.h === 20 && isNum(x.dd) && isNum(x.s));
        const cell = (j.cells || []).find(c => c.fam === 'stock' && c.h === 20 && c.t === 'T6');
        if (r) o.dd = { p: r.dd, base: isNum(r.dd0) ? r.dd0 : null, thr: 1.5 * r.s, h: 20, d: r.d, jd: jOf(r.d), old: ageOld(r.d), st: cell ? cell.st : '' };
        else o.ddMiss = true;
        const q = j.queue || {}, sq = Array.isArray(q.sq) ? q.sq : null;
        if (sq) {
          const hit = sq.find(x => x.sym === sym), at = desk.asOf ? new Date(desk.asOf + 'T12:00:00') : null;
          o.sq = { in: !!hit, prob: hit ? hit.prob : null, prob1: hit ? hit.prob1 : null, h: hit ? hit.horizon || 5 : 5, jd: desk.dataThrough || (at ? g2j(at) : ''), old: ageOld(at) };
        }
      } else o.diag.fc = 'ناموفق (' + why(fc.reason) + ')';
      return o;
    });
  }

  /* ---------- همهٔ داده‌های یک نماد ---------- */
  async function symbol(sym) {
    sym = String(sym || '').trim();
    const res = { sym, at: now(), diag: {} };
    let idx = null;
    try { idx = await index(); res.diag.file = 'موفق، جلسهٔ ' + idx.jdate; } catch (e) { res.diag.file = 'ناموفق (' + why(e) + ')'; }
    let row = idx ? idx.by[sym] : (savedNames().find(r => r.s === sym) || null);
    if (!row) row = await find(sym).catch(e => { res.diag.tse = 'ناموفق (' + (e && e.message === 'notfound' ? 'نماد پیدا نشد' : why(e)) + ')'; return null; });
    if (!row) { res.error = idx ? 'این نماد نه در فهرست سهام پیدا شد، نه در جست‌وجوی TSETMC.' : 'فهرست نمادها خوانده نشد، نسخهٔ ذخیره‌شده‌ای نیست و TSETMC هم جواب نداد.'; return finish(res); }
    res.name = row.n || ''; res.ins = row.ins;

    const riskP = risk(sym).catch(() => ({ diag: { fc: 'ناموفق', ta: 'ناموفق' } }));
    const live = await tse(row.ins).catch(e => ({ ok: {}, err: { cp: why(e) } }));
    const liveOk = Object.keys(live.ok).length;
    res.diag.tse = liveOk === 4 ? 'موفق' : liveOk ? 'بخشی موفق (' + liveOk.toLocaleString('fa-IR') + ' از ۴)' : 'ناموفق (' + (live.err.cp || 'نامعلوم') + ')';

    const hereT = 'TSETMC، همین حالا (' + stamp(res.at) + ')';
    if (live.price) res.price = { v: live.price, src: hereT + (live.date ? '؛ آخرین جلسه ' + jOf(live.date) : ''), live: true };
    else if (idx && row.p > 0) res.price = { v: row.p, src: 'فایل منتشرشدهٔ آلتیس از TSETMC، جلسهٔ ' + idx.jdate + (idx.time ? ' ساعت ' + idx.time : ''), live: false, old: true };
    if (live.shares) res.shares = { v: live.shares, src: hereT, live: true };
    else if (idx && row.mcap > 0 && row.p > 0) res.shares = { v: Math.round(row.mcap / row.p), src: 'برآورد از ارزش بازار تقسیم بر قیمت در فایل آلتیس، جلسهٔ ' + idx.jdate, live: false, old: true, approx: true };
    if (live.avg) res.avg = { v: live.avg, n: live.avgN, src: 'میانگین سادهٔ قیمت پایانی ' + live.avgN.toLocaleString('fa-IR') + ' روز معاملاتی در سه ماه منتهی به ' + jOf(live.date) + '، از TSETMC', live: true };

    let L = [];
    if (live.letters) L = live.letters.filter(x => isCI(x.title)).map(x => Object.assign({ src: 'TSETMC' }, x));
    try {
      const c = await codal(sym);
      if (c.letters) {
        L = L.concat(c.letters.filter(x => isCI(x.title)).map(x => Object.assign({ src: 'فایل آلتیس' }, x)));
        res.diag.codal = 'موفق' + (c.at ? '، فایل ' + g2j(c.at) : '');
      } else res.diag.codal = 'این نماد در فایل کدال آلتیس نیست';
      res.codalAt = c.at ? g2j(c.at) : '';
    } catch (e) { res.diag.codal = 'ناموفق (' + why(e) + ')'; }
    res.risk = await riskP;
    res.diag.risk = 'پیش‌بینی ' + res.risk.diag.fc + '؛ نوسان ' + res.risk.diag.ta;
    if (idx && row.v20 > 0) res.risk.liq = { v: row.v20, jd: idx.jdate, old: ageOld(idx.date) };
    const seen = new Set(); res.letters = L.filter(x => { const k = x.title.replace(/\s+/g, ' ') + x.t; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
    return finish(res);
  }

  /* آخرین نتیجهٔ درست ذخیره می‌شود؛ اگر هیچ منبعی جواب نداد، نسخهٔ ذخیره‌شده با برچسب «قدیمی» برمی‌گردد */
  function finish(res) {
    const st = store.get(); st.sym = res.sym; st.last = st.last || {};
    if (res.price) { st.last[res.sym] = { name: res.name, price: res.price, shares: res.shares || null, avg: res.avg || null, letters: res.letters || [], risk: res.risk || null, savedAt: res.at.getTime() }; }
    else if (st.last[res.sym]) { const o = st.last[res.sym]; res.saved = { at: stamp(new Date(o.savedAt)), price: o.price, shares: o.shares, avg: o.avg, letters: o.letters, risk: o.risk || null, name: o.name }; }
    store.set(st);
    res.diagLine = diagLine(res);
    return res;
  }
  function diagLine(res) {
    const d = res.diag;
    return 'آزمون داده ' + stamp(res.at) + ' | نماد ' + res.sym + ' | TSETMC مستقیم: ' + (d.tse || 'اجرا نشد') + ' | فایل قیمت آلتیس: ' + (d.file || 'اجرا نشد') + ' | فایل کدال آلتیس: ' + (d.codal || 'اجرا نشد') + ' | فایل‌های ریسک آلتیس: ' + (d.risk || 'اجرا نشد') + ' | نسخهٔ اپ ' + (root.CI_VERSION || '');
  }

  const api = { index, savedNames, symbol, tse, codal, risk, store, KEY, ALL, CODAL, TSE, FCF, TAF, OLD_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CILIVE = api;
})(typeof window !== 'undefined' ? window : this);
