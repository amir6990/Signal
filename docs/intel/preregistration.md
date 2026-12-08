# Early-warning detectors: pre-registration (v0.1, 2026-12-08)

Status: draft for Amir's approval. Once approved, thresholds are frozen for the first validation run.
Any change after that is a new version, logged here with its date and reason, and validated again from scratch.

## Data
Weekly bars already in `hub.longview.v1` (cloud engine, TSETMC / TGJU / Yahoo):
TEDPIX 938 wk (2008-), equal-weight index 663 (2014-), free USD 782 (2011-), USDT 307 (2020-), EUR 753, AED 742,
Emami coin 869 (2010-), 18k gold 697 (2013-), gold ounce 2451 (1979-), Brent 1078 (2006-), BTC 857 (2010-), index/USD 783.
To add (reachable from GitHub Actions, no key, probe 2026-12-08): FRED DTWEXBGS (broad dollar), DGS10, VIXCLS, BAMLH0A0HYM2, T10YIE.

## Detectors (thresholds fixed)
| id | Fires at week t when | Min history |
|---|---|---|
| D1 price break | abs(weekly log return) > 2.5 x sd of the previous 52 weekly returns (t excluded) | 52 wk |
| D2 regime change | the central engine's medium-horizon trend state (Hub.central rule, unchanged) flips | engine minimum |
| D3 dislocation | abs(z) >= 2 for the 52-week z-score of a ratio: USDT/free USD, coin/18k gold, coin/(ounce x free USD), TEDPIX/free USD, free/official USD (official is manual) | 52 wk |
| D4 volatility shift | 4-week realised vol > 90th percentile of the previous 104 weeks | 108 wk |
| D5 macro surprise | abs(actual - AR(1) forecast) > 80th percentile of that model's past abs errors (macroeval walk-forward) | 30 forecasts |
| D6 news intensity | 7-day topic count k with Poisson P(X >= k) < 0.01 given the 8-week weekly mean, and >= 2 distinct Tier A/B outlets in the cluster | 8 wk archive; validation needs 26 wk |
| D7 confluence | 2+ detectors fire on assets linked in the transmission map within 10 trading days | derived |

Levels: Watch = 1 detector. Elevated = D7, or any detector with a Tier A source. Alert = Elevated and a held position or open opportunity is exposed (weight from Hub.portfolio.positions()).

## Validation (fixed before looking at results)
- Target: a "major move" at week t+k (k = 1..4) = abs(4-week forward log return) in the top 10% of that series' own history.
- A signal is a hit if a major move starts within 1-4 weeks after it, in the same series or a series linked by the map.
- Baselines a detector must beat:
  1. Unconditional base rate of a major move in a random 4-week window.
  2. Volatility clustering: "last 4 weeks' realised vol in its top decile". Big moves cluster, so D1 and D4 will look good against baseline 1 by construction. A detector is called early warning only if it beats baseline 2.
- Pass rule: >= 30 signals, precision >= 1.5 x baseline 2 precision, one-sided binomial p < 0.05, and the pass holds separately in 2008-2019 and 2020-2026.
- Also reported, not gated: recall, median lead in weeks, false alarms per year, direction agreement with the map's prior sign.
- A detector that fails stays visible as "unvalidated" with its numbers, or is switched off. It never produces an Alert on its own.
- Multiple testing: 7 detectors x ~12 series. Results are reported with a Holm correction across all cells.

## Run 1 results (2026-12-08, data to 2026-12-07)
Script: `node scripts/intel/backtest.mjs` → `docs/intel/backtest-result.json`. 48 detector-series cells.

**No detector passed.** No cell reached 1.5× the volatility-clustering baseline with a Holm-adjusted p below 0.05 in both periods.
Best ratios to baseline: D7 confluence on TEDPIX 1.28 (38 signals, 82% vs 64%), D3 coin/(ounce×USD) 1.28 (37 signals), D1 gold ounce 1.22 (61 signals).
D2 trend flips are worse than the baseline (ratios 0.0–0.56): a flip usually comes after the big move, not before it.

Deviations from the pre-registration, stated openly:
- D2 uses a weekly approximation of the medium trend rule (close vs 10- and 40-week averages), not the central engine's daily rule. The engine's rule needs daily bars that are not in the published history.
- D4 is identical to baseline 2 by construction (both are "4-week volatility in its top decile"), so it cannot pass. It stays as a volatility-regime flag, not an early-warning signal.

Exploratory, not pre-registered and not evidence: after up-shocks (D1), TEDPIX rose over the next 13 weeks 78% of the time and coin 73%. But the unconditional 13-week up-rates are 66% and 71%, and most shocks are upward (34 of 40, 33 of 41), so this is close to inflation drift.

Consequence for the product: detectors D1–D4 and D7 ship as "unvalidated" context flags. None can raise an Alert on its own. D5 (macro surprise) and D6 (news intensity) are untested until their data exists.
