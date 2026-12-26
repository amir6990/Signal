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
