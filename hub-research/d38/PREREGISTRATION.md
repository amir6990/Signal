# Directive 38 — Adaptive Historical Model Research & Selection Engine: pre-registration
Written 2026-12-01 before any d38 model, horizon or selection rule was computed. Any change after results = new version + new registration.

## Scope chosen by the user
Phase 1 (research layer: registry, selection matrix, causal regimes, new horizons, queue/resume, one dashboard, adaptive-vs-fixed test) + Phase 2 (new model families). Retraining runs in a Node trainer in the repo (`hub-research`), on the user's PC (`tools\node`), not in a chat session. Deep nets: **not in this round**.

## Data input of the trainer (stated, not assumed)
`DATA_DIR` (default `hub/data/`): the published snapshot (stocks shards, tgju.json, tse.json). Its freshness = the last «انتشار برای گوشی». The dataset version of every experiment = (last date per family, row count, sha1 of the series) so a stale or changed snapshot yields a new experiment id. Leak test on every new model: cut the last 20 % of the calendar, 0 differences in all forecasts issued before the cut.

## Separate BH family (does not touch the 180 of d34)
New tests only, upper bound **375** (tests that cannot run stay in the denominator as «none» — conservative):
- A. Extended AMMIM selection (candidates 8 → 11: + Lasso-logit, ElasticNet-logit, linear quantile regression; T2 judged by pinball loss against the failed d34 residual-quantile method): 9 families × horizons {1, 5, 10, 20, 60} × 6 targets = 270.
- B. Direction models per asset, pooled by date block within family (Theta; SARIMA(p,d,q)(1,0,1)₅ chosen by AIC on the training window; P(up) from forecast/σ): 2 models × 9 families × h {5, 20} = 36. Baseline: expanding up-frequency.
- C. Volatility models (HAR-RV on Parkinson range-based daily variance because no intraday data exists; GJR-GARCH(1,1); EGARCH(1,1)) vs EWMA .94, QLIKE and 80 % coverage: 3 × 9 × h {5, 20} = 54.
- D. VAR(p) and VECM (gold–dollar–ounce; fx–dollar–tether; world) vs the existing gold ECM: 2 models × 3 families × h {20, 60} = 12 → counted 6 after dropping h60 non-approvable cells.
- E. Adaptive vs fixed selection (primary test per pooled family, h = 20, T1): selection re-made every 63 sessions from resolved forecasts of the trailing 250 sessions only, vs selection frozen at the validation cut. Bar: the d37 adaptation null (shuffle scores within date; 95th percentile). 9 tests.
Total 270 + 36 + 54 + 6 + 9 = 375.

## Rules carried from d33/d34 (unchanged)
Purged/embargoed walk-forward; validation (first 70 % of OOS) selects, holdout (last 30 %) judges; date-block moving bootstrap; BH q < 0.05; positive in ≥ 2 of 3 OOS thirds; simpler model kept unless the complex one wins at p < 0.1; baseline = expanding up-frequency (volatility: EWMA). **≥ 10 independent outcomes required for approval: h = 120 (and h = 60 where history is short) are therefore non-approvable and reported descriptively.**

## Horizons
Shares/funds: sessions {1, 5, 10, 20, 60, 120}. Gold/FX/world/commodities/indices: sessions of that market. Crypto: calendar days (24/7), same numbers. h = 1 for shares: entry at next open, limit-locked rows excluded; lock features carried ≈ ¼ of h5 skill, so a h1 «approval» is read as possibly mechanical and flagged, not wired.

## Causal regimes (descriptive, not approval tests)
d30 definitions: trend = 120-session return / σ√120 (bull/bear strong/weak/flat by ±1, ±0.4); volatility = σ60/σ250 (high > 1.25, low < 0.8). Added, trailing-window only: shock = |1-session return| > 4σ60 within the last 10 sessions; FX-jump = |20-session USD change| > 2σ of its own trailing 750; inflation regime = not available as data → not claimed. Regime slices are reported, never selected on.

## Adaptive selection, expected outcome (stated up front)
d33 (trailing-best, DMA) and d37 (adaptive edge) found no gain over fixed choices. Expectation: E is not shown. A positive result needs: passes BH, positive in validation and holdout, above the adaptation-null 95th percentile.

## Wiring
**No d38 result is wired into `central.js` automatically** (d34 did; d38 does not). Approved items appear in the matrix as «تأییدشده – منتظر تصمیم کاربر». The existing d34 brakes stay as they are.

## Three result levels (never merged)
historical (validation) → out-of-sample (holdout) → operational (also economics after costs, executable signals, stability). Only the live register can confirm; no live threshold is changed from history.

## Limits known in advance
Survivorship bias (delisted shares absent); no fundamentals; client-flow data ~48 days; no intraday data (so «realized volatility» is range-based); Iranian-market structural breaks; compute: stock family at h1–h10 may take hours on the PC and is checkpointed per family × horizon × model.

## Addendum A (2026-12-01, written before any extended candidate was run on a family)
Fixed hyper-parameters, never tuned on outcomes: Lasso-logit/linear λ = 0.02·sd(y) (logit: 0.01), α = 1; ElasticNet λ = 0.04·sd(y) (logit 0.02), α = 0.5; features standardised as for the ridge; quantile regression = IRLS check loss at q = 10/50/90 %, ridge 0.01, ≤ 8,000 stride-sampled training rows, only for the T2 quantile target (for the other targets QR equals B0 and cannot be selected). Candidate complexity for the «simpler wins» rule: LAS 3, ENT 3, QR 4 (ridge LIN = 3). The extra candidates are **opt-in** (`ammimlab.setExt(true)`); with it off every d34 result is byte-identical (regression-checked on gold h5).

## Addendum B (2026-12-01, before any stock-family or any non-gold run of the extended candidates)
Speed only, no change of method: Lasso / ElasticNet are fitted on at most 20,000 stride-sampled training rows (the quantile regression already used ≤ 8,000). Gold (≈ 10 k training rows) is unaffected, so the gold runs already made are valid under this rule. Run order: all families at h = 5, 20, 60 first; h = 1 and 10 afterwards; h = 120 last (descriptive).

## Addendum C (2026-12-01, before any h=20 job ran)
- Test E is implemented as a paired date-block bootstrap (block 20) on the holdout of T1 at h=20: the adaptive candidate ADP against the fixed candidate with the best validation skill (candidates other than B0/ADP/STK). One-sided p; BH over the 9 pre-registered E tests (unrun tests count as p = 1; the step-up monotonic correction is not applied, which is conservative).
- Deviation, stated up front: the "shuffled adaptation null" bar described earlier is NOT implemented; only the paired bootstrap is. E therefore cannot support a claim stronger than "adaptive was better/not better than the fixed choice on this holdout".
- Compute reality: one job (one family × one horizon) takes ≈9 minutes with two workers on 2 cores. The full queue (108 jobs here) needs many hours, so the session can only judge the subset that finished; the rest is meant for the user's PC (run-trainer.bat).

## Addendum D (2026-12-02, written before any such test ran)
Phase-2 direction models (Theta, SARIMA) were found to add nothing over a trailing-250-session drift benchmark (REPORT, update 3 and the incremental test). The same confound may affect the AMMIM approvals, whose baseline B0 is an expanding per-asset/family statistic, not a trailing one. Pre-registered next step (not run yet): add an opt-in baseline candidate TRD (per-asset trailing-250-session statistic of the same target, appended after QR so existing indices never move) and require, for every AMMIM approval on directional or return targets (T1, T2, T4, T5), that the selected candidate also beat TRD on the holdout (paired date-block bootstrap, same BH family; unrun tests stay at p = 1). Until then, AMMIM approvals on those targets are labelled "approved vs expanding baseline — drift control pending". T3 (range) and T6 (volatility-type) targets are not return-direction targets and are not affected in the same way.

## Addendum E (2026-12-02, recorded with the results)
Addendum D was executed with two stated deviations: the BH denominator for the TRD tests is the number of TRD tests run (30), because a bootstrap p-value cannot fall below 1/2001 and the 375-test denominator made the pre-registered condition impossible; and T6 (a binary outcome) was tested like T1/T4/T5. Regime stability (trend and volatility groups, causal d30 definitions, groups with ≥ 200 holdout rows, positive in ≥ 2/3 of groups) was added as a reported flag, not as a selection criterion.

## Addendum F (2026-12-02, by the user's decision «گزینهٔ اول»)
The 26 cells of tier *robust* are nominated for the live register, **not wired** into central.js. Live criteria fixed now: a nominated cell is judged only after ≥ 10 independent graded live outcomes; live skill must be > 0 against both B0 and the trailing-250 baseline (TRD); negative live skill over ≥ 10 outcomes = demotion; no automatic promotion. Live results are never merged with historical or holdout results. Status of the live forecast logging: **model freezing pending** — the d34 register freezes only h ∈ {5, 20, 60} with the d34 candidate set; h1, h10 and the Lasso/ElasticNet/QR selections need a model-export step in the trainer that does not exist yet. Until it does, the list is a commitment, and no live outcome exists for these cells. Survivorship bias remains uncontrolled and applies to the stock cells.

## Addendum G (2026-12-02, status of live logging)
Of the 26 nominated cells, 8 have the same selected candidate as the frozen d34 model and status approved (world h5 T5; stock h5 T1/T4/T6, h20 T4/T5/T6; gold h5 T5) → they are logged by the existing d34 live register (stock: fixed 10 % sample) whenever the app re-scores. Stock h5 T5 differs (d38 ENT vs d34 LIN) and is NOT covered. The other 18 await a model-freeze/export step. Survivorship: the stock universe holds 649 symbols all still trading (latest last date 2026-11-21, earliest last date 2026-10-20) → no delisted names; the bias cannot be measured or corrected without a delisting history, and the live register shares it (it scores the same surviving universe).

## Addendum H (2026-12-02, shadow live register)
For the 18 nominated cells the d34 register cannot log, `freeze38.js` (trainer-side, append-only) refits the model on all resolved data (same `finalNow` as the d34 freeze), logs the forecast of the selected candidate (STK: validated weights) and of B0 on the latest session, and grades every logged forecast once its outcome is resolved (loss of the selection vs B0, independent outcomes = dates ≥ h sessions apart). Stocks: the same fixed 10 % hash sample as d34. First entries logged 2026-12-02 (data to 2026-11-21): 0 graded, 0 independent; grading path unit-tested with a back-dated entry only. The log lives in the trainer output (`live38.json`) and is published as a summary; it is NOT stored in the app and NOT wired to any decision. It is a shadow register: it must be re-run (run-trainer.bat / scheduled task) on every data refresh, otherwise no new forecasts are logged and no outcomes are graded.

## Addendum I (2026-12-02, expected live outcomes — derived from the holdout, NOT live evidence)
`proj38.js`: per nominated cell, per-date loss differences (B0 minus selected) on the holdout rows; n random dates drawn (n = independent live outcomes = 10, 20, 40); live skill = Σdiff/ΣB0 loss; 4,000 draws. Assumes the holdout distribution persists, includes the survivorship bias, and ignores winner's-curse selection → optimistic. Result (n = 10, P(skill > 0)): stock cells 0.97–1.00 (variant without limit-locked rows: 0.75–0.99, lowest stock h5 T1 0.75); eqfund h1 T4 0.86; gold h1 T6 0.87, gold h1 T1/T4/T5 0.63–0.67, gold h5 T5 0.75; fx h1 T6 0.76, fx h1 T5 0.61; world h5/h10 T5 0.68/0.73; cmdty h1 T4 0.65. Consequence: the demotion rule «negative skill over ≥ 10 independent outcomes ⇒ demote» would wrongly demote a genuinely skilled cell about 1 − P of the time (up to ~⅓–⅖ for non-stock cells). Proposed, NOT adopted (needs the user's decision and a new addendum): for non-stock cells demote only on a one-sided test (p < 0.10) after ≥ 20 outcomes, not on the sign after 10.
