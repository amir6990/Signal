# Directive 49 — forecasting framework, phase 1: pre-registration
Written 2026-12-08 before any F-experiment result was computed. Builds on d47 (E1 time-in-correction, Hub.dossier) and d48 (Hub.decide).
Scope: research only (hub-research/d49). No app file is changed in this phase.
Scoring: forecast skill is scored GROSS (no transaction costs, per Amir 2026-12-08). Nothing here is a trading-profit claim.

## Data (already in the repo, no new download)
- Daily: TSETMC adjusted bars for stocks/funds (lib/load.js), TEDPIX daily (tse.json hub.sigtemporal.v1, 3000 bars), TGJU gold/FX daily (15 series, up to 3000 bars).
- Weekly: tse.json hub.longview.v1 (TEDPIX since 2008, equal-weight index, free-market USD since 2011, USDT, EUR, AED, Emami coin since 2010, 18k gold, gold oz since 1979, Brent since 2006, BTC since 2010, TEDPIX in USD).
- Universe rule: series with >= 1000 daily bars (stocks), all TGJU series with >= 1000 bars, TEDPIX. Survivorship bias in stocks is uncontrolled (delisted names are absent): stated, not fixed.

## Common validation rules
- Walk-forward only: every forecast uses data up to t; models refit on an expanding window; first forecast after a burn-in.
- Purge: for an h-step target, training rows whose target window overlaps the test block are dropped (gap = h).
- Multiple testing: Benjamini-Hochberg FDR q = 0.05 over every test within an experiment.
- Stability: an effect must have the same sign and pass in BOTH halves of the out-of-sample period (split at the median date).
- Promotion rule (all experiments): beat the named benchmark out of sample, BH-significant, both halves, and practically material (threshold per experiment). Otherwise: "not promoted"; reported anyway.

## F1 — Do time windows (Gann day counts, Fibonacci time ratios, spectral cycle troughs/peaks) predict turning points?
Method: the app's own code, unchanged (Hub.longView.evalWindows in hub/js/core/longview.js), run on every universe series.
Per window class: hits vs expected hits under the base rate (a random day being within +-2 bars of a 5-bar turn).
Pooled test: lift = hits / expected; z from summed binomial variance; plus cluster bootstrap by calendar month (windows on the same dates across assets are not independent).
Secondary: mean |10-bar move| after a window vs unconditional (does a window mark a volatility burst even without a turn?).
Material: lift >= 1.15 (15% more turns than chance). Classes tested: gann-30..360 (8), fib-0.382..2.618 (5), trough/peak short/long (4) = 17 classes x 2 metrics.

## F2 — Volatility / risk forecasting (needed for scenario ranges and tail risk)
Target: realised variance = sum of squared daily log returns over the next h sessions, h in {1, 5, 20}.
Benchmark: EWMA (RiskMetrics, lambda 0.94). Secondary benchmark: 60-day rolling variance.
Candidates: GARCH(1,1) and GJR-GARCH(1,1) (Gaussian QMLE), HAR (log realised variance on 1/5/22-day lags, OLS), 2-state Markov-switching variance (Hamilton filter, EM), equal-weight ensemble of the candidates.
Protocol: burn-in 750 sessions, refit every 250 sessions on all data to date. Loss: QLIKE. Diebold-Mariano (HAC, lag h) per asset-horizon vs EWMA.
Material: mean QLIKE improvement >= 2% vs EWMA, and better in >= 60% of asset-horizons, both halves. Coverage check of the 95% range implied by each model (target 95% +- 2 pts).

## F3 — Direction / return forecasting per asset class and horizon
Targets: sign and log return over h in {5, 20, 60} sessions.
Benchmark: climatology = expanding historical up-rate (for sign) and expanding mean (for return) of the same group.
Candidates: (a) time-series momentum (sign of 60/120-session return), (b) short-term reversal (5-session), (c) ridge-logistic on engineered features
 [r5, r20, r60, r120, vol20/vol120, drawdown from 250-day high, sessions since peak, distance to MA50/MA200, RSI14, value-traded z-score]
 + cross-asset [USD 20/60 return, gold oz 20 return, TEDPIX 20 return], (d) equal-weight ensemble of (a)-(c).
Groups: stocks pooled cross-section, funds pooled, gold group, FX group, TEDPIX. Retrain yearly (expanding), purge h.
Metrics: Brier skill score vs climatology; AUC; for stocks also cross-sectional rank IC (does ranking by the model order next-h returns), date-clustered t.
Material: Brier skill >= +1% AND AUC >= 0.53, both halves; for rank IC mean >= 0.03 with t >= 2 (clustered by date), both halves.

## F4 — Fundamental anchor for gold coin / 18k gold: does the bubble (premium over intrinsic value) mean-revert?
Intrinsic coin = gold oz (USD) x free USD (IRR) x 7.3224 g x 0.900 / 31.1035. Intrinsic 18k per gram = oz x USD x 0.750 / 31.1035.
Bubble b = price / intrinsic - 1. Test: does today's bubble predict the next 5/20-session change in the bubble and the coin's own return, vs a random walk (zero) and vs AR(1) fitted walk-forward?
Material: OOS R^2 >= 2% on the coin return (not only on the bubble), both halves.

## F5 — Cross-asset lead-lag (weekly): does the free-market USD, gold oz, or Brent lead TEDPIX?
Target: TEDPIX log return over the next 1/4/13 weeks. Benchmark: expanding historical mean. Candidate: OLS on lagged 4- and 13-week returns of USD, oz, Brent (+ own lag).
Expanding window, burn-in 260 weeks, purge h. Metric: OOS R^2 (Campbell-Thompson), Clark-West test.
Material: OOS R^2 >= 1% at 4 or 13 weeks, both halves. Low power is expected (about 15 years, overlapping targets): a negative result is reported as "not detectable with this sample", not "no relation".

## Not run in this phase, and why
- Deep learning (LSTM/Transformer): with about 3000 daily bars per series and no proven signal in simpler models, a deep model would mostly fit noise; revisit only if F3 shows a pooled signal worth more capacity.
- Fundamentals for Iranian stocks: no point-in-time financial-statement history in the repo (Codal not automated). Inventory gap, not testable.
- Macro (CPI, M2, oil exports): no automated series yet (Economic Intelligence thread). Only the market proxies above.

## Clarifications written after F1 ran and before F2-F5 were run (2026-12-08)
- F2 loss form: QLIKE = ln f + y/f (identical differences to y/f - ln(y/f) - 1, and defined when y = 0). "Material >= 2%" is read as a mean QLIKE gain >= 0.02 nats vs EWMA, pooled over assets, for at least one horizon.
- F2 pooled significance: t over assets of each asset's mean loss difference (assets are cross-correlated; stated as a caveat), plus per-cell Diebold-Mariano with BH.
- Return clipping: daily log returns beyond +-0.5 are treated as data errors and set to 0 (applies to all models and the benchmark equally).
