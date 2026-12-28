# Money flow and smart money (definitions, test plan, results)

Amir, 2026-12-27: add net individual / institutional money flow, buying strength and a smart-money layer, let them act on the signals, and give
each its weight by real predictive power, never by taste. **Everything down to the line "Results" was written and committed before any
result was seen.**

## 1. What the data is

TSETMC publishes, per share and session, how much was bought and sold by individuals (حقیقی) and by legal entities (حقوقی), and how many accounts
of each kind bought and sold.

| Checked on 2026-12-27 | |
|---|---|
| Shares with a history | 1,273 of the engine's 1,331, listed and stopped |
| Coverage of the liquid share-days | about 100% since 1389 (6% to 65% in 1387 and 1388) |
| Bought = sold | 100% of share-days, except part of six sessions of 1398-99, which are dropped |
| Flow value = the share's traded value | within 0.5% on 99.9% |
| Missing | the sessions 1405/09/24 to 09/30, until refilled |

What it cannot show, and no index built on it can claim:

- **Who.** "Legal entity" is every company, fund, market maker, treasury-share and support buyer together. A market maker's or a supporting
  shareholder's purchase looks the same as an informed one. A wealthy, informed person counts among the individuals.
- **Orders.** There is no history of order books, of who started a trade, or of single trades, so measures that need them (PIN, VPIN, signed order flow) are not built.
- **Net individual and net institutional flow are one number.** Every share bought was sold, so in each share net individual flow = −(net institutional
  flow), always. A "divergence" of the two is an identity, not a finding. It enters every model once. What can differ: flow against price, and the size of the average buyer against its net flow.

## 2. Terms, kept apart

| Term | Question | Here |
|---|---|---|
| Money flow | How much money moved from one group to the other? | net volume of a group × closing price; as a share of traded value, of market value, and against the share's own past year |
| Flow strength | How hard does each side press? | value per buyer over value per seller, for each group; average ticket against its own past |
| Institutional flow | What did legal entities do, for whatever reason? | the negative of net individual flow. It is not smart money |
| Accumulation / distribution | Is volume concentrated near the day's high or low? | Chaikin's close-location measure. It knows prices and volume, not people |
| Smart money | Does the pattern of flow say something about **later** returns that price does not already say? | a probability, fitted and tested out of sample; no group is smart by name |

Why no group is called smart in advance: the evidence differs by market and horizon. Buying by individuals preceded *higher* returns on the NYSE over a month
(Kaniel, Saar and Titman 2008) and over a week (Barber, Odean and Zhu 2009; Boehmer et al. 2021), but lower returns a year later in the same Barber study, and lower
returns in Taiwan (Chen et al. 2013). Institutional flow estimated from the tape preceded lower returns in Campbell et al. (2005) and higher ones in Boehmer and Wu (2006) and
Ha et al. (2018). In Tehran a study of individuals' intensive trading found no relation to later short-term returns (Tabatabaei et al. 2021), and a
vector autoregression found returns leading both groups' trades and not the reverse (2014). In theory, price moves made by informed trades
continue and those made by risk sharing reverse (Llorente et al. 2002), which is why flow is judged together with price and volume. How flow is
scaled matters (Kang 2025, Korea), so three scalings are tried.

## 3. Indicators (known at the close of session t)

Ratios use volumes, because that is what is known the same evening; w is a window in sessions, at least 60% of it present. I = individuals, N = legal entities.

| Group | Name | Definition |
|---|---|---|
| Flow | `nf5 nf20 nf60` | (I bought − I sold) / traded volume over w |
| | `nfmc20` | net individual value over 20 sessions / market value (shares outstanding of that date) |
| | `nfz5` | nf5 minus its own 250-session mean, over its own standard deviation |
| Strength | `pw5 pw20 pw60` | ln(value per individual buyer / value per individual seller) over w |
| | `pwz5` | pw5 against its own 250 sessions, as above |
| | `tk5` | ln(value per individual buyer over 5 / over 120), minus the day's median share |
| | `pwN20` | the same as pw20, for legal entities |
| | `cnN20` | ln(1 + number of legal buyers) − ln(1 + sellers), summed over 20 |
| Activity | `vs5` | ln(mean traded value over 5 / over 120) |
| | `ip20` | share of legal entities in traded volume over 20 |
| Persistence | `per20` | share of the last 20 sessions in which individual buyers were larger than sellers |
| | `perN20` | share of the last 20 sessions in which legal entities bought net |
| Absorption | `abI20` | pw20 left over after the day's cross-sectional line on the 20-session return (rank on rank): strength the price has not followed |
| | `abN20` | the same for −nf20: legal buying into a price that has not risen |
| Price and volume | `cmf20` | Chaikin money flow over 20 |
| | `px20` | mean over 20 of ln(average price paid by individual buyers / the day's average price) |

## 4. Tests (all fixed here)

**Common rules.** The engine's panel: listed and stopped shares, total return, its own liquid set and its inferred daily price limits. Lists are
drawn at every close from 1390/01/01. A purchase is made at the close of t+1, not when the share does not trade or is a full buy queue; it is sold at the close of
t+1+H, or the first later close without a full sell queue. Cost 1.25% a round trip (fees, tax and slippage as on the desk). Three periods: 1390-99, since 1400, last 12 months.
Chances come from resampling blocks of consecutive days (block: the larger of 60 sessions and 2H) and are corrected for the number of cases with the maximum
statistic. A model used at t is fitted only on rows whose outcome ended at least 5 sessions earlier, refitted every 120 sessions. Settings are not tuned.

1. **Each indicator alone.** Rank correlation (IC) with the later return, H = 5, 10, 20, 60: 20 indicators × 4 = 80 cases, two-sided.
   It *predicts* if the corrected chance is 5% or less and the sign is the same in all three periods.
2. **Beyond price.** The coefficient of the indicator's rank in a daily cross-sectional regression of the later return's rank on it and on ranks of: the 1, 5, 20, 60 and
   250-session returns, volatility, traded value, `vs5` and the desk's `rank20`. Same 80 cases, same rule. This is what "independent component" means here.
3. **The index.** Target: the rank of the 20-session return. Four scores: `SMI_I` (ridge on nf5 nfz5 pw5 pw20 pw60 pwz5 tk5 per20 abI20 vs5 cmf20 px20), `SMI_N` (nf20 nf60 nfmc20 pwN20 cnN20 ip20
   perN20 abN20 vs5 cmf20), `SMI` (ridge on all 20) and `SMI_g` (boosted trees on all 20, settings of `medium.py`). Inputs are day ranks. Each score is turned into the **probability of beating the median liquid share** by a map fitted on past
   outcomes only. Tested for H = 10, 20, 60: the highest fifth against the rest (24 cases with the lowest fifth). A side passes if the advantage has the right sign in all three periods,
   the corrected chance is 5% or less over the whole span, and the uncorrected chance since 1400 is 5% or less. The highest fifth must also have a positive mean net of cost in all three.
4. **When it works and when it is false.** For the highest and lowest fifth, 20 sessions: by market trend, liquidity, price already up or down, a buy queue in the last 5 sessions, and one single
   legal buyer behind most of the flow. Description only; no rule is made from it.
5. **In the signals.** Compared with what is live now, on the same days:
   (a) short buys (odds of a buy queue 20% or more, sold after 10 sessions): drop those whose `SMI` probability is in the lowest third; drop those in the lowest fifth; keep only the highest half;
   (b) the weekly list: the present model (price features and 14 flow features) against the same model given the 20 indicators as well, on buying days 1, 4 and 7;
   (c) sell side: does the lowest fifth lose against the rest over 5, 10 and 20 sessions, among shares with the same calibrated sell-queue odds.
   A change is adopted only if it improves the advantage in all three periods with a corrected chance of 5% or less since 1400. **If it does not, its weight in that signal is
   zero** and the measure is shown as information.
6. **Robustness, for whatever passes:** cost doubled to 2.5%; only the more traded half; the 84 dates of the 2025 and 2026 closures left out; volume ratios replaced by values.
   And the same machinery on 200 meaningless slow-moving scores: if more than 7% pass at 5%, the limit is tightened.

Labels on the page (`SMI` probability, day ranks): highest fifth and 20-session return in the lower two thirds = **Accumulation**; highest fifth and price already in the top third =
**Smart Money Inflow**; lowest fifth and price in the upper two thirds = **Distribution**; lowest fifth and price in the bottom third = **Smart Money Outflow**; the rest **Neutral**. If the index does not pass test 3, the words
"smart money" are not used for it on the page and the labels describe the flow only.

## Sources

- Llorente, Michaely, Saar, Wang (2002), *Dynamic Volume-Return Relation of Individual Stocks*, Review of Financial Studies.
- Kaniel, Saar, Titman (2008), *Individual Investor Trading and Stock Returns*, Journal of Finance.
- Barber, Odean, Zhu (2009), *Do Retail Trades Move Markets?*, Review of Financial Studies.
- Boehmer, Jones, Zhang, Zhang (2021), *Tracking Retail Investor Activity*, Journal of Finance.
- Griffin, Harris, Topaloglu (2003), *The Dynamics of Institutional and Individual Trading*, Journal of Finance.
- Boehmer, Wu (2006), *Order Flow and Prices*; Campbell, Ramadorai, Vuolteenaho (2005), *Caught on Tape: Institutional Order Flow and Stock Returns*; Ha et al. (2018), *How Smart is Institutional Trading?* (working papers, SSRN).
- Chen et al. (2013), *The Impact of Individual Investor Trading on Stock Returns* (Taiwan), Emerging Markets Finance and Trade.
- Kang (2025), *Optimal Signal Extraction from Order Flow* (Korea), arXiv.
- Tabatabaei et al. (2021), *Individual Investors' Intensive Trading and Stock Returns: Evidence from Tehran Stock Exchange*, Asset Management and Financing.
- *The relationship between stock returns and institutional and individual trading in the Iranian capital market* (2014).

---

# Results

Run 2026-12-28 on sessions to 1405/09/25. Every figure below is in `scripts/market/engine/desk/smart-record.json` (built by `smarttest.py`), which is what the page shows.
"Advantage" is the return against the day's other liquid shares, in points.

## In short

- **Net money flow did not pass.** None of its five measures says anything about later returns once price is known. Weight zero, shown as information.
- **Who presses harder, how steadily, and how many legal buyers there are did pass**, in all three periods, beyond price.
- **The index passes at 10 and 20 sessions, not at 60.** Its advantage is small and has shrunk: +1.55 points over 20 sessions since 1400, +0.60 in the last 12 months, −0.34 in 1405 so far.
- **In the signals:** the short buys keep only the upper half by index. The weekly list is unchanged. The lowest fifth is a warning for holders.

## Tests 1 and 2: the indicators, 20 sessions ahead

Rank correlation (IC) and coefficient beyond price, ×100, as 1390-99 / since 1400 / last 12 months.

| Indicator | Alone | Beyond price | Counts beyond price |
|---|---|---|---|
| `pw5` | 3.8 / 2.9 / 4.0 | 5.8 / 4.5 / 6.7 | yes |
| `pw20` | 3.3 / 2.3 / 2.8 | 5.8 / 4.5 / 7.4 | yes |
| `pw60` | 2.7 / 3.4 / 2.6 | 4.1 / 4.2 / 5.2 | yes |
| `pwz5` | 3.5 / 0.7 / 0.7 | 4.9 / 2.8 / 2.0 | yes |
| `tk5` | 0.9 / −0.7 / −1.2 | 6.2 / 4.7 / 2.7 | yes |
| `per20` | 3.7 / 3.1 / 1.8 | 6.5 / 4.5 / 6.7 | yes |
| `abI20` | 5.2 / 3.8 / 4.6 | 5.4 / 4.3 / 6.9 | yes |
| `cnN20` | 4.2 / 4.8 / 2.4 | 3.0 / 3.6 / 3.0 | yes |
| `ip20` | 4.2 / 7.8 / 1.5 | 3.4 / 5.3 / 1.8 | yes |
| `perN20` | 3.0 / 5.5 / 3.3 | 2.3 / 1.5 / 0.9 | yes |
| `cmf20` | −4.7 / −6.6 / −3.1 | −3.9 / −3.5 / +2.7 | no, the sign turned in the last 12 months |
| `px20` | 0.6 / 0.5 / 0.5 | 1.7 / 1.4 / −0.5 | no |
| `nf5` | −2.3 / −2.9 / +0.4 | −0.9 / −0.3 / +1.0 | no |
| `nf20` | −2.8 / −3.1 / +0.9 | −0.9 / +0.6 / +2.5 | no |
| `nf60` | −3.2 / −3.1 / +1.5 | −1.3 / +0.4 / +2.7 | no |
| `nfmc20` | −3.8 / −2.3 / +1.5 | −2.0 / +0.2 / +2.3 | no |
| `nfz5` | −0.5 / −0.9 / +1.0 | −0.1 / +0.3 / −0.1 | no |
| `pwN20` | 1.3 / −0.2 / −2.0 | −0.2 / −2.2 / −3.9 | no |
| `abN20` | 2.5 / 2.9 / −1.5 | 0.8 / −0.5 / −2.4 | no |

`vs5` predicts alone (−4.4 / −4.3 / −3.1) and is one of the price-side controls.

## Test 3: the index

The indicators that enter are chosen again at every refit, on past outcomes only (see "Departures"). Highest and lowest fifth against the rest:

| Score, sessions | Side | 1390-99 | Since 1400 | Last 12 months | Passes |
|---|---|---|---|---|---|
| Combined, 10 | highest | +1.19 | +0.99 | +0.34 | yes |
| | lowest | −1.03 | −1.19 | −1.10 | yes |
| **Combined, 20** | highest | +1.71 | +1.55 | +0.60 | **yes** |
| | lowest | −1.68 | −1.95 | −1.88 | **yes** |
| Combined, 60 | highest | +2.72 | +2.86 | −2.71 | no |
| | lowest | −3.28 | −4.13 | −1.72 | yes |
| Individuals, 20 | highest | +1.66 | +1.40 | +1.12 | yes |
| | lowest | −1.72 | −1.66 | −2.23 | yes |
| Legal entities, 20 | highest | +0.70 | +1.31 | +0.12 | yes |
| | lowest | −1.23 | −1.12 | +0.13 | no |

The probabilities are honest but modest: since 1400 the groups given 44.7% to 55.2% came out at 43.3% to 56.7%. About 46% of the purchases in the highest fifth lose money after cost.

## Test 4: when it works and when it is false (20 sessions, since 1400 / last 12 months)

| | Highest fifth | Lowest fifth | Highest fifth that lost |
|---|---|---|---|
| Market up over 60 sessions | +1.54 / +0.62 | −1.93 / −1.89 | 46% |
| Market down over 60 sessions | +1.57 / +0.01 | −1.98 / −1.41 | 47% |
| Most traded third | +0.93 / **−1.22** | −2.14 / −2.68 | 45% |
| Least traded third | +2.11 / +4.08 | −1.48 / −1.17 | 47% |
| Price already in the top third | +1.28 / −0.33 | −2.13 / −2.53 | 47% |
| Price in the bottom third | +1.72 / +2.24 | −1.94 / −0.73 | 47% |
| A full buy queue in the last 5 sessions | +1.92 / +0.34 | −0.91 / −2.24 | 41% |
| About one legal buyer a day | +0.74 / **−2.59** | −2.28 / −2.53 | 50% |

It is weakest in the most traded shares and where one legal buyer (often the market maker) is behind the flow.

Price against buyer strength, 20 sessions, since 1400 / last 12 months: low price with strong buyers +1.37 / +1.91 (chance 0.05%); high price with weak buyers −1.13 / −3.17 (7%); net
outflow with strong buyers +0.43 / +0.38 (9%); net inflow with weak buyers −0.97 / −0.95 (7%). Only the first is beyond chance since 1400, and the page says so.

## Test 5: in the signals

| | 1390-99 | Since 1400 | Last 12 months | Chance since 1400 | |
|---|---|---|---|---|---|
| (a) short buys as they were, net a purchase | 4.79% | 3.32% | 3.70% | | |
| keep the highest half | 5.77% | 4.34% | 3.87% | 0.05% | **adopted** |
| drop the lowest fifth | 4.84% | 3.75% | 4.00% | 2.7% | passes, smaller |
| drop the lowest third | 5.48% | 4.00% | 3.99% | 5.1% | fails |

The filter keeps about 42% of the names, and leaves the list empty on about one signal day in five. It does not repair the short buys' weak last 12 months: against the shares not listed they
stay at about zero (−0.10 before, −0.06 after).

(b) The weekly list given the 20 indicators as well: +0.13, +0.09 and +0.06 points since 1400, chance 9% to 27%. **Not adopted.** Its model already reads 14 flow features.

(c) The lowest fifth against shares with the same sell-queue odds: −0.54 / −0.55 / −0.40 over 5 sessions, −0.92 / −0.99 / −0.88 over 10, −1.53 / −1.67 / −1.64 over 20. **Passes**: a warning
for holders. It is not a sell order, because no selling rule was tested against what the holder would have earned elsewhere.

## Test 6: robustness

Cost doubled, buying two sessions after the list, and leaving out the closures of 2025 and 2026: the 20-session index still passes. In the more traded half the highest fifth is at −0.11 in the last 12 months.
The placebo gave false passes on 4.5% of meaningless scores over the whole span and 9 to 10% since 1400, above the 7% allowed, so the limit since 1400 was tightened to 2.8%, 1.75% and 2.5%
(10, 20, 60 sessions). Everything marked as passing also passes the tighter limit. Cutting the data at an earlier date gives the same indicators and scores up to that date.

## Departures from the plan, and why

- **Selection inside the walk.** After the plan was committed and the audit seen, Amir decided (2026-12-27) that a measure that fails gets weight zero. A choice made on the whole history would look ahead, so
  `proved()` repeats test 2 at every refit on outcomes that had ended. The index with all 20 indicators and the boosted trees were run too and are not used.
- **`cmf20` is in the index although test 2 marks it "no".** The walk selects on the whole past, and its sign turned only in the last 12 months. Asking in addition that the last 250 sessions agree in sign was run as
  a check: the 20-session index moves to +1.71 / +1.63 / +0.60 and −1.60 / −2.05 / −1.88, the short buys gain 0.85 / 0.49 / 0.24 points instead of 0.90 / 0.57 / 0.24, and `cmf20` still enters the last refit. Nothing depends
  on it, so the rule was not changed after the fact; the page marks the indicator.
- **The pairs of price and strength**, "buying two sessions later" and the running check below were added after the plan.
- **The running check.** Over any 250 past sessions the filter's gain was below zero on 1.3% of days. `short_gate()` measures it again every day; while it is not above zero the filter is off and the page says so.

## Daily run

`smartday.py`, a step of `market-engine.yml`, before the lists are published. If it fails, or its file is of another session, the short list is published whole with a note. Sessions
no read brought are asked from BrsApi's history service (`market-flow.yml`). The flow rows stay in the private store; the public files hold computed figures. A session once published is not rewritten.
