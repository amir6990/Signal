# Directive 37 — results: fixed vs adaptive edge (stocks, h = 20)
Run 2026-12-01 after PREREGISTRATION.md. Record: AMMIM `stock`, T1, OOS 2023-03-13 → 2026-10-24; arms evaluated from 2024-04-30 (534 dates). **Exploratory on history** (this record was seen in d35); nothing live was changed.
Raw output: RESULTS-raw.txt. Code: dump37.js (record), arms37.js (arms, sensitivity, Monte Carlo).

## Answer
Re-setting the edge from resolved past trades did **not** predict better. D1 (adaptive q − fixed q) = +0.01 % per trade, p 0.31; D2 (adaptive θ − fixed θ) = +0.17 %, p 0.27; BH q 0.47 for both. Both fall inside what adaptation produces by chance when the scores carry no information (Monte Carlo 2: 95th percentile 0.10 % and 0.36 %). The edge-off switch (D3) never fired, so it equals the fixed rule: decay of the rank edge was not seen in this window.

## What the sensitivity grid shows
- **Rank cut (top q % of scores per date):** positive for every q from 5 % to 50 %, excess 0.9–1.3 % per 20-session trade after 2.2 % cost, p ≤ 0.002 on the whole window; holdout p < 0.06 for q ≥ 10 %. Plateau. Random-entry null: top 20 % observed 1.24 %, null 95th pct 0.09 %, MC p 0.0005.
- **Fixed threshold (score ≥ θ):** peak at θ = 0.2 (1.21 %), fading to 0.38 % at θ = 0.4 (the live rule; p 0.15, random-entry MC p 0.054) and ≤ 0 at θ ≥ 0.5. The edge lives in the middle of the score range, not at the extreme. θ = 0.4 sits on the falling side.
- Reason adaptation adds nothing here: the rank cut already re-calibrates itself every date (it moves with the score distribution), so there is little left for a second layer to fix. A fixed θ is the fragile form.
- A-q chose q = 5–10 % in 74 % of dates but gained nothing over 20 %.

## Risk (Monte Carlo 3, block bootstrap of the sleeve sequence)
Max drawdown median / 95th: F-q 18.9 % / 35.2 %; A-q 18.2 % / 34.1 %; F-θ 8.9 % / 17.1 % (fewer trades: picks on only 345 of 534 dates). P(loss over 250 sessions): F-q 9.8 %, A-q 8.7 %, F-θ 3.8 %. Returns in this record carry survivorship bias (delisted shares absent) and are not an expected return.

## Limits
Single family and horizon; one history; holdout already seen; 534 dates with overlapping 20-session trades (block 20 respects that, but independent outcomes are far fewer); survivorship bias. A rule such as «adaptive θ» is not rejected for good: it is not shown. Confirmation can only come from the live register.

## For the user's decision (not applied)
1. The ≥ 0.4 score cut is the weakest form of the edge; the rank form is the robust one (already shown as «top 20 %» in the Forecast Center).
2. No change to central.js brakes (they use the relative P(down) − P(up) ≥ 0.10 and the base-rate rules, not the 0.4 cut).

## Forward test started (H-RANK) — 2026-12-01
- Pre-registered before the first record (see PREREGISTRATION.md, section H-RANK). Code: `Hub.ammimlive.rankLog / rankGrade / rankStats` (store `hub.amrank.v1`), shown in AMMIM → «پایش زنده و H-ECM».
- First forecast recorded on the PC (desktop 1.0.7): date 2026-11-30 (1405/09/09), 547 shares, model version 1. First grading is possible after 20 more sessions; the first decision (look 1) needs 10 non-overlapping 20-date blocks = 200 graded dates.
- Logging happens each time the AMMIM rescore runs; on the desktop that is after every successful «به‌روزرسانی همه» (and from the AMMIM tool). Days without an update are missing.
- Mechanics tested (17 checks incl. independent recomputation of the day's means; null register false-confirm ≈ 2–3 / 40 at α = 0.025).
- Bug found on the real data and fixed before the record counted: a single share with a later bar had decided the forecast date (record empty); the date is now the one most shares share.
