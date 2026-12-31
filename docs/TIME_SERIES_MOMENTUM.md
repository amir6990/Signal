# Time-series momentum (Moskowitz, Ooi, Pedersen 2012) on Iranian data: test plan and result

Amir, 2026-12-28: read the paper, and if the method is not yet in the calculations, include it; he has heard that it works well in Iran.
The part down to the line was written and committed before any result on Iranian data was seen.

## What the paper does

T. J. Moskowitz, Y. H. Ooi, L. H. Pedersen, "Time series momentum", Journal of Financial Economics 104 (2012) 228–250.

- **Rule (section 4):** at each month end look at the instrument's own return over the past 12 months in excess of the risk-free rate. Positive: long for the
  next month; negative: short. No month is skipped. Position size 40% / σ, σ being the annualised volatility from exponentially weighted squared
  daily returns with a centre of mass of 60 days, known one period earlier (section 2.4).
- **Evidence:** 58 liquid futures and forwards (24 commodities, 12 currency pairs, 9 share indexes, 13 government bonds), 1985 to 2009. All 58 have a positive result, 52 of
  them significant at 5%. Returns continue for about 12 months and partly reverse afterwards. Sharpe ratios are gross of cost.
- **Not in it:** single shares (they chose liquid futures to avoid stale prices), a market without short selling, daily price limits, or
  inflation of 30 to 45%.

## Was it already in the calculations?

| Place | What is there | The paper's rule? |
|---|---|---|
| Daily buy ranking (`desk/replay.py` features) | own return over 1, 5, 20, 60 and 120 sessions divided by volatility, distance to the 250-session high and low | partly: up to 6 months, no risk-free rate, as inputs of a model |
| Weekly medium-term list (`docs/MEDIUM_TERM.md`) | the same inputs plus flows; tested by itself: `rev250`, the *lowest* 250-session returns | no; the 12-month return entered only as a reversal rule across shares |
| Research of 2026-12-13 | "momentum" across shares (rank against other shares), 20 and 60 sessions: no edge after cost | no: cross-sectional, not each share against its own past |
| Gold, dollar, crypto (`docs/ASSET_SIGNALS.md`) | `MOM60`, `MOM120`: nominal 60 and 120 day returns, checked daily | partly: shorter, no risk-free rate, no volatility scaling |
| Finance Hub (`hub/js/data/tradebank.js`, rule `evidence`) | cites this very paper, but uses a 120-session nominal return and a 55-day breakout | no |

So: pieces of the idea, never the rule itself. New here: 12 months, the excess over a dated Iranian risk-free rate, volatility scaling, one month held.

## Test plan (fixed in advance)

**Risk-free rate:** the highest one-year deposit rate allowed to banks, by the date it took effect. Simple interest over the period.

| From | Rate | Source |
|---|---|---|
| before 2011-03-21 | yearly average, 11.6 to 13.3% | World Bank, WDI, FR.INR.DPST |
| 2011-03-21 | 12.5% | Money and Credit Council, decision for 1390 (dolat.ir, 2011-03-17) |
| 2012-01-25 | 20% | the council left deposits to the banks on 1390/10/20; 20% is the ceiling it set the same day for participation papers |
| 2014-06-24 | 22% | council decision of 1393/4/3 |
| 2015-05-06 | 20% | council decision for 1394 |
| 2016-02-17 | 18% | council decision of 1394/11/27 |
| 2016-07-06 | 15% | council decision of 1395/4/8, in force 1395/4/16 |
| 2020-07-18 | 16% | central bank circular 99/126642 |
| 2023-01-30 | 20.5% | central bank circular of 1401/11/10; unchanged when the central bank spoke on 2026-11-24 |

Real yields on government paper and fixed-income funds have been higher in recent years, so every main result is repeated with 0 and with 10 points more.

**Changes the market forces:** long or out, never short (a losing trend means cash at the risk-free rate; for reading only, the paper's long-short
version is computed too). Decision at the close of session t, purchase at the next close, no purchase in a full buy queue or a halt, a sale waits for the
end of a sell queue or halt. Cost per round trip 1.25% for shares and indexes, 2% for gold and currencies. The panel holds shares that were later delisted.
"12 months" is a calendar year back, so sessions lost to a closed market do not stretch it. Sessions on which only a few funds traded are left out.

**Test 1, single shares (main).** Every session from 1390/01/01, among the desk's liquid names: listed are the shares with a positive 12-month excess
return, weighted by 1/σ, held 20 sessions, compared with the other liquid names of that day, same weighting, same dates. Passes only if
1. the net return is above the risk-free rate of those days in each period: 1390 to 1399, since 1400, the last 12 months;
2. the advantage over the unlisted names is above zero in the same three periods;
3. the advantage since 1390 has a chance of 5% or less, and since 1400 too (block resampling, blocks of 250 sessions because the signal overlaps a year;
   checked first on meaningless signals of the same slowness, and tightened if more than 7% of them come out "significant").

**Test 2, the kinds of assets the paper covers.** Four classes: the market (TEDPIX, and an equal-weight index of all liquid shares), industry indexes (equal
weight, today's industry labels, at least 5 liquid names), gold and coins, currencies. Month-end decisions; everything in excess of the risk-free rate. A class passes
only if: at least 60 months of record; mean excess return above zero also at double cost; positive in at least 60% of the years in which it held anything; positive over the last two
calendar years together; largest fall not worse than simply holding; and a chance of 1.5% or less that the same holding pattern started on
another day does as well (the gate of `ASSET_SIGNALS.md`; its line on 30 trades is replaced by 60 months, since this rule trades rarely).

**Test 3, does it add to the present signals?** (a) daily buys and (b) the weekly medium-term list, split by the sign of the 12-month excess return: the names with a
positive trend must beat the dropped ones in all three periods, with a chance of 1.7% or less (three tests) over the whole record; (c) the weekly model refitted with the
12-month excess return and its volatility-scaled value as extra inputs: its list must beat the present list in all three periods, same limit.

**What a fail means.** Trends turn only a few times in 10 to 15 years, so test 2 has little power: on made-up prices with real 2 to 4 year trends, one series alone gave
a chance of 6%. "Fails" therefore means "not proven here", not "disproven"; the lines on return, years and falls are read beside the chance.

**For reading only, no verdict:** look-backs of 1, 3, 6, 9, 12, 24 months with holdings of 1, 3, 6, 12 months (the paper's Table 2; another cell counts as a
finding only if it passes corrected for all 24); the paper's lag-by-lag regression (Fig. 1); equal weights; each year by itself.

**Consequence.** A part that passes gets weight in that signal, with a buying period and a sale date. A part that fails gets zero weight and is shown as
information only (Amir's rule of 2026-12-27 for the money-flow indicators). No limit is moved after the results.

---

## Result (data to 2026-12-16)

**Verdict: nothing passes all of its lines, so the rule has zero weight in every signal and is shown as information only.** Numbers: `scripts/market/engine/desk/tsmom-record.json`.

**Test 1, single shares: a small advantage, close to the line, not proven by the plan's letter.**

| 20 sessions | 1390 to 1399 | since 1400 | last 12 months |
|---|---|---|---|
| net return, positive trend | 3.5% | 2.1% | 8.6% |
| deposit over the same days | 1.4% | 1.7% | 2.2% |
| advantage over negative-trend shares (points) | +0.57 | +0.79 | +1.32 |

Lines 1 and 2 hold. Line 3 does not. Block resampling gave a chance of 1.2% since 1390 and 1.3% since 1400, but on meaningless signals it called 8.5% and 16.5% "significant" at a
limit of 5%, so, as the plan says, the limits were tightened: to 3.7% and 0.25%. The second is not met.
As a portfolio since 1390 the rule made 41.2% a year with a largest fall of 33%, holding all liquid shares 43.5% with 38%; since 1400 it was 29.8% and 19% against 25.9% and 30%.

**Test 2, the paper's own kinds of assets: all four classes fail** (yearly, after cost; hold = always holding the same basket).

| class | rule / hold | since 1400 | last 12 months | largest fall | years up | chance | fails on |
|---|---|---|---|---|---|---|---|
| market | 36.2 / 39.6% | 32.0 / 36.1% | 131 / 141% | 40 / 46% | 12 of 23 | 8.2% | years, chance |
| industries | 30.3 / 33.0% | 26.6 / 27.5% | 103 / 115% | 38 / 50% | 11 of 24 | 4.7% | years, chance |
| gold, coins | 49.8 / 50.9% | 59.6 / 70.9% | 59 / 59% | 42 / 47% | 11 of 14 | 6.5% | chance |
| currencies | 37.3 / 35.1% | 45.1 / 43.8% | 84 / 84% | 44 / 45% | 8 of 13 | 6.1% | chance |

The falls are a little smaller; the return is lower in three of four.

**Test 3, on top of the present signals: no.** Keeping only positive trends moved the daily buys' advantage since 1400 from 2.11 to 1.91 points (chance 12%) and the weekly
list's from 2.07 to 2.13 while dropping half of its names (3.2%; limit 1.7%). As a new input of the weekly model it moved 2.08 to 2.11 (13%), with 84% of the names unchanged.

**For reading only.** No cell of the 24 stands after correction for the choice (best 11% or more). The lag regression has the paper's shape: continuation to about 12 months,
reversal at 14 to 18. With 10 points more on the risk-free rate the verdicts are the same. With a rate of zero (a positive *nominal* 12-month return) test 1 meets its lines; that is
one of four variants, was not the plan's rule, and test 3 decides what enters a signal.

**Departures from the plan.**
- **Funds taken out.** The first run used the desk's whole liquid list, which also holds a few funds, housing-loan certificates and bonds (1.4% of the cells, but 18 of today's 408 names, and
  a fixed-income fund's low volatility gave it a multiple of a share's weight). Seen when the page was read before publishing; everything was repeated without them. Verdicts did not
  change; before: advantage +0.65 / +0.75 / +1.35, chance 1.7% / 1.4%. The model of test 3 (c) was not refitted, the funds were taken out of its lists.
- **Direct tests.** Because the block test proved too generous, two more were added *after* the first results: against noise signals of the same slowness the chance is 0.4% and 0.2%;
  against the real signals moved to other dates 0.6% since 1390 and 2.2% since 1400 (every 10 sessions). The effect in single shares is therefore probably real, and small. These cannot turn a fail into a pass.
- The repeated test on the page uses the second of these with a limit of 1.5%, since it is looked at after each session (`ASSET_SIGNALS.md`).
- Test 3 (c) uses a small boosting model written in numpy, not the engine's library; before the funds were taken out its list had the published list's advantage since 1400 (1.86 against 1.9 points).

**Published work on Tehran does not agree with itself.** Read as abstracts, except the one marked: momentum at 3 to 12 months, 1997 to 2002 (Foster and Kharazi 2006); profitable at 3, 6 and 12
months, 1383 to 1387 (Ghalibaf Asl and others 2010); negative in all periods, 2001 to 2010 (Mansouri and others 2012); positive at 9 to 10 months but without an excess after risk, 1383 to
1389 (Hashemi and Miraki, page read); only at one month (Mostafavi and others 2022); ahead of the market, 2011 to 2023 (Eteghadi and others 2026). All rank shares against each other; no study of
the paper's own rule in Tehran was found. The paper's evidence is itself disputed (Huang, Li, Wang and Zhou 2020, "Time series momentum: Is it there?").

## How it runs

After each session, last in `market-engine.yml` and never blocking a list: `desk/tsmday.py` → `market/data/engine/trend.json` (percentages only, no price) →
`forecast.json` (`tsm`) → `market/trend.js`, «بیشتر ← روند ۱۲ ماهه» and two Excel sheets. The same tests are repeated on the grown record and a change of verdict is logged with its date.
A class that passes later is said on the page; giving it weight is a separate change. Tests: `tests/desk/test_tsmom.py`, `tests/market/test_trend.mjs`. By hand: `desk/tsmom.py`, `desk/tsmom_null.py`, `desk/tsmom_lists.py`.
