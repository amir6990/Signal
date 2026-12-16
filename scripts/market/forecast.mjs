// دیده‌بان بازار · forecast section data (market/data/forecast.json), read by market/forecast.js (#/fc).
// It brings together, as published, only outputs that passed their own out-of-sample test; it trains nothing and estimates nothing:
//   hub/data/actiondesk.json   daily Action desk: orders (walk-forward, after cost), calibrated buy/sell-queue warnings, no-signal reasons
//   hub/data/desk-status.json  whether today's desk was published, and why not
//   hub/data/ammim.json        AMMIM: per family × horizon × target the out-of-sample verdict (approved / trial / rejected / none) and
//                              today's per-instrument forecasts. Only outputs whose cell is «approved» are copied.
//   hub/data/fc-latest.json    FHS-POOL range forecasts (index, gold, currencies), with their walk-forward coverage from
//   hub/data/fcledger/backtest.json
//   market/data/all.json       the platform's share list (symbol → TSETMC code, industry), for links and Codal joins in the page
// Every number written is copied from those files or is the same arithmetic their own pages do (price from quantile × σ√h,
// expected value of the standard trade); nothing else is computed. Usage: node scripts/market/forecast.mjs [--root <dir>] [--out <file>]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const ROOT = path.resolve(arg('--root', path.join(HERE, '..', '..')));
const OUT = path.resolve(arg('--out', path.join(ROOT, 'market', 'data', 'forecast.json')));
const NOW = Number(arg('--now', Date.now()));

const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return null; } };
const store = (j, k) => (j && j.stores && j.stores[k]) || null;
const isF = (x) => typeof x === 'number' && isFinite(x);
const r4 = (x) => (isF(x) ? Math.round(x * 1e4) / 1e4 : null);
const rp = (x) => (isF(x) ? (Math.abs(x) >= 1000 ? Math.round(x) : Math.round(x * 100) / 100) : null);

// AMMIM's own definitions (families, Persian names, costs, targets), read from the Finance Hub module itself
export function ammimDefs() {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'hub', 'js', 'core', 'ammim.js'), 'utf8'), ctx);
  return ctx.Hub.ammim;
}

// yyyymmdd (number) → epoch ms at Tehran noon; used only for «how old is this forecast»
const ymd = (d) => { const s = String(d || ''); return s.length === 8 ? Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 8, 30) : 0; };
const NAMES = { 'g:silver_999': 'نقرهٔ ۹۹۹' };
const MAXAGE = 7 * 864e5; // a forecast made on data older than a week is not shown as today's

export function build({ desk, deskStatus, am, fc, bt, all, defs, now }) {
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
  }
  if (deskStatus) out.src.deskStatus = { ok: !!deskStatus.ok, at: deskStatus.at || null, deskAsOf: deskStatus.deskAsOf || null, fa: deskStatus.ok ? null : deskStatus.fa || deskStatus.why || null };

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
  return out;
}

function main() {
  const body = build({
    desk: rd('hub/data/actiondesk.json'), deskStatus: rd('hub/data/desk-status.json'), am: rd('hub/data/ammim.json'),
    fc: rd('hub/data/fc-latest.json'), bt: rd('hub/data/fcledger/backtest.json'), all: rd('market/data/all.json'), defs: ammimDefs(), now: NOW
  });
  // a file whose only change is its build time is left as it is
  let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { /* first build */ }
  if (prev) { const a = Object.assign({}, prev, { builtAt: 0 }), b = Object.assign({}, body, { builtAt: 0 }); if (JSON.stringify(a) === JSON.stringify(b)) { console.log('forecast.json unchanged'); return; } }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(body));
  console.log('forecast.json: orders ' + body.orders.length + ', bq ' + body.queue.bq.length + ', sq ' + body.queue.sq.length + ', forecasts ' + body.fc.length + ', index ' + body.index.length + ', cells ' + body.cells.length);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
