/* Codal history (بازخوانی صورت‌های مالی کدال) — every listed company's past income statements, read once on this computer.
 *
 * Why: the forecast section can test fundamental signals (earnings yield, EPS growth) only with what was KNOWN on each past
 * day. That history is on codal.ir, which answers only from inside Iran, so the user's computer reads it, one page at a time.
 *
 * What it reads:
 *   1. the companies: the live platform's market list (market/data/all.json), largest market value first, funds left out.
 *   2. for each company, its statement letters from search.codal.ir, page by page, back to FLOOR (published 1399/01/01).
 *      First the query narrowed to financial statements (Category=1, LetterType=6, as the open-source codalpy library uses);
 *      it is kept for a company only if at least 80% of what comes back are statement titles, otherwise the full list is
 *      paged and filtered by title (Finance Hub's own isStatement). Codal publishes no specification of these numbers.
 *   3. for each (company, period end, consolidated or not) the FIRST letter published: what the market saw that day.
 *      Later corrections and the audited version are not read; the next period's statement prints the earlier figures again.
 *   4. its income statement page (SheetId=1): every row with its label and its numbers by period end, kept as Codal wrote
 *      them, so the parsing can be redone in the cloud without reading Codal again. Newest letters first, so a stop half-way
 *      still leaves the most recent years for every company.
 *
 * Pace: Codal blocks bursts, so every request waits its turn in codal.js and counts against the same hourly allowance as the
 * regular reading (codalread.js); the backfill gets at most half of it, so it is slow on purpose.
 * Three failures in a row (no internet, a VPN, Codal down) pause it for 15 minutes; an HTTP 429 (Codal limiting this
 * computer) pauses it, without counting against any company, until codal.js lets requests through again. It survives closing the app: the state
 * is a small JSON file and each statement is one line appended to statements.ndjson in the app's folder.
 * Nothing is sent anywhere. «ذخیرهٔ فایل» writes one .ndjson.gz the user can send on.
 *
 * Pure parts (tests/history.test.js): titleMeta, firstPerPeriod, compact, parsePage, eta. */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const LIST_URL = 'https://amir6990.github.io/Signal/market/data/all.json';
const SEARCH = 'https://search.codal.ir/api/search/v2/q?&Audited=true&AuditorRef=-1&Childs=false&CompanyState=-1&CompanyType=-1&Consolidatable=true&IsNotAudited=false&Length=-1&Mains=true&NotAudited=true&NotConsolidatable=true&Publisher=false&TracingNo=-1&search=true';
const CFG = { floor: 13990101, maxPages: 60, typedShare: 0.8, failStop: 3, pause: 15 * 6e4, retries: 3, saveEvery: 10 };

/* ---------- text ---------- */
const FD = '۰۱۲۳۴۵۶۷۸۹', AD = '٠١٢٣٤٥٦٧٨٩';
function digits(s) { return String(s == null ? '' : s).replace(/[۰-۹]/g, (c) => FD.indexOf(c)).replace(/[٠-٩]/g, (c) => AD.indexOf(c)); }
function norm(s) { return digits(s).replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‍‎‏ـ\s\-–—_]/g, ''); }
function jkey(s) { const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})/.exec(digits(s)); return m ? +m[1] * 1e4 + +m[2] * 100 + +m[3] : 0; }
function pick(o, name) { if (!o || typeof o !== 'object') return undefined; const want = name.toLowerCase().replace(/_/g, ''); for (const k of Object.keys(o)) if (k.toLowerCase().replace(/_/g, '') === want) return o[k]; return undefined; }
function list(o, name) { const v = pick(o, name); return Array.isArray(v) ? v : []; }
function num(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = digits(v).replace(/[,٬،\s]/g, '').replace(/٫/g, '.'); if (!s) return null;
  const neg = /^\(.*\)$/.test(s); if (neg) s = s.slice(1, -1);
  if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null; const x = +s; return neg ? -x : x;
}

/* ---------- a statement letter's title → what it covers ---------- */
// «اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱ (حسابرسی نشده)» → {end: 14040631, months: 6, cons: false, aud: false, fix: false}
function titleMeta(title) {
  const t = digits(title), n = norm(title);
  const em = /منتهی\s*به\s*(\d{4}\D\d{1,2}\D\d{1,2})/.exec(t);
  let months = null; const mm = /(\d{1,2})\s*ماهه/.exec(t);
  if (mm) months = +mm[1]; else if (/سالمالی|سالانه|سالیانه/.test(n) && !/میاندوره/.test(n)) months = 12;
  return { end: em ? jkey(em[1]) : 0, months: months >= 1 && months <= 12 ? months : null, cons: /تلفیقی/.test(n), aud: /حسابرسیشده/.test(n) && !/حسابرسینشده/.test(n), fix: /اصلاحیه/.test(n) };
}

/* ---------- one search page → statement letters ---------- */
function parsePage(j, isStatement) {
  const L = pick(j, 'Letters'); if (!Array.isArray(L)) throw new Error('پاسخ کدال قالب شناخته‌شده نداشت');
  const pages = +pick(j, 'Page') || 1;
  const all = L.map((x) => ({ sym: String(pick(x, 'Symbol') || ''), title: String(pick(x, 'Title') || ''), pub: digits(pick(x, 'PublishDateTime') || pick(x, 'SentDateTime') || ''), url: abs(pick(x, 'Url')), tn: pick(x, 'TracingNo') || null, code: String(pick(x, 'LetterCode') || '') }));
  const st = all.filter((x) => isStatement(x));
  const oldest = all.reduce((m, x) => { const k = jkey(x.pub); return k && (!m || k < m) ? k : m; }, 0);
  return { pages, n: all.length, statements: st, oldest };
}
function abs(u) { u = String(u || ''); if (!u) return ''; if (/^https?:/i.test(u)) return u.replace(/^http:/i, 'https:'); return 'https://codal.ir' + (u[0] === '/' ? '' : '/') + u; }

/* ---------- the first letter of each period, per company and consolidated/separate ---------- */
function firstPerPeriod(letters, floor) {
  const best = {};
  letters.forEach((L) => {
    const m = titleMeta(L.title), p = jkey(L.pub); if (!p || p < floor) return;
    const k = norm(L.sym) + '|' + (m.end || ('?' + L.tn)) + '|' + (m.cons ? 'c' : 's');
    const cur = best[k];
    if (!cur || L.pub < cur.pub || (L.pub === cur.pub && String(L.tn) < String(cur.tn))) best[k] = Object.assign({}, L, { end: m.end, months: m.months, cons: m.cons, aud: m.aud, fix: m.fix });
  });
  return Object.values(best);
}

/* ---------- a statement page → its rows, as Codal wrote them ---------- */
// {period, end, yearEnd, cons, aud, title, rows: [[table, row, label, [[periodEnd, value], ...]], ...]}
function compact(ds) {
  if (!ds || typeof ds !== 'object') return null;
  const rows = [];
  list(ds, 'sheets').forEach((sh) => list(sh, 'tables').forEach((tb, ti) => {
    const by = new Map();
    list(tb, 'cells').forEach((c) => { let r = pick(c, 'rowSequence'); if (r == null) r = pick(c, 'rowCode'); if (r == null) return; const k = ti + ':' + r; if (!by.has(k)) by.set(k, []); by.get(k).push(c); });
    for (const [k, C] of by) {
      const label = C.filter((c) => num(pick(c, 'value')) == null).map((c) => String(pick(c, 'value') == null ? '' : pick(c, 'value')).trim()).filter(Boolean).join(' ');
      const vals = C.map((c) => [jkey(pick(c, 'periodEndToDate')), num(pick(c, 'value')), +pick(c, 'columnSequence') || 0]).filter((x) => x[1] != null);
      if (label || vals.length) rows.push([ti, +k.split(':')[1], label, vals]);
    }
  }));
  return { period: +pick(ds, 'period') || null, end: jkey(pick(ds, 'periodEndToDate')), yearEnd: jkey(pick(ds, 'yearEndToDate')), cons: !!pick(ds, 'isConsolidated'), aud: !!pick(ds, 'isAudited'), title: String(pick(ds, 'title_Fa') || pick(ds, 'titleFa') || ''), rows };
}

/* ---------- time left: the requests still to make × the measured time per request ---------- */
function eta(S, perReq) {
  const listLeft = Math.max(0, (S.syms || []).length - (S.si || 0)) * (S.pagesPerSym || 3);
  const readLeft = (S.queue || []).length - (S.qi || 0) + Object.keys(S.retry || {}).length;
  return Math.round((listLeft + readLeft) * perReq / 1000);
}

/* ---------- what the queue holds: by period length and consolidated/separate ---------- */
function mix(Q) { const o = {}; (Q || []).forEach((L) => { const k = (L.months || '?') + (L.cons ? 'c' : 's'); o[k] = (o[k] || 0) + 1; }); return o; }

/* create({req, fetch, dir, codal, now, log, onChange}) → {start, pause, status, export, _state}
 *   req(url, 'json'|'text')   codal.js's guarded, paced Codal request
 *   fetch(url, {signal})      for the market list on the live platform */
function create(opt) {
  const now = opt.now || (() => Date.now());
  const log = opt.log || (() => {});
  const onChange = opt.onChange || (() => {});
  const isStatement = opt.codal._isStatement, sheetUrl = opt.codal._sheetUrl, datasource = opt.codal.datasource, eps = opt.codal.eps;
  const SF = path.join(opt.dir, 'state.json'), DF = path.join(opt.dir, 'statements.ndjson');
  let S = load(), running = false, T = null, fails = 0, since = 0, spent = [], why = null;

  function fresh() { return { v: 1, on: false, phase: 'idle', started: null, finished: null, syms: [], si: 0, page: 1, typed: null, found: [], queue: [], qi: 0, retry: {}, nOk: 0, nNoData: 0, nFail: 0, modes: { typed: 0, all: 0 }, pagesPerSym: 3, listPages: 0, symFail: 0, skipped: [] }; }
  function load() { try { const x = JSON.parse(fs.readFileSync(SF, 'utf8')); return x && x.v === 1 ? x : fresh(); } catch (e) { return fresh(); } }
  function save() { try { fs.mkdirSync(opt.dir, { recursive: true }); fs.writeFileSync(SF + '.tmp', JSON.stringify(S)); fs.renameSync(SF + '.tmp', SF); } catch (e) { log('history save: ' + e.message); } }
  function append(rec) { fs.mkdirSync(opt.dir, { recursive: true }); fs.appendFileSync(DF, JSON.stringify(rec) + '\n'); }

  function companies() {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 30e3);
    return Promise.resolve(opt.fetch(LIST_URL + '?t=' + now(), { signal: ac.signal })).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((j) => { const k = j.k || [], at = (n) => k.indexOf(n); const iS = at('s'), iI = at('ind'), iM = at('mcap');
        const seen = new Set(); return (j.r || []).filter((r) => r[iS] && !/صندوق/.test(String(r[iI] || ''))).sort((a, b) => (+b[iM] || 0) - (+a[iM] || 0))
          .map((r) => String(r[iS]).trim()).filter((s) => { const n = norm(s); if (seen.has(n)) return false; seen.add(n); return true; }); })
      .finally(() => clearTimeout(tm));
  }
  function searchUrl(sym, page, typed) { return SEARCH + (typed ? '&Category=1&LetterType=6' : '&Category=-1&LetterType=-1') + '&PageNumber=' + page + '&Symbol=' + encodeURIComponent(sym); }

  // one step = one Codal request (or one read of the market list); returns a promise
  function step() {
    if (S.phase === 'list') {
      if (!S.syms.length) return companies().then((L) => { if (!L.length) throw new Error('فهرست شرکت‌ها خالی بود'); S.syms = L; S.si = 0; S.page = 1; S.typed = null; save(); });
      if (S.si >= S.syms.length) { S.queue = firstPerPeriod(S.found, CFG.floor).sort((a, b) => (a.pub < b.pub ? 1 : a.pub > b.pub ? -1 : 0)); S.found = []; S.qi = 0; S.phase = 'read'; save(); return Promise.resolve(); }
      const sym = S.syms[S.si], typed = S.typed !== false;
      return opt.req(searchUrl(sym, S.page, typed), 'json').then((j) => {
        S.listPages++; S.symFail = 0;
        const P = parsePage(j, isStatement), mine = P.statements.filter((x) => !x.sym || norm(x.sym) === norm(sym)).map((x) => Object.assign(x, { sym }));
        if (typed && S.page === 1 && S.typed == null) {
          // the narrowed query is trusted for this company only if what it returns are statements
          if (!P.n || mine.length / P.n < CFG.typedShare) { S.typed = false; S.page = 1; return; }
          S.typed = true;
        }
        S.found.push(...mine);
        const more = S.page < Math.min(P.pages, CFG.maxPages) && !(P.oldest && P.oldest < CFG.floor) && P.n > 0;
        if (more) { S.page++; return; }
        S.modes[S.typed ? 'typed' : 'all']++;
        S.pagesPerSym = Math.max(1, Math.round(S.listPages / Math.max(1, S.si + 1)));
        S.si++; S.page = 1; S.typed = null;
        if (S.si % CFG.saveEvery === 0) save();
      }, (err) => {
        // Codal limiting this computer (HTTP 429) is not this company's fault: nothing is counted against it
        if (err && err.limited) throw err;
        // one company whose list will not open after 3 tries is set aside (named in the status), so it cannot stop the rest
        if (++S.symFail >= CFG.retries) { S.skipped.push(sym); S.si++; S.page = 1; S.typed = null; S.symFail = 0; save(); }
        throw err;
      });
    }
    if (S.phase === 'read') {
      let L;
      if (S.qi < S.queue.length) L = S.queue[S.qi];
      else { const k = Object.keys(S.retry)[0]; if (k == null) { S.phase = 'done'; S.finished = new Date(now()).toISOString(); S.on = false; save(); return Promise.resolve(); } L = S.retry[k].L; }
      const fromRetry = S.qi >= S.queue.length;
      return opt.req(sheetUrl(L.url), 'text').then((html) => {
        const ds = datasource(html), c = compact(ds), e = ds ? eps(ds, L.title) : null;
        append({ sym: L.sym, tn: L.tn, title: L.title, pub: L.pub, url: L.url, end: L.end, months: L.months, cons: L.cons, aud: L.aud, fix: L.fix, at: new Date(now()).toISOString(),
          ok: !!(c && c.rows.length), page: c, eps: e && e.ok ? { cur: e.cur, ttm: e.ttm, months: e.months, end: e.end } : null, why: e && !e.ok ? e.why : (ds ? null : 'صفحه دادهٔ ساختاریافته نداشت') });
        if (c && c.rows.length) S.nOk++; else S.nNoData++;
        if (fromRetry) delete S.retry[String(L.tn)]; else S.qi++;
        if ((S.nOk + S.nNoData) % CFG.saveEvery === 0) save();
      }, (err) => {
        if (err && err.limited) throw err;
        // the page did not open: try it again at the end, up to 3 times; the error also counts toward the pause
        const k = String(L.tn), R = S.retry[k] || { L, n: 0 }; R.n++;
        if (fromRetry && R.n >= CFG.retries) { delete S.retry[k]; S.nFail++; append({ sym: L.sym, tn: L.tn, title: L.title, pub: L.pub, url: L.url, end: L.end, ok: false, why: 'باز نشد: ' + (err && err.message || err) }); }
        else S.retry[k] = R;
        if (!fromRetry) S.qi++;
        throw err;
      });
    }
    return Promise.resolve();
  }

  function loop() {
    clearTimeout(T); T = null;
    if (!S.on || running) return;
    if (S.phase === 'done') { onChange(); return; }
    running = true; const t0 = now();
    let until = 0;
    step().then(() => { fails = 0; why = null; spent.push(now() - t0); if (spent.length > 50) spent.shift(); }, (e) => {
      if (e && e.limited) { until = e.until || now() + CFG.pause; why = e.budget ? 'اول اطلاعیه‌ها و صورت مالی تازهٔ همهٔ سهم‌ها خوانده می‌شود؛ بازخوانی بعد از آن خودش ادامه می‌یابد.' : 'کدال تعداد درخواست‌ها را محدود کرده است (HTTP 429)؛ بازخوانی تا پایان این مهلت صبر می‌کند.'; if (!e.budget) log('history: HTTP 429, waiting'); return; }
      fails++; why = String(e && e.message || e); log('history: ' + why); })
      .then(() => { running = false; onChange();
        if (until > now()) { fails = 0; save(); since = until; T = setTimeout(loop, until - now()); return; }
        if (fails >= CFG.failStop) { fails = 0; save(); since = now() + CFG.pause; T = setTimeout(loop, CFG.pause); return; }
        since = 0; T = setTimeout(loop, 0); });
  }

  function status() {
    const per = spent.length ? spent.reduce((a, b) => a + b, 0) / spent.length : 3000;
    let lines = 0; try { lines = fs.statSync(DF).size; } catch (e) { lines = 0; }
    return { on: S.on, phase: S.phase, started: S.started, finished: S.finished, companies: S.syms.length, listed: S.si, statements: S.queue.length, read: S.nOk, noData: S.nNoData, failed: S.nFail, retry: Object.keys(S.retry).length,
      modes: S.modes, skipped: (S.skipped || []).slice(0, 30), bytes: lines, mix: mix(S.queue), etaSec: S.phase === 'done' ? 0 : eta(S, per), pausedUntil: since && since > now() ? new Date(since).toISOString() : null, why,
      share: S.phase === 'list' ? (S.syms.length ? S.si / S.syms.length : 0) : S.phase === 'read' ? (S.queue.length ? S.qi / S.queue.length : 0) : S.phase === 'done' ? 1 : 0 };
  }

  return {
    start() { if (S.phase === 'done') return status(); if (S.phase === 'idle') { S.phase = 'list'; S.started = new Date(now()).toISOString(); } S.on = true; save(); loop(); return status(); },
    pause() { S.on = false; clearTimeout(T); T = null; save(); onChange(); return status(); },
    resume() { if (S.on) loop(); },            // at app start: carries on if it was running when the app closed
    status,
    // the whole file, gzip, with one first line describing the run
    export(file) {
      save();
      const head = JSON.stringify({ kind: 'codal-history', v: 1, app: opt.version || null, floor: CFG.floor, status: status(), at: new Date(now()).toISOString() }) + '\n';
      const body = fs.existsSync(DF) ? fs.readFileSync(DF) : Buffer.alloc(0);
      fs.writeFileSync(file, zlib.gzipSync(Buffer.concat([Buffer.from(head), body]), { level: 9 }));
      return fs.statSync(file).size;
    },
    _state: () => S, _step: step, _save: save
  };
}

module.exports = { create, titleMeta, firstPerPeriod, compact, parsePage, eta, mix, CFG, LIST_URL };
