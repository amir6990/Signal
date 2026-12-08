'use strict';
/* fw/seedgaps — the material analytical gaps already established by the 2026-12-08 audit and assessment, entered at
   stage "defined". Each states the evidence and why closing it would change decisions. Idempotent. */
const GP = require('./gaps');
const GAPS = [
  { id: 'G-positive-signal', title: 'No validated positive (buy) signal', problem: 'Every production model acts only as a brake (wait/hold). No model has passed validation as a reason to enter a position.',
    evidence: 'Gate baseline 2026-12-08: 0 of 22 hub-lab strategies pass; Model Lab 0 of 85 selected cells pass; production models are brake-only (central.js).',
    decisionValue: { estimate: 'high', basis: 'Entry decisions are currently unsupported by any validated model; even one robust positive signal per asset class changes what the hub can recommend.' } },
  { id: 'G-survivorship', title: 'Survivorship bias in the stock universe', problem: 'Stock backtests use symbols that exist today; delisted or suspended names are missing, which inflates every stock result.',
    evidence: 'hub-lab limits list «بقای نمادها کنترل‌نشده» on every stock experiment; assessment 2026-12-08.',
    decisionValue: { estimate: 'high', basis: 'Every stock verdict is biased upward until fixed; a model could be promoted on a bias, not an edge.' } },
  { id: 'G-calibration', title: 'Probability calibration of per-asset forecasts', problem: 'Model Lab probabilities feed a 45 % brake threshold but are poorly calibrated per asset.',
    evidence: 'Gate baseline: Model Lab median holdout ECE 0.20; 70 of 85 cells fail the 0.10 calibration bar.',
    decisionValue: { estimate: 'medium', basis: 'A threshold on a miscalibrated probability fires at the wrong times; recalibration (isotonic/Platt on validation only) is cheap to test.' } },
  { id: 'G-sample-size', title: 'Too few independent outcomes at 20–60 session horizons', problem: 'Per-asset and long-horizon cells rarely reach 60 independent outcomes, so most verdicts are "insufficient".',
    evidence: 'Gate baseline: 84 of 85 Model Lab cells and 81 of 122 AMMIM cells insufficient on G10; AMMIM diagnostics show median 7 independent outcomes at 20 sessions.',
    decisionValue: { estimate: 'high', basis: 'Pooling across assets (panel models, hierarchical shrinkage) is the main route to testable medium/long-horizon models.' } },
  { id: 'G-fundamentals-macro', title: 'No fundamentals or automated macro inputs', problem: 'Models use price/volume only; company fundamentals (Codal) and macro series are not automated inputs.',
    evidence: 'Assessment 2026-12-08 gaps list; Codal automation still an open decision for Amir.',
    decisionValue: { estimate: 'medium', basis: 'Price-only families have failed after costs (hub-lab lessons); a different information set is the next testable hypothesis, but needs data first.' } }
];
function run() { return GAPS.map(g => GP.get(g.id) ? g.id + ' (exists)' : GP.open(g).id); }
module.exports = { run, GAPS };
