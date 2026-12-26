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

## Checks

- No look-ahead: cutting the data at two earlier dates gives the same lists. With shuffled targets the model finds nothing. Moving the refit days by 40
  sessions, or matching the comparison by liquidity, changes little.
- Price features or flow features alone are weaker.
- **Missing flows.** The individual / institutional reads of the five sessions of 15 to 21 December did not reach the cloud. With 8 of the last sessions missing in every list of the
  test, 69% of the names stay the same and the advantage since 1400 is +1.6 (day 1) to +1.0 (day 7), over the last 12 months +0.55 to +0.02.

## Not tested, so not claimed

A stop-loss, a price target, any condition for cancelling early, buying only some of the listed names, and buying at a price other than the close. The +10%
price limit was tested and shortened the period, so no price limit is given.

## How it runs

`scripts/market/engine/desk/medlist.py`, a step of `market-engine.yml` after the desk is published, so it can neither delay nor block it →
`market/data/engine/medium.json` → `forecast.json` (`med`) → `market/medium.js` (page and Excel) and `hub-telegram/medium.js` (`/signals`, `/medium`). A
published list never changes. Each ended list is measured beside the other shares of its day; when the last 13 trail by 1 point or the last 26 by half a point on
average, no new list is made (in the test, stretches that bad came up 6% and 5% of the time).
