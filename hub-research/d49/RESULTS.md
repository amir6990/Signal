# Directive 49 — phase 1 results (2026-12-08)
Pre-registration: PREREGISTRATION.md (committed before results). Scripts: f1.js f2.js f2b.js f3.js f3c.js f45.js; outputs fN-results.json. Gross skill, no costs; no profitability claim.
| Exp | Question | Result | Promoted |
|---|---|---|---|
| F1 | Gann day counts / Fibonacci time / cycle windows mark turns? (665 series, 67,134 windows, app's own code) | Pooled excess turns +1.7% vs chance (CI -3%..+7%); no class survives BH; best (peak-short +13%) unstable | No |
| F2 | Vol models beat EWMA? (611 series, 1/5/20 sessions, QLIKE) | GARCH h20 +0.035 nats, wins 58% of assets (<60%); HAR/ENS strong on gold/FX/index (all assets) but blow up on fixed-income funds; MS2 loses | No (per-class gold/FX/index = candidate for confirmation) |
| F2b | Calibrated ranges (exploratory) | Gaussian 95% bands cover only 64-69% at 20-60 sessions for stocks/index; FHS (EWMA x empirical z-quantiles) 94-98% for gold/FX/index, 84-89% stocks | Exploratory; use for ranges after forward check |
| F3 | Direction per class x 5/20/60 vs climatology | No BH pass vs group climatology except funds, which is explained by per-asset climatology (fixed-income NAV). Stock rank IC 0.15 (5d) collapses to ~0 once limit-lock days are excluded and entry skips a day (f3c) => price-limit queue mechanics, not an edge. OOS for stocks is only 2025-2026 | No |
| F4 | Coin / 18k bubble over intrinsic predicts returns? | No (OOS R2 < 0). 18k bubble "reverts" (R2 0.3) but price does not move: asynchronous quotes, not an edge. Coin bubble now +1.7% vs 10.5% mean | No |
| F5 | USD/oz/Brent lead TEDPIX (weekly)? | Cross-asset adds nothing over own lags. TEDPIX own-lag AR: OOS R2 5.7% at 1 week (both halves, CW t 3.1, BH pass); 4w R2 3.3% fails BH; 13w negative | Yes: TEDPIX 1-week own-lag model (index level; partly stale-price autocorrelation) |
Note: pre-registered coin intrinsic formula double-counted fineness; corrected (8.133 g x 0.900). A constant scale factor: no effect on tests.
