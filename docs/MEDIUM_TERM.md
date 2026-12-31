# A medium-term buy signal with a buying period (test plan and result)

Amir, 2026-12-26: a buy must come with a period in which to buy; he is not a daily trader. The present rule (BQ10) cannot be stretched
(`docs/ENTRY_WINDOW.md`), so this is a search for a separate signal: bought on any day of a period of one to three weeks, held for one to
six months. This part was written and committed before any result was seen.

## What was known before (it limits what a "discovery" here is worth)

- 13 December, same prices: momentum, 52-week high, trend, low volatility and one-month reversal had no edge after cost at 20 and 60 sessions.
  12-month momentum was negative, which is where the reversal rule below comes from: it is not a fresh idea.
- A price-only ridge ranking gained about +0.55 points per 20 sessions over the average liquid share since 1400, and nothing proven at 60.
- Never tested: the individual / institutional trading history of each share (TSETMC, complete for liquid names since 1389) and a holding of
  120 sessions.

## Test plan (fixed in advance)

- **Data:** the desk's panel (1,331 shares, listed and stopped, total return) through 1405/09/30 and the flow history through 1405/09/17.
  Lists are drawn at every close from 1390/01/01, among the desk's liquid names, with nothing known later than that close.
- **Eight signals.** Four fixed rules: `inst60` (top 20% by net institutional buying over 60 sessions as a share of traded value), `pow60`
  (top 20% by individual buyer power over 60 sessions: value per individual buyer over value per individual seller), `rev250` (lowest 20% by
  250-session return), `slow` (above a rising 200-session average). The desk's present ranking `rank20`, top 20%. Three models fitted for each
  holding length, top 20% by score: `ridgeP` (price features), `ridgePF` (price and flow features), `gbmPF` (gradient boosting on the same).
  Models are refitted every 120 sessions on rows whose outcome had ended at least 5 sessions earlier; settings are fixed here, not tuned
  (ridge penalty as on the desk; boosting 150 trees, depth 3, learning rate 0.05, leaves of 500 rows). Target: the rank of the share's return among the liquid names.
- **Holding H:** 20, 40, 60 and 120 sessions (about 1, 2, 3 and 6 months). One sale date for everyone: the close of session t+1+H, however late
  in the period the buyer came. A sale in a sell queue or a halt waits for the first tradable close.
- **Buying day d:** the close of session t+d for d = 1 … 15 (at most H/2). No purchase if the share did not trade or was a full buy queue.
- **Two price limits:** none; and no purchase more than 10% above the close of the list day (total-return prices).
- **Cost:** 1.25% per round trip. **Compared with:** the liquid names of the same day that were not on the list, bought the same day, under the same
  price limit, sold on the same date.
- **Measure:** the mean over the list's names, then over list days.

64 cases (8 signals, 4 holdings, 2 limits). A buying period of d = 1 … D passes only if **every single day** in it satisfies all of:
1. mean net return above zero in each period: 1390 to 1399, since 1400, and the last 12 months;
2. mean advantage over the unlisted names above zero in each of the same three periods;
3. over 1390 to now, the advantage is above zero with a chance of 5% or less, corrected for the 64 cases (max-t over the 16 cases of a holding
   length, times 4). Requiring every day of the period needs no further correction: each day must pass by itself;
4. since 1400, the advantage is above zero with an uncorrected chance of 5% or less.

Overlapping holdings are not counted as separate evidence: chances come from resampling whole blocks of consecutive list days, each block twice the
holding length (at least 60 sessions). Before any result is read, the same machinery is run on lists drawn from meaningless slow-moving
random scores; if more than 7% of them come out "significant" at 5%, the threshold is tightened until 5% do.

The shortest period worth showing is 5 sessions. If more than one case passes, the one shown is that with the longest period, then with the highest
worst-day advantage since 1400. If none passes, nothing is added to the page or the bot.

---

# Result (2026-12-26, after the plan above)

Data through 1405/09/30. The random lists came out "significant" at 5% more often than planned in some holdings, so the thresholds were tightened
first (over 1390 to now / since 1400): 20 sessions 5% / 5%, 40: 5% / 2.3%, 60: 3.5% / 2.4%, 120: 5% / 0.45%.

**Buying period that passed, in sessions** (in brackets: the same test with the 84 dates left out on which the share market was shut and only a
few funds traded, 8 March to 18 May 2026 and June 2025). All other cases: 0.

| Signal | Holding | No price limit | At most +10% |
|---|---|---|---|
| `gbmPF` | 120 | 15 (12) | 15 (3) |
| `gbmPF` | 20 | **7** (10) | 4 (5) |
| `ridgePF` | 20 | 4 (10) | 3 (3) |
| `pow60` | 20 | 2 (2) | 2 (1) |
| `ridgePF` | 40 | 1 (0) | 1 (0) |
| `gbmPF` | 40 | 0 (7) | 0 (4) |

## Which one is shown, and a departure from the plan

By the letter of the plan the six-month signal wins (longest period). It is **not** shown. Its last-12-months line rests only on lists that have
ended, all drawn before the market shut. Every six-month list drawn since the market reopened trails the unlisted shares so far (5 to 24 points; 9.4 on
average for day 1), and with open lists counted at the last close the 12-month advantage is −3.4 points. This decision came after the results and
only makes the outcome stricter. The next case that passed with at least 5 sessions is `gbmPF` held 20 sessions, and that one is used.

## The signal used: `gbmPF`, 20 sessions, buying period 7 sessions

It is drawn weekly, at the close of the first session of each week, so that lists do not change every day. That is also after the results; the 794 weekly
lists give the same picture as the daily ones (`scripts/market/engine/desk/medium-record.json`):

| Bought in session | Net since 1400 | Advantage since 1400 | Net, 12 months | Advantage, 12 months |
|---|---|---|---|---|
| 1 | +3.5% | +1.9 | +9.0% | +1.1 |
| 4 | +2.4% | +1.5 | +6.5% | +0.6 |
| 7 | +1.6% | +1.1 | +5.1% | +0.2 |

Corrected chance over 1390 to now 0.1%, since 1400 0.02%, on every day of the period. Non-overlapping lists: t = 5.9 since 1400 (59 lists).
Since 1400, 53% of purchases made money (other shares 47%), mean +2.4% (other shares +1.0%); the worst tenth lost 12% or more; 44% of lists lost money, the worst
−17%. The advantage belongs to the whole list. **It is small, and on the last buying day of the last 12 months it is close to nothing.** Most of
the 12-month return came from the market, not from the choice of shares.

## Fixed-income funds and bonds left out (Amir, 2026-12-29)

The desk's liquid names include fixed-income funds; six of the 82 names of the list of 1405/10/05 were such funds. Buying them is not a share purchase, so 17 funds and 19 bonds
(`desk/fixedinc.py`, names from TSETMC) are now left out of training, ranking, the list and the comparison. Equity, sector, leveraged, real-estate and multi-asset funds stay.
The six were struck off that list (76 left, nothing added in their place); every later list is made without the class. 0.4% of the liquid cells were theirs, but a growing part of the lists of 2026.

**The test was repeated for the holding of 20 sessions with the same lines** (`desk/medfix.py`, data to 1405/09/25; numpy version of the boosting, checked by repeating the old
rule with it: +1.9 since 1400 as published, +1.1 over 12 months as published). Random lists came out "significant" 4% of the time at 5%, so nothing was tightened. `gbmPF` passes on every one
of the 7 buying days (and up to day 10), corrected chance 0.1% over 1390 to now, 0.02% since 1400. Weekly lists:

| Bought in session | Net since 1400, before → after | Advantage since 1400 | Net, 12 months | Advantage, 12 months |
|---|---|---|---|---|
| 1 | 3.3 → 3.5% | 1.9 → 2.1 | 8.0 → 9.4% | 1.1 → 2.5 |
| 4 | 2.3 → 2.5% | 1.5 → 1.6 | 5.7 → 6.8% | 0.8 → 2.0 |
| 7 | 1.6 → 1.7% | 1.1 → 1.2 | 4.4 → 5.1% | 0.4 → 1.1 |

Read it with care. Most of the gain is in the last 12 months, when shares rose sharply and a fund that earns a deposit's return held the list back; in a falling market the same funds would
have softened a loss. The share of purchases that made money fell from 53 to 52%, since those funds nearly always earn a little; 44% of lists still lose, the worst 17%. This week's list
was drawn by the old model and only had the funds struck off; that variant passes too (+2.0 to +1.2 since 1400, daily lists).
`ridgePF` now passes for 10 sessions as well; `gbmPF` stays, by the plan's rule of the highest worst-day advantage (0.9 against 0.8 points). Holdings of 40 to 120 sessions were not repeated.
The tables above this section are the test of 2026-12-26, with the funds in it.

## The missing flow sessions filled, test repeated (2026-12-29)

The flow store lacked the five sessions 1405/09/24 to 09/30 (15 to 21 December). They are filled from the smart-money store. The list of 1405/10/05 drawn again on the full data shares 60 of its
81 names with the one drawn without them; the published list stays as it was published.

**The test above, repeated on the filled data to 1405/10/07** (`desk/medfix.py`, fixed income out). Random lists came out "significant" at 5% in 7% of cases over 1390 to now and 7.5% since 1400, so the
thresholds were tightened to 2.9% and 3.2%. `gbmPF` still passes on every buying day (0.1% and 0.02%).

| Bought in session | Net since 1400 | Advantage since 1400 | Net, 12 months | Advantage, 12 months |
|---|---|---|---|---|
| 1 | 3.6% | 2.1 | 11.2% | 2.4 |
| 4 | 2.6% | 1.6 | 8.3% | 1.8 |
| 7 | 1.7% | 1.2 | 6.6% | 0.9 |

This repeat cannot show what the filling itself is worth: no list drawn on those five sessions or after them has ended yet, so the change against the table before comes from newer sessions.
What it is worth was measured by taking the five sessions before every weekly list day away, as happened to the list of 1405/10/05 (same models, 72% of the names stay):

| Bought in session | Advantage since 1400, full → five missing | Advantage, 12 months |
|---|---|---|
| 1 | 2.1 → 1.9 | 2.3 → 1.7 |
| 4 | 1.6 → 1.5 | 1.7 → 1.3 |
| 7 | 1.2 → 1.2 | 0.8 → 1.0 |

**Why nobody noticed.** `medlist.py` added a read when one came and said nothing when none did; only the list's own small print counted the missing sessions. Now a session its store lacks is taken from the
smart-money store, which `market-flow.yml` refills from BrsApi the same evening; what is still missing is named in the job's warning, in `medium.json` (`gap`) and in red on the page.

## Seven names off «بخر» of the list of 1405/10/05, and the early read (2026-12-30)

**Seven names.** The five missing sessions put names on that list which complete data does not. Of the 23 still «بخر» on 1405/10/09, 16 stay on complete data; زشریف، فولاژ، شفا، شپاس، سجام، فافق and سیدکو do
not. Amir had them taken off «بخر» the same day. In every weekly list since 1400 with the same gap, names of this kind were 0.55 (session 4) and 0.51 (session 7) points ahead of the other shares, names on both
versions 1.73 and 1.34; over the last 12 months 0.18 and 0.12. This split was looked at after the fact, it is no planned test. The mark is `off` on the list in `medium.json` (day, missing sessions, codes, names), read
by `market/verdict.js` for the page, Excel and the bot. The list itself, its sale date and its record keep all names, and `medlist.py` carries the mark along. A later list decides for itself.

**Twelve more (1405/10/10).** Of the 76 names of that list 57 stay on complete data. Besides the seven, بفجر، سمگا، وهور، برکت، انتخاب، غپینو، هجرت، غصینو، فخاس، فپنتا، غشاذر and خموتور do not; they were «نخر» for
another reason (above the highest price, near the 50% rule, closed, an assembly ahead) and could have come back to «بخر» within the buying period. Amir had them kept at «نخر» until the list ends, at any price. A name of `off`
that is also blocked now says both reasons; `on` in the mark holds the day and the number of each step.

**The early read.** At 13:03 part of the trades is not split into individuals and institutions yet. Every weekly list since 1390 (799) was drawn again with its own day spoiled the way the reads of 1405/10/08 and 10/09
were: 0.3 to 0.4 names change per list and the advantage since 1400 moves by at most 0.02 points. With that day missing altogether 4.7 names change and the advantage falls from 2.06 to 1.92 (session 1). So the
list is still drawn right after the close; earlier sessions are corrected by the afternoon read before it is.

## Checks

- No look-ahead: cutting the data at two earlier dates gives the same lists. With shuffled targets the model finds nothing. Moving the refit days by 40
  sessions, or matching the comparison by liquidity, changes little.
- Price features or flow features alone are weaker.
- **Missing flows.** The individual / institutional reads of the five sessions of 15 to 21 December did not reach the cloud (filled on 2026-12-29, see below). With 8 of the last sessions missing in every list of the
  test, 69% of the names stay the same and the advantage since 1400 is +1.6 (day 1) to +1.0 (day 7), over the last 12 months +0.55 to +0.02.

## Not tested, so not claimed

A stop-loss, a price target, any condition for cancelling early, buying only some of the listed names, and buying at a price other than the close. The +10%
price limit was tested and shortened the period, so no price limit is given.

## How it runs

`scripts/market/engine/desk/medlist.py`, a step of `market-engine.yml` after the desk is published, so it can neither delay nor block it →
`market/data/engine/medium.json` → `forecast.json` (`med`) → `market/medium.js` (page and Excel) and `hub-telegram/medium.js` (`/signals`, `/medium`). A
published list never changes (apart from fixed-income names struck off it, and the names of 1405/10/05 marked `off`). Each ended list is measured beside the other shares of its day; when the last 13 trail by 1 point or the last 26 by half a point on
average, no new list is made (in the test, stretches that bad came up 6% and 5% of the time).

## Measured again with stricter fills, and a highest price (2026-12-30, docs/LOCK_RISK.md, data through 1405/10/08)

A close at the upper limit no longer counts as a purchase, a close at the lower limit no longer as a sale. The holding of 20 sessions was tested again with the same lines (64 cases): `gbmPF`
still passes on each of the 7 buying days, corrected chance 0.1% and 0.02% since 1400, and now also with the price limit of +10%. The list therefore shows a highest price. The longer
holdings were not run again. Weekly lists, before → after:

| Bought in session | Net since 1400 | Advantage since 1400 | Net, 12 months | Advantage, 12 months |
|---|---|---|---|---|
| 1 | +3.6% → +3.6% | +2.1 → +2.1 | +11.2% → +11.3% | +2.4 → +2.1 |
| 4 | +2.6% → +2.5% | +1.6 → +1.6 | +8.3% → +8.4% | +1.8 → +1.6 |
| 7 | +1.7% → +1.7% | +1.2 → +1.2 | +6.6% → +6.6% | +0.9 → +0.9 |

51% of purchases made money (other shares 47%), mean +2.3% (other shares +0.8%). One more list is in the second figure of each pair, so the pairs are not the same lists.
