'use strict';
/* fw/costs — one switchable, labelled cost setting. Every metric the gate reads carries the mode it was computed under.
   none  : gross, diagnostic only — can never promote a model that trades
   flat  : the hub's flat round-trip cost (1.2 %, directive 46; same value as Model Lab and the scorecard) — default
   flat2 : double the flat cost — the stress test a model must survive to be promoted
   table : per-class table hub-research/costs40.json (base case). Off by default: Amir withdrew per-class cost modelling on 2026-12-04.
   The repo's setting lives in hub-lab/memory/fw/settings.json. Since 2026-12-08 Amir's decision is costMode "none": the gate
   then skips G5 (n/a, labelled) and judges gross results; the other modes stay available for diagnostics. */
const path = require('path'), C = require('./core');
const FLAT = 0.012;
const MODES = {
  none: { en: 'Gross (no costs) — diagnostic only', fa: 'ناخالص (بدون هزینه) — فقط برای تشخیص', canPromote: false },
  flat: { en: 'Flat round-trip cost 1.2 %', fa: 'هزینهٔ ثابت رفت‌وبرگشت ۱٫۲٪', canPromote: true },
  flat2: { en: 'Stress: 2 × flat cost (2.4 %)', fa: 'آزمون فشار: دو برابر هزینهٔ ثابت (۲٫۴٪)', canPromote: true },
  table: { en: 'Per-class cost table (costs40.json, base case; partly unverified)', fa: 'جدول هزینه به تفکیک کلاس (costs40.json، حالت پایه؛ بخشی تأییدنشده)', canPromote: true }
};
function settings() { return Object.assign({ costMode: 'flat', stressMode: 'flat2', flat: FLAT }, C.readJson('settings.json', {})); }
function table() { try { return require(path.join(__dirname, '..', '..', 'hub-research', 'costs40.json')); } catch (e) { return null; } }
/* round-trip cost for a mode and asset class */
function resolve(mode, assetClass) {
  const s = settings(); mode = mode || s.costMode; if (!MODES[mode]) throw new Error('unknown cost mode ' + mode);
  let rt = 0, src = 'none', unverified = [];
  if (mode === 'flat') { rt = s.flat; src = 'flat'; }
  else if (mode === 'flat2') { rt = 2 * s.flat; src = 'flat×2'; }
  else if (mode === 'table') { const T = table(), c = T && T.cls[assetClass]; if (!c) throw new Error('no cost-table row for class ' + assetClass); rt = c.base.total; src = 'costs40.json:' + assetClass + '.base'; unverified = c.unverified || []; }
  return { mode, roundTrip: rt, source: src, unverified, label: MODES[mode], canPromote: MODES[mode].canPromote };
}
/* net trade returns from gross trade returns */
const netTrades = (gross, mode, cls) => { const r = resolve(mode, cls).roundTrip; return gross.map(g => g - r); };
module.exports = { FLAT, MODES, settings, resolve, netTrades };
