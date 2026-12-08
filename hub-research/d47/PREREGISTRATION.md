# Directive 47 — pre-registration (written before any result was computed), 2026-12-08
Data: published adjusted daily bars (lib/load.js): stocks (>=1000 sessions) + TGJU gold/FX series. No new data.

## E1 — Is elapsed time an independent dimension inside a correction?
Episode: from a running peak, drawdown >= 10%. At each session t inside an episode: tau = sessions since peak, depth = drawdown.
Q1 (rebound != end): event = close is >= B% above the episode trough (B in {5,8}) while drawdown from peak >= 10%.
  Outcome: a NEW low (below that trough) within the next 40 sessions.  Benchmark: pooled base rate over all events; and conditional on depth bucket only.
Q2 (time effect): does tau bucket (terciles of tau within asset history) change P(new low) or mean 20-session forward return
  AFTER controlling for depth bucket and the asset's own unconditional drift? Statistic: stratified (by depth) difference, cluster-bootstrap by calendar month (2000 resamples).
Promotion rule: effect must hold in BOTH halves of the sample split by date (pre / post median date), BH-FDR q=0.05 across all tests, and |effect| practically material (>= 5 pts in probability or >= 1.2% per 20 sessions after 1.2% cost not relevant here: no trading claim).
If not met => time-since-peak is reported as "no independent evidence" and is NOT used as a signal; only as context.
Known limits: survivorship bias in stocks is uncontrolled; overlapping events are clustered by month; no live out-of-sample yet.

## E2 — Regime / tail model (planned, not yet run)
Two-state Markov switching (vol) and CUSUM structural break vs EWMA / GJR benchmark, QLIKE, walk-forward. Promote only if beats EWMA in >=60% asset-horizons with BH and both halves.

## E3 — Ensemble (planned): only after E1/E2; must beat best single model out of sample.
