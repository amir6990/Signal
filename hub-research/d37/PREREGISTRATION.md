# Directive 37 — «Fixed vs adaptive edge»: pre-registration
Written 2026-12-01 before any adaptive arm was computed. Any change after results = new version + new registration.

## Question (the user's idea, stated so it can be tested)
When past data is used to forecast, should the *edge* (the cut that decides which forecasts are acted on) be re-set over time instead of fixed — and does that predict better?
Challenge recorded before the test: an edge changed after seeing outcomes is overfitting. The only legitimate form is a **pre-specified rule that re-sets the edge using resolved past trades only** (nested walk-forward), scored on trades that come later. That is what is tested here.

## Status of the data (honesty clause)
The d34/d35 walk-forward record (stocks, h = 20, shares, 2023-03 → 2026-10) was already seen in d35 (fixed ≥ 0.4 rule, top-20 % rule). Everything below is therefore **exploratory on history**. Confirmation can only come from the live register on future data. No live brake or threshold is changed by this study; the decision is the user's.

## Definitions
- Record: AMMIM family `stock`, T1, h = 20, selected candidate's score s = P(up) − P(down); one row per (rebalance session c, asset).
- Trade: enter at next session's open, exit at close of t+h. Not executable if limit-locked at t or t+1. Cost 2.2 % per round trip (1.2 % + 2 × 0.5 %).
- Edge of a rule on date c = mean net return of its picks − mean net return of all executable entries on that date (excess). A date's excess is known only when its trades resolve (c + 20 sessions).
- Rules (picks on date c): θ-rule: s ≥ θ. q-rule: top q % of s among executable entries.

## Arms
| id | rule | how the parameter is set |
|---|---|---|
| F-θ | θ-rule | fixed θ = 0.4 (the live rule) |
| F-q | q-rule | fixed q = 20 % |
| A-θ | θ-rule | θ ∈ {0.1, 0.2, 0.3, 0.4, 0.5}: at date c choose the θ with the highest mean excess over resolved dates in the trailing 250 sessions (strictly c' ≤ c − 21); ties and < 200 resolved trades → 0.4 |
| A-q | q-rule | q ∈ {5, 10, 20, 30, 50} %: same selection; fallback 20 % |
| G-q | q-rule, q = 20 % | **edge-off switch**: trade only when the trailing-250 excess of the fixed q = 20 % rule (resolved dates only) is > 0; otherwise no trades (excess counted as 0) |
Evaluation window: from 271 sessions (250 trailing + 21 lag) after the first record date → end of the record, so every adaptive arm has a full trailing window. Fixed arms are evaluated on the same dates. (Clarification written before any arm was computed; the dump of the record had started but nothing was evaluated.)

## Tests
Primary (2): D1 = A-q − F-q, D2 = A-θ − F-θ; statistic: mean per-date excess difference; one-sided moving-block bootstrap over dates (block 20, 2,000 resamples). Secondary (1): D3 = G-q − F-q. BH over the 3 tests, q < 0.05. Holdout (last 40 % of OOS dates) reported separately; selection is already frozen by rule, nothing is tuned on it.
Reading rule: "adaptive is better" only if D passes BH **and** is positive in both the validation and holdout parts **and** beats the Monte Carlo null below. Otherwise: not shown.

## Sensitivity of the edge (what the user asked to see)
Grid θ ∈ {0, 0.1, … 0.6}, q ∈ {5, 10, 20, 30, 40, 50} %. For each point: excess, block-bootstrap p, positive share of half-years. Classified **plateau** if ≥ 3 adjacent points have excess > 0 with p < 0.10 in both validation and holdout, **spike** otherwise.

## Monte Carlo (robustness only, never approval)
1. Random-entry null: on each date draw the same number of picks as the rule uses, uniformly from executable entries; 2,000 replications → distribution of mean excess; reports where each fixed rule sits.
2. Adaptation null: shuffle s within each date (destroys any edge, keeps the cross-section and returns), run A-q − F-q and A-θ − F-θ, 200 replications → the difference one gets from adaptation alone by chance (selection noise). D1 and D2 must exceed its 95th percentile.
3. Sleeve-sequence bootstrap (block 20 over dates) of the arm equity → distribution of max drawdown and of the 250-session return; P(loss over 250 sessions).
Price paths are never simulated as a forecast.

## Not done here
Gold / fx / crypto families (power too low, d34), h = 5 and 60, any change to central.js brakes, any use of data after 2026-10-24 in the record.

---
# H-RANK — confirmatory forward test (future data only). Written 2026-12-01, before the first forecast was recorded.
**Hypothesis.** Among executable Iranian shares, the 20 % with the highest AMMIM score (P(up) − P(down), h = 20, frozen models of the day) earn a higher mean net 20-session return than the average executable share issued the same day.
**What is recorded.** Every session on which the application rescores, the whole cross-section of share scores (all shares with a complete forecast on the latest bar; a cross-section of < 100 shares is refused) is stored in `hub.amrank.v1` before any outcome exists. One record per forecast date (idempotent). Model version `ver` is stored with each date.
**Grading.** When 20 bars have passed for ≥ 80 % of the recorded shares: entry at the next bar's open, exit at the close of t+20 (each share's own bars, as in the history), cost 2.2 % round trip, not executable if limit-locked at t or t+1. Shares without a bar 20 later at grading time are not graded (suspended / delisted → excluded; the count is not tracked, which is a survivorship limit).
**Edge.** Mean net return of the picks − mean net return of all executable shares that date.
**Primary rule:** top 20 %. **Secondary (reported, not used for the decision):** top 10 %, top 50 %, score ≥ 0.2, score ≥ 0.4 (the rule in use).
**Test.** One-sided moving-block bootstrap over forecast dates (block 20), centred. Two pre-registered looks: **look 1 at 10 non-overlapping 20-date blocks (200 graded dates), look 2 at 23 blocks (460 graded dates)**; α = 0.025 at each (total 0.05). Before look 1 nothing is concluded. Verdict at a look: *confirmed* if p < 0.025 and mean > 0; otherwise *not confirmed* (not the same as "no edge").
**Power (from the history, stated honestly).** Historical edge 1.28 % per trade, SD of a 20-date block mean 1.22 %: ≈ 6 blocks give 80 % power if the true edge equals the historical one; ≈ 23 blocks if it is half of it (likely, because the historical value was selected). Look 1 is therefore a test of a large effect; look 2 of a half-size effect.
**Adaptation question (the user's idea), forward form.** The log keeps scores and per-share returns, so at look 2 the adaptive-q and fixed-q arms of this study can be re-run on future data only, with the same rules and the same Monte Carlo null (script arms37.js).
**Allowed to change meanwhile:** nothing in the rule. If the models are refit (monthly), the new version is recorded; results are reported pooled and per version. No decision may use the register before look 1; no live threshold changes because of it.
**Limits.** Dates the application did not run are missing (independent of outcomes, but not random); overlapping 20-session trades make dates dependent (block 20 respects that); costs and limit-lock rules are the history's, not the broker's.
