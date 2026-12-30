// Altis · forecast section data (market/data/forecast.json), read by market/forecast.js (#/fc).
// It brings together, as published, only outputs that passed their own out-of-sample test; it trains nothing and estimates nothing.
// Each file is read from the Altis engine first (market/data/engine/<same name>, built by market-engine.yml from the engine's own
// data and its copy of the Finance Hub methods); the Finance Hub path below is read only while the engine has not published that part:
//   hub/data/actiondesk.json   daily Action desk: orders (walk-forward, after cost), calibrated buy/sell-queue warnings, no-signal reasons
//   hub/data/desk-status.json  whether today's desk was published, and why not
//   hub/data/ammim.json        AMMIM: per family × horizon × target the out-of-sample verdict (approved / trial / rejected / none) and
//                              today's per-instrument forecasts. Only outputs whose cell is «approved» are copied.
//   hub/data/fc-latest.json    FHS-POOL range forecasts (index, gold, currencies), with their walk-forward coverage from
//   hub/data/fcledger/backtest.json
//   market/data/all.json       the platform's share list (symbol → TSETMC code, industry), for links and Codal joins in the page
//   hub/data/central.json      the Finance Hub's central verdict for every asset (stocks, funds, gold, commodities, crypto, currencies,
//                              options). Only a verdict that passed the hub's own validation gate (status «ok», tier «ok»), on fresh
//                              data and within its validity date, becomes an order; the conditional ones are listed with the condition
//                              that is still unmet, never as orders.
//   hub/data/model-monitor.json the hub's own health check of its ranking model (AUC and calibration against their usual range)
//   hub/data/symta.json        descriptive technical levels per symbol (Fibonacci, Ichimoku, floor / ceiling, money flow); context only
//   market/data/engine/entry-window.json  how late a buy could still be entered (scripts/market/engine/desk/entrywin.py, docs/ENTRY_WINDOW.md); copied as it is
//   market/data/engine/smart.json    money flow and the smart-money index (scripts/market/engine/desk/smartday.py, docs/SMART_MONEY.md)
//   market/data/engine/lock.json     closed, queued or near the 50% rule, and the likelier queue in a word (scripts/market/engine/desk/lockday.py, docs/LOCK_RISK.md)
//   market/data/engine/meet.json     open assembly invitations, a flag per symbol (scripts/codal/meetings.mjs)
//   market/data/engine/trend.json    the 12-month trend and its running test, information only (scripts/market/engine/desk/tsmday.py, docs/TIME_SERIES_MOMENTUM.md)
//   market/data/engine/medium.json   the weekly medium-term buy lists and their record (scripts/market/engine/desk/medlist.py, docs/MEDIUM_TERM.md)
//   market/data/engine/index-risk.json  probability of an index fall of x % within h sessions (engine only, fc/corrisk.mjs); only cells
//                              that passed its walk-forward gate (ok) are copied
// Every number written is copied from those files or is the same arithmetic their own pages do (price from quantile × σ√h,
// expected value of the standard trade); nothing else is computed. Usage: node scripts/market/forecast.mjs [--root <dir>] [--out <file>]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const J = createRequire(import.meta.url)('../../market/jcal.js'), VD = createRequire(import.meta.url)('../../market/verdict.js');
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.resolve(arg('--root', path.join(HERE, '..', '..')));
const OUT = path.resolve(arg('--out', path.join(ROOT, 'market', 'data', 'forecast.json')));
const NOW = Number(arg('--now', Date.now()));

// a bare NaN/Infinity written by a Python json.dump (not valid JSON) is read as null, so one bad number cannot hide a whole file
const rd = (f) => { let t; try { t = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } try { return JSON.parse(t); } catch (e) { try { return JSON.parse(t.replace(/(:\s*|\[\s*|,\s*)-?(?:NaN|Infinity)(?=\s*[,}\]])/g, '$1null')); } catch (e2) { return null; } } };
const store = (j, k) => (j && j.stores && j.stores[k]) || null;
const isF = (x) => typeof x === 'number' && isFinite(x);
const r4 = (x) => (isF(x) ? Math.round(x * 1e4) / 1e4 : null);
const rp = (x) => (isF(x) ? (Math.abs(x) >= 1000 ? Math.round(x) : Math.round(x * 100) / 100) : null);

// AMMIM's own definitions (families, Persian names, costs, targets), read from the Finance Hub module itself
export function ammimDefs() {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'scripts', 'market', 'engine', 'ammim', 'ammim.js'), 'utf8'), ctx);   // the engine's copy of Finance Hub's module
  return ctx.Hub.ammim;
}

// yyyymmdd (number) → epoch ms at Tehran noon; used only for «how old is this forecast»
const ymd = (d) => { const s = String(d || ''); return s.length === 8 ? Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 8, 30) : 0; };
const NAMES = { 'g:silver_999': 'نقرهٔ ۹۹۹' };
const MAXAGE = 7 * 864e5; // a forecast made on data older than a week is not shown as today's
const HUBAGE = 3 * 864e5; // a central verdict snapshot older than three days is not treated as today's

// smart: engine/smart.json (smartday.py). It acts only when it is of the desk's own session and its own running check (gate) is on.
export function smartOf(smart, orders, m, hist = {}) {
  const day = m.dataThrough, asOf = Number(String(m.asOf || '').replace(/-/g, '')), out = { asOf: null, on: false, why: null, drop: [], hist: {} };
  Object.keys(hist || {}).slice(-14).forEach((k) => { out.hist[k] = hist[k]; });
  if (!smart || smart.v !== 1 || !Array.isArray(smart.r)) { out.why = 'missing'; return out; }
  const K = {}; smart.k.forEach((k, i) => { K[k] = i; }); const by = {}; smart.r.forEach((r) => { by[r[K.s]] = r; });
  out.asOf = smart.asOf; out.gate = smart.gate || null; if (smart.asOf !== asOf) { out.why = 'other-day'; return out; }
  // a warning for holders, not an order: the lowest fifth (test 5c)
  out.warn = smart.r.filter((r) => r[K.lab] === 2 || r[K.lab] === 3).sort((a, b) => a[K.p] - b[K.p] || b[K.v20] - a[K.v20]).map((r) => ({ sym: r[K.s], ins: r[K.ins], p: r[K.p], lab: r[K.lab] }));
  const B = orders.filter((o) => o.kind === 'buy'), q = (o) => { const r = by[o.sym]; return r && isF(r[K.q]) ? r[K.q] : null; };
  B.forEach((o) => { const r = by[o.sym]; if (r && isF(r[K.p])) o.smi = { p: r[K.p], lab: r[K.lab] }; });
  if (!out.hist[day]) { if (!(smart.gate && smart.gate.on)) { out.why = 'off'; return out; } out.hist[day] = B.filter((o) => q(o) != null && q(o) <= 0.5).map((o) => o.sym); }
  out.on = true; out.n = B.length; out.drop = B.filter((o) => out.hist[day].includes(o.sym)).map((o) => ({ sym: o.sym, ins: o.ins || null, p: o.smi ? o.smi.p : null })); return out;
}

/* buys whose money would get stuck (docs/LOCK_RISK.md, market/verdict.js): closed now, an assembly announced, near the exchange's 50% rule, or in a sell queue at the last
 * close. What was left out of a list is written down once with the list, like the smart-money filter, so the sell list speaks of the list that was shown. */
export function lockOf(lock, meet, orders, m, hist = {}) {
  const day = m.dataThrough, out = lock && lock.v === 1 && Array.isArray(lock.r) ? Object.assign({}, lock) : { v: 1, k: null, r: [] }; out.hist = {}; out.drop = [];
  Object.keys(hist || {}).slice(-14).forEach((k) => { out.hist[k] = hist[k]; });
  if (!out.k || lock.asOf !== Number(String(m.asOf || '').replace(/-/g, ''))) { out.why = out.k ? 'other-day' : 'missing'; return out; }
  const F = { lock: out, meet }, bad = new Map(); orders.filter((o) => o.kind === 'buy').forEach((o) => { const b = VD.block(F, o.sym); if (b) bad.set(o.sym, b); });
  if (!out.hist[day]) out.hist[day] = [...bad.keys()];
  out.drop = orders.filter((o) => o.kind === 'buy' && out.hist[day].includes(o.sym)).map((o) => { const b = bad.get(o.sym) || { c: 'near', t: 'هنگام ساخت فهرست خطر بسته شدن نماد یا صف فروش دیده شد' }; return { sym: o.sym, ins: o.ins || null, c: b.c, why: b.t, o }; }); return out;
}

/* the page file as the desk made it, for the check of a new list (market/chain.js check): what left the short list, and since VD.OFF all
 * of it, back among the orders and the sales */
export const asBuilt = (F) => { const A = !F ? [] : ((F.info || {}).short || []).concat(((F.lock || {}).drop || []).map((x) => x.o).filter(Boolean)); return A.length ? Object.assign({}, F, { orders: (F.orders || []).concat(A), opens: (F.opens || []).concat(A.map((o) => ({ date: F.src.desk.dataThrough, sym: o.sym }))) }) : F; };

export function build({ desk, deskStatus, am, fc, bt, all, defs, now, central, monitor, symta, risk, win, med, trend, smart, smartHist, lock, meet, lockHist }) {
  const out = { v: 1, builtAt: new Date(now).toISOString(), src: {}, orders: [], queue: { bq: [], sq: [] }, fc: [], index: [], cells: [], models: [], noSig: [], log: [] };
  const ins = {}; if (all && Array.isArray(all.r)) { const k = all.k; all.r.forEach((r) => { const o = {}; k.forEach((x, i) => { o[x] = r[i]; }); ins[o.s] = { ins: o.ins, ind: o.ind, n: o.n, mk: o.mk }; }); }
  const link = (sym) => (ins[sym] ? { ins: ins[sym].ins, ind: ins[sym].ind, n: ins[sym].n } : {});

  /* ---------- 1 · Action desk ---------- */
  const D = desk && (store(desk, 'hub.actiondesk.v1') || desk);
  if (D && Array.isArray(D.items)) {
    const m = D.meta || {};
    out.src.desk = { asOf: m.asOf || null, dataThrough: m.dataThrough || null, forDay: m.forDay || null, method: m.method || null, methodBuy: m.methodBuy || null, source: m.source || null };
    D.items.forEach((x) => {
      const base = Object.assign({ sym: x.sym, name: x.name || '', model: x.model, horizon: x.horizon, prob: r4(x.prob), why: x.why || [], validation: x.validation || '', score: x.score, rank: x.rank, act: x.actFa || '' }, link(x.sym));
      if (x.kind === 'buy') out.orders.push(Object.assign(base, { kind: 'buy', entry: x.entry || null, stop: x.stop, tgt: x.tgt || [], exp: x.exp || null, rr: r4(x.rr), liq: x.liq, fill: r4(x.fill), confirm: x.confirm || '', invalid: x.invalid || '', risks: x.risks || [] }));
      else if (x.kind === 'alloc') out.orders.push(Object.assign(base, { kind: 'alloc', weights: x.weights || [], when: x.when || '', exp: x.exp || null, risks: x.risks || [] }));
      else if (x.kind === 'bq' || x.kind === 'sq') out.queue[x.kind].push(Object.assign(base, { prob1: r4(x.prob1), liq: x.liq, risks: x.risks || [] }));
    });
    // order: the desk's own ranking (trades by score, then the allocation); warnings by calibrated probability
    out.orders.sort((a, b) => (a.kind === b.kind ? (b.score || 0) - (a.score || 0) : a.kind === 'buy' ? -1 : 1));
    ['bq', 'sq'].forEach((k) => out.queue[k].sort((a, b) => (b.prob || 0) - (a.prob || 0)));
    Object.keys(D.models || {}).forEach((k) => {
      const x = D.models[k], E = x.eras || {};
      out.models.push({ id: k, name: x.nameFa || k, what: x.what || '', horizon: x.horizon, stop: x.stop || '', validation: x.validation || x.calibNote || '',
        eras: Object.keys(E).map((e) => ({ era: e, n: E[e].n, hit: r4(E[e].hit), avg: r4(E[e].avg), dd: r4(E[e].dd) })) });
    });
    out.noSig = (D.noSig || []).map((x) => Object.assign({ sym: x.sym, why: x.why }, link(x.sym)));
    out.log = (D.log || []).slice(-300);
    // the short buys keep only the shares in the upper half of the day by smart-money index (docs/SMART_MONEY.md, test 5a). What was left out of a
    // list is written down once with the list and never decided again, so the sell list and «listed before» speak of the list that was shown
    const LK = lockOf(lock, meet, out.orders, m, lockHist), SM = smartOf(smart, out.orders, m, smartHist), off = Number(String(m.asOf || '').replace(/-/g, '')) >= VD.OFF.since, left = (r) => J.jd(r.date) >= J.gd(VD.OFF.since) || (SM.hist[r.date] || []).includes(r.sym) || (LK.hist[r.date] || []).includes(r.sym); out.lock = LK; if (meet && meet.o) out.meet = meet; out.smart = SM; if (SM.warn && Object.keys(ins).length) SM.warn = SM.warn.filter((w) => ins[w.sym]); // shares only: a fund's price follows its assets
    out.orders = out.orders.filter((o) => o.kind !== 'buy' || !(SM.hist[m.dataThrough] || []).includes(o.sym));
    // from VD.OFF.since on the short list is information and no order: it leaves `orders`, and no sale is followed for it
    if (off) { out.info = { since: VD.OFF.since, short: out.orders.filter((o) => o.kind === 'buy') }; out.orders = out.orders.filter((o) => o.kind !== 'buy'); LK.drop = []; delete LK.hist[m.dataThrough]; }
    LK.drop = LK.drop.filter((x) => out.orders.some((o) => o.kind === 'buy' && o.sym === x.sym)); out.orders = out.orders.filter((o) => o.kind !== 'buy' || !(LK.hist[m.dataThrough] || []).includes(o.sym));
    // the buy lists of the last twelve desk dates: the page works out which of their positions the rule still holds and
    // when it sells them (time exit after the rule's horizon); the cumulative log holds every list in date order
    const buys = (D.log || []).filter((r) => r.kind === 'buy' && !left(r));
    const ds = [...new Set(buys.map((r) => r.date))].slice(-12);
    out.opens = buys.filter((r) => ds.includes(r.date)).map((r) => Object.assign({ date: r.date, sym: r.sym, horizon: r.horizon, exp: r.exp }, link(r.sym)));
    // a name that was also on the list before this one: the same signal came again and has a new deadline
    const prev = ds.filter((x) => x !== m.dataThrough).pop(), was = new Set(buys.filter((r) => r.date === prev).map((r) => r.sym));
    out.orders.forEach((o) => { if (o.kind === 'buy' && was.has(o.sym)) o.again = prev; });
  }
  if (win && win.window === 1 && Array.isArray(win.rows)) out.win = { asOf: win.asOf, window: win.window, tests: win.tests, alpha: win.alpha, rows: win.rows };
  // the weekly medium-term lists (engine/desk/medlist.py): the newest eight as published; of the older ones only how they ended
  if (med && med.v === 1 && med.rule && Array.isArray(med.lists)) out.med = Object.assign({}, med, { lists: med.lists.map((L, i) => (i >= med.lists.length - 8 ? L : { d: L.d, end: L.end || null, items: [] })).filter((L) => L.items.length || L.end) });
  // the 12-month trend (engine/desk/tsmday.py): shown for information, no order is made from it
  if (trend && trend.v === 1 && trend.rec && trend.watch && Array.isArray(trend.shares)) out.tsm = trend;
  if (deskStatus) out.src.deskStatus = { ok: !!deskStatus.ok, at: deskStatus.at || null, deskAsOf: deskStatus.deskAsOf || null, fa: deskStatus.ok ? (deskStatus.code === 'no-new-session' || deskStatus.code === 'session-open' ? deskStatus.fa || null : null) : deskStatus.fa || deskStatus.why || null,
    source: (deskStatus.prices || {}).source || null, readAt: (deskStatus.prices || {}).readAt || null, brs: (deskStatus.brs && deskStatus.brs.fa) || null };

  /* ---------- 2 · AMMIM: approved outputs only ---------- */
  const L = store(am, 'hub.ammim.v1'), N = store(am, 'hub.ammimnow.v1');
  if (L && N && defs) {
    const FAM = defs.FAM, TG = defs.TG;
    out.src.ammim = { ver: L.ver || null, at: N.at || null, fitAt: L.at || null, dataTo: L.dataTo || null };
    out.fam = {}; Object.keys(FAM).forEach((f) => { out.fam[f] = { fa: FAM[f].fa, cost: FAM[f].cost, slip: FAM[f].slip }; });
    // the verdict table, for the secondary menu
    Object.keys(L.fam || {}).forEach((f) => Object.keys(L.fam[f].h || {}).forEach((hz) => {
      const T = L.fam[f].h[hz].t || {};
      TG.forEach((t) => {
        const x = T[t.id]; if (!x) return;
        const k = x.cand && x.cand[x.sel];
        out.cells.push({ fam: f, famFa: (FAM[f] || {}).fa || f, n: L.fam[f].n, h: +hz, t: t.id, tFa: t.fa, st: x.st, sel: x.sel, skill: k ? r4(k.h) : null, skillV: k ? r4(k.v) : null, nH: k ? k.nH : null, p: r4(x.p), nDates: x.nDates || null, indep: x.indep || null });
      });
    }));
    const ok = (f, hz, t) => { const x = L.fam[f] && L.fam[f].h[hz] && L.fam[f].h[hz].t[t]; return !!x && x.st === 'approved'; };
    Object.keys(N.by || {}).forEach((key) => {
      const o = N.by[key], f = o.fam, c = FAM[f]; if (!c) return;
      Object.keys(o.h || {}).forEach((hz) => {
        const e = o.h[hz]; if (!e || !isF(e.px) || !isF(e.s) || !e.p) return;
        if (now - ymd(e.d) > MAXAGE) return;
        const p = e.p, b0 = e.b0 || {}, r = { key, fam: f, sym: o.sym, h: +hz, d: e.d, px: e.px, s: r4(e.s) };
        let any = false;
        if (ok(f, hz, 'T1') && p.T1) { r.up = r4(p.T1[0]); r.dn = r4(p.T1[1]); r.flat = r4(1 - p.T1[0] - p.T1[1]); any = true; }
        if (ok(f, hz, 'T2') && p.T2) { r.q = p.T2.map((z) => rp(e.px * Math.exp(z * e.s))); any = true; }
        if (ok(f, hz, 'T3') && p.T3) { r.hi = rp(e.px * Math.exp(p.T3[0] * e.s)); r.lo = rp(e.px * Math.exp(-p.T3[1] * e.s)); any = true; }
        if (ok(f, hz, 'T4') && p.T4) { r.bot = r4(p.T4[0]); r.top = r4(p.T4[1]); if (b0.T4) { r.bot0 = r4(b0.T4[0]); r.top0 = r4(b0.T4[1]); } any = true; }
        if (ok(f, hz, 'T5') && p.T5) {
          // the standard trade of AMMIM's own page: target +s, stop −0.5s; value in units of s after the family's round-trip cost
          r.tp = r4(p.T5[0]); if (b0.T5) r.tp0 = r4(b0.T5[0]);
          r.ev = r4(p.T5[0] - (1 - p.T5[0]) * 0.5 - (c.cost + 2 * c.slip) / e.s);
          r.tgt = rp(e.px * Math.exp(e.s)); r.stop = rp(e.px * Math.exp(-0.5 * e.s)); any = true;
        }
        if (ok(f, hz, 'T6') && p.T6) { r.dd = r4(p.T6[0]); if (b0.T6) r.dd0 = r4(b0.T6[0]); r.ddAt = rp(e.px * Math.exp(-1.5 * e.s)); any = true; }
        if (!any) return;
        if (f === 'index') out.index.push(Object.assign({ model: 'AMMIM' }, r)); else out.fc.push(r);
      });
    });
    out.fc.sort((a, b) => (isF(b.ev) ? b.ev : -9) - (isF(a.ev) ? a.ev : -9) || a.h - b.h);
  }

  /* ---------- 3 · range forecasts (FHS-POOL) with their walk-forward coverage ---------- */
  if (fc && Array.isArray(fc.latest)) {
    const S = (bt && bt.summary) || {}, today = Number(new Date(now + 3.5 * 36e5).toISOString().slice(0, 10).replace(/-/g, ''));
    const last = {};
    fc.latest.forEach((x) => { if (!x.range || !x.range.p80) return; const k = x.asset + '|' + x.h; if (!last[k] || x.asOf > last[k].asOf) last[k] = x; });
    out.src.fhs = { updatedAt: fc.updatedAt || null, backtest: bt ? { from: bt.from, to: bt.to, cutoffs: bt.cutoffs, note: bt.note || '' } : null };
    Object.keys(last).forEach((k) => {
      const x = last[k], cv = S[x.cls + '|h' + x.h];
      if (!cv || !(x.expires >= today)) return; // a range is shown only while it has a tested coverage and has not expired
      const r = { model: 'FHS', key: x.asset, cls: x.cls, h: x.h, d: x.asOf, exp: x.expires, px: x.px, p80: x.range.p80.map(rp), p95: x.range.p95.map(rp), cov80: r4(cv.cov80), cov95: r4(cv.cov95), n: cv.n };
      if (x.cls === 'index') out.index.push(Object.assign(r, { sym: (N && N.by && N.by['i:tot'] && N.by['i:tot'].sym) || 'شاخص کل' })); else { const a = (N && N.by && N.by[x.asset]) || {}; out.fc.push(Object.assign(r, { fam: a.fam || (x.cls === 'fx' ? 'fx' : 'gold'), sym: a.sym || NAMES[x.asset] || x.asset })); }
    });
  }
  /* ---------- 4 · Finance Hub central verdict (all asset classes) ---------- */
  const CEN = store(central, 'hub.central.v1');
  if (CEN && CEN.by) {
    const today = Number(new Date(now + 3.5 * 36e5).toISOString().slice(0, 10).replace(/-/g, ''));
    const fresh = isF(CEN.at) && now - CEN.at <= HUBAGE;
    const cnt = {}, ok = [], cond = [];
    const lvOf = (L) => (L ? { buy: Array.isArray(L.buy) ? L.buy.map(rp) : null, stop: rp(L.stop), tp: (L.tp || []).map(rp), rr: r4(L.rr), rrNow: r4(L.rrNow) } : null);
    const btOf = (B) => (B ? { hit: r4(B.hit), n: B.n || null, oosN: (B.oos && B.oos.n) || null, pf: B.oos ? r4(B.oos.pf) : null, avgR: B.oos ? r4(B.oos.avgR) : null } : null);
    Object.keys(CEN.by).forEach((k) => {
      const r = CEN.by[k]; if (!r || !r.cls) return;
      (cnt[r.cls] = cnt[r.cls] || {})[r.st] = ((cnt[r.cls] || {})[r.st] || 0) + 1;
      const base = Object.assign({ key: k, sym: r.sym, name: r.name || '', cls: r.cls, st: r.st, stFa: r.stFa || '', actFa: r.actFa || '', tierFa: r.tierFa || '', why: String(r.why || '').slice(0, 400),
        px: rp(r.px), pxKind: r.pxKind || '', date: r.date || '', hz: r.hz || '', conf: isF(r.conf) ? r.conf : null, grpFa: r.grpFa || '', lv: lvOf(r.lv), bt: btOf(r.bt),
        xo: r.xo && r.xo.ty ? { ty: r.xo.ty, ord: rp(r.xo.ord), fp: r4(r.xo.fp) } : null, until: r.validUntil || null, data: r.dataState || null }, r.cls === 'stock' ? link(r.sym) : {});
      const valid = fresh && r.st === 'ok' && r.tier === 'ok' && r.dataState === 'fresh' && (!r.validUntil || r.validUntil >= today) && base.lv && base.lv.buy;
      if (valid) ok.push(base);
      else if (r.st === 'cond' || r.st === 'review') cond.push(base);
    });
    ok.sort((a, b) => (b.conf || 0) - (a.conf || 0));
    cond.sort((a, b) => (a.st === b.st ? (b.conf || 0) - (a.conf || 0) : a.st === 'cond' ? -1 : 1));
    out.hub = { at: CEN.at || null, upd: CEN.upd || null, fresh, cnt, ok, cond };
  }

  /* ---------- 5 · the hub's own model health check ---------- */
  if (monitor && monitor.asOf) {
    const A = (x) => (x ? { recent: r4(x.recent), low: r4(x.usualLow), med: r4(x.median) } : null), Cc = (x) => (x ? { n: x.n, pred: r4(x.pred), obs: r4(x.obs), z: r4(x.z) } : null);
    const E = monitor.orderEdge || null;
    out.health = { asOf: monitor.asOf, champ: monitor.champion || null, win: monitor.window || null, aucUp: A(monitor.auc_up5), aucDn: A(monitor.auc_dn5), calUp: Cc(monitor.cal_up5), calDn: Cc(monitor.cal_dn5),
      edge: E ? { days: E.days, pBetter: r4(E.p_better), pWorse: r4(E.p_worse), mean: r4(E.meanDiff) } : null, alerts: monitor.alerts || [], trig: (monitor.triggers || []).map((t) => t.code), retest: !!monitor.retest, lastRetest: monitor.lastRetest || null };
  }

  /* ---------- 6 · descriptive technical levels for the symbols shown (context, not tested) ---------- */
  const TA = symta && symta.stores ? store(symta, 'hub.symta.v1') : symta;
  if (TA && TA.by) {
    const want = new Set(out.orders.map((o) => o.sym).concat(((out.info || {}).short || []).map((o) => o.sym), out.queue.bq.map((o) => o.sym), out.queue.sq.map((o) => o.sym), out.hub ? out.hub.ok.concat(out.hub.cond).map((o) => o.sym) : []));
    out.ta = {}; out.src.ta = (TA.meta && { lastSession: TA.meta.lastSession || null, source: TA.meta.source || '' }) || null;
    want.forEach((s) => {
      const t = TA.by[s]; if (!t || !t.ok) return;
      const f = t.fib || {}, l = t.lv || {}, i = t.ich || {}, m = t.mf || {};
      out.ta[s] = { d: t.d, px: rp(t.px), atrp: r4(t.atrp), sup: f.sup ? rp(f.sup[1]) : null, res: f.res ? rp(f.res[1]) : null, floor: l.floor ? rp(l.floor[0]) : null, ceil: l.ceil ? rp(l.ceil[0]) : null,
        ich: isF(i.pos) ? i.pos : null, tk: rp(i.tk), kj: rp(i.kj), net5: isF(m.net5) ? m.net5 : null, net20: isF(m.net20) ? m.net20 : null, sh5: r4(m.sh5), stale: m.stale ? 1 : 0 };
    });
  }
  /* ---------- 7 · index correction risk (engine, walk-forward gated) ---------- */
  if (risk && Array.isArray(risk.cells)) {
    const fresh = now - ymd(risk.asOf) <= MAXAGE, cells = risk.cells.filter((c) => c && c.ok && isF(c.p) && isF(c.base));
    out.src.risk = { asOf: risk.asOf, from: risk.from || null, src: risk.src || '', fresh, tested: risk.cells.length, shown: cells.length };
    if (fresh && cells.length) out.risk = { asOf: risk.asOf, px: rp(risk.px), cells: cells.map((c) => ({ h: c.h, x: c.x, p: r4(c.p), base: r4(c.base), skill: r4(c.skill), n: c.n, yearsPos: c.yearsPos, years: c.years })) };
  }
  return out;
}

/* the sessions that really took place, for the validity of the buy list (market/jcal.js, sessions): the page's calendar has no official
 * holidays, so on 1405/10/05 it took 10/01 (a holiday) for the session after 09/30 and hid that day's list.
 *   s  the last sessions of the price history the models read (a day on which at least a third of its shares have a row)
 *   q  [from, to]: TSETMC was read at a time through `to` and had no session after `from` (the engine's «no new session» answer).
 *      Kept from the previous file, since a later failed run overwrites the engine's status. */
export function calendar({ hist, desk, status, prev, closed }) {
  const cnt = {}; let n = 0; for (const k of Object.keys((hist && hist.s) || {})) { const d = hist.s[k] && hist.s[k].d; if (!k.startsWith('s:') || !Array.isArray(d) || !d.length) continue; n++; for (const x of d.slice(-45)) cnt[x] = (cnt[x] || 0) + 1; }
  const s = n >= 100 ? Object.keys(cnt).filter((x) => cnt[x] >= n / 3).map(Number).sort((a, b) => a - b).slice(-40) : (prev && prev.s) || [];
  const D = desk && Number(String(desk.asOf || '').replace(/-/g, '')), q = ((prev && prev.q) || []).slice();
  if (status && status.code === 'no-new-session' && D && Number(String(status.deskAsOf || '').replace(/-/g, '')) === D) {
    const at = Date.parse(status.source === 'altis-relay' ? status.relayReadAt : status.at);
    if (isFinite(at)) { const t = new Date(at + 210 * 6e4), day = J.gd(t.getUTCFullYear() * 1e4 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate()), to = J.toG(t.getUTCHours() >= 13 ? day : day - 1), i = q.findIndex((p) => p[0] === D);
      if (to > D) { if (i < 0) q.push([D, to]); else q[i] = [D, Math.max(q[i][1], to)]; } }
  }
  // days a device in Iran found closed after 13:30 (market/data/chain.json, scripts/market/chain.mjs), a holiday announced late among them
  for (const d of closed || []) { const k = J.gd(d); if (k != null && k > J.gd(s[s.length - 1] || 20200101)) { const p = [J.toG(k - 1), d]; if (!q.some((x) => x[0] <= p[0] && x[1] >= p[1])) q.push(p); } }
  return { s, q: q.filter((p) => !s.some((x) => x > p[0] && x <= p[1])).slice(-12) };        // the price history wins over an earlier «no session»
}

function main() {
  // Altis engine files first (market/data/engine/, built by market-engine.yml from the engine's own data); a Finance Hub file is read
  // only for a part the engine has not published yet (before its first run, or a model family still being moved), and src.from says which.
  const from = {}, eng = (e, h, k) => { const j = rd('market/data/engine/' + e); if (j) { from[k] = 'engine'; return j; } const x = h ? rd('hub/data/' + h) : null; if (x) from[k] = 'hub'; return x; };
  const body = build({
    desk: eng('actiondesk.json', 'actiondesk.json', 'desk'), deskStatus: eng('desk-status.json', 'desk-status.json', 'deskStatus'), am: eng('ammim.json', 'ammim.json', 'ammim'),
    fc: eng('fc-latest.json', 'fc-latest.json', 'fc'), bt: eng('fc-backtest.json', 'fcledger/backtest.json', 'bt'), all: rd('market/data/all.json'), defs: ammimDefs(), now: NOW,
    central: eng('central.json', 'central.json', 'central'), monitor: eng('model-monitor.json', 'model-monitor.json', 'monitor'), symta: eng('symta.json', 'symta.json', 'symta'), risk: eng('index-risk.json', null, 'risk'), win: rd('market/data/engine/entry-window.json'), med: rd('market/data/engine/medium.json'), trend: rd('market/data/engine/trend.json'),
    smart: rd('market/data/engine/smart.json'), smartHist: (((rd(path.relative(ROOT, OUT)) || {}).smart) || {}).hist, lock: rd('market/data/engine/lock.json'), meet: rd('market/data/engine/meet.json'), lockHist: (((rd(path.relative(ROOT, OUT)) || {}).lock) || {}).hist
  });
  body.src.from = from;
  let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { /* first build */ }
  body.cal = calendar({ hist: rd('market/data/fchist.json'), desk: body.src.desk, status: eng('desk-status.json', null, 'deskStatus'), prev: prev && prev.cal, closed: (rd('market/data/chain.json') || {}).closed });
  // a file whose only change is its build time is left as it is
  if (prev) { const a = Object.assign({}, prev, { builtAt: 0 }), b = Object.assign({}, body, { builtAt: 0 }); if (JSON.stringify(a) === JSON.stringify(b)) { console.log('forecast.json unchanged'); return; } }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(body));
  console.log('forecast.json: orders ' + body.orders.length + (body.info ? ', short list as information ' + body.info.short.length : '') + ', bq ' + body.queue.bq.length + ', sq ' + body.queue.sq.length + ', forecasts ' + body.fc.length + ', index ' + body.index.length + ', cells ' + body.cells.length + ', hub ok ' + (body.hub ? body.hub.ok.length : '-') + ', hub conditional ' + (body.hub ? body.hub.cond.length : '-'));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
