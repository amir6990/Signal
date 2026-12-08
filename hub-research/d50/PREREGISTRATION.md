# Directive 50 — forecasting phase 2: pre-registration (2026-12-08, written before any G-result)
Follows d49 (phase 1). Order chosen as recommended in the phase-1 doc (Amir said "continue" without picking; recommended order applied).
Same rules as d49: walk-forward only, purge = horizon, BH q=0.05 within each experiment, both halves of the OOS period, gross scoring, no profit claims.
Honesty note: d49/F2b already looked at range coverage on the full sample (exploratory). G1 is therefore confirmatory on the SAME history, not on unseen data; the only truly unseen test is the forward ledger once the app records ranges.

## G1 — calibrated scenario ranges (P1)
Target: h-session log return, h in {5, 20, 60}. Classes: stock, gold, fx, index (funds in G3).
Models: GAUSS (EWMA sigma x +-z), FHS-OWN (EWMA x the asset's own past standardised-return quantiles; d49/F2b), FHS-POOL (EWMA x quantiles of standardised returns pooled over all assets of the class, data up to t-h only), FHS-POOL-W (FHS-POOL with the width additionally scaled by the asset's trailing 250-session variance ratio VR_h = var(h-sum)/(h var(daily)), capped [0.5, 3]).
Burn-in 750 sessions per asset; quantiles refreshed every 250 sessions.
Metrics: coverage of the 80% and 95% intervals; pinball (quantile) loss at q = 0.025, 0.10, 0.90, 0.975, averaged (lower = better).
Promotion of a range model for a class x horizon: |coverage - nominal| <= 2.5 pts at BOTH 80% and 95%, in BOTH halves, AND mean pinball loss lower than GAUSS with a date-clustered (by month) bootstrap p < 0.05 after BH over class x horizon x model cells.
Choice rule (fixed now): among promoted models in a cell, use the one with the lowest pinball loss; if none is promoted, the app shows no calibrated range for that cell (only the engine's levels, labelled uncalibrated).

## G2 — end-of-correction hazard (P3): does a model beat the d47/E1 lookup table?
Event: as in d47/E1 (drawdown from running peak >= 10%, close >= 5% above the episode trough). Outcome: new low below that trough within 40 sessions.
Benchmark: E1 table = P(new low | depth tercile x tau tercile), estimated on training data only (expanding, by calendar year).
Candidate: ridge-logistic on [depth, log tau, bounce size, sessions since trough, vol20/vol120, r5, TEDPIX drawdown from its 250-day high, TEDPIX r20, free-USD r20, value-traded z]. Assets: stocks >= 1000 bars + gold/fx + TEDPIX.
Walk-forward by calendar year, purge 40 sessions. Metric: Brier skill vs E1 table, AUC; cluster bootstrap by month.
Promotion: Brier skill >= +2% vs E1 table (fw materiality bar), BH, both halves. Otherwise E1 table stays the context source.

## G3 — funds by type (P4)
Universe: funds with >= 500 bars, grouped by ftype: fixed, equity (+sector, mixed), gold (+silver, commodity), other.
fixed: target = next-20-session return; candidate = trailing-20 return (yield persistence) and trailing-60/3; benchmark = fund's expanding mean 20-session return. Metric OOS R2 (Campbell-Thompson) pooled + per-fund win share. Promotion: OOS R2 >= 2%, both halves, BH, win share >= 60%.
equity / gold groups: direction over 5/20 sessions; candidates = the d49/F3 models (MOM, REV, RIDGE) plus, for gold funds, the gold-coin 5/20-session return; benchmark = per-fund climatology (d49 showed group climatology is too weak a benchmark for funds). Promotion as d49/F3 with per-fund climatology: Brier skill >= +2%, AUC >= 0.53, BH, both halves.
Robustness (required for any equity-fund pass, as d49/F3c): exclude limit-lock days and enter one session later.
