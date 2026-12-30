# How long is a buy signal good for? (BQ10 entry window)

Amir, 2026-12-26: a buy signal must say until when it is good, and not be for one day only.

The desk's buy rule (BQ10) was tested with one entry: the close of the first session after the signal, sold at the close ten sessions
later. A longer window is therefore a new claim, and it gets its own test. This part was written and committed before any result was seen.

## Test plan (fixed in advance)

- **Signals:** the rule as it runs: calibrated 5-session buy-lock odds of 20% or more at the close of session t, liquid names, every score out of
  sample (models and probability maps fitted only on earlier closes). Two bands as on the desk: 30% or more, and 20 to 30%.
- **Late entry:** bought at the close of session t+d, d = 2 … 10 (d = 1 is the present rule). No entry when the name did not trade or was a full
  buy queue all day at t+d.
- **Which signals:** (a) *dropped*: the name was not listed again on t+1 … t+d−1. These are the ones a longer window would add; a name that is
  listed again is simply a new signal. (b) *all*: every signal of day t, the case of a list whose successor has not arrived.
- **Two exits:** (A) the original date, the close of t+11; (B) a full ten sessions from the late entry, t+d+10. An exit in a sell queue waits
  until the queue opens, as in the desk's own test.
- **Four price limits**, all known at the signal: none; at most the top of the published range (signal close plus one daily limit); inside the
  published range; at most the signal close.
- **Cost:** 1.25% per round trip, as on the desk.
- **Measure:** the mean of the day's trades, then over signal days, so a day with 100 signals counts once.

A window d passes for a band, an exit and a price limit only if, for both (a) and (b):
1. mean net return is positive in each of the desk's three periods (before 1400, since 1400, last 12 months): the desk's own rule;
2. since 1400 it is above zero with a chance of 5% or less, corrected for all the windows, exits, bands, limits and signal sets tried
   (max-t over blocks of 20 sessions, one family);
3. since 1400 it beats the same trade on the liquid names without a signal, bought the same day and sold by the same exit, with the same
   corrected 5% limit. Without this a window would "pass" only because the market rose.

The window shown is the longest run d = 1, 2, … without a gap in which every d passes. The present rule (d = 1) is put through the same
three lines and reported, whatever comes out.

## Result (data through 1405/09/30, run on 2026-12-26)

**No longer window passes, for any band, exit or price limit. A buy stays good for one session.**
576 late-entry cases were tried. Commit `ebc6ff9` holds the plan and the test as they stood before the first run; afterwards only the
output format changed.

Names not listed again, no price limit, a full ten sessions from the late entry (the kindest of the tested cases), since 1400, after cost:

| band | entered in session | trades | mean net | better than unlisted names that day | the same, last 12 months | chance |
|---|---|---|---|---|---|---|
| 30% or more | 1 (the rule) | 2,147 | +5.2% | +3.1% | +0.5% | 0.02% |
| | 2 | 1,142 | +2.9% | +1.0% | −0.7% | 84% |
| | 3 | 863 | +2.6% | +0.7% | −0.1% | 98% |
| 20 to 30% | 1 (the rule) | 13,516 | +2.9% | +1.8% | +0.1% | 0.02% |
| | 2 | 8,743 | +1.9% | +0.8% | −0.1% | 58% |
| | 3 | 7,050 | +1.7% | +0.6% | −0.4% | 79% |

- "Chance" is the third line of the test. For session 2 and later it is corrected for the 576 cases; uncorrected, session 2 is 5% and 2%.
- Late buys still made money on average, because the market rose: any liquid share bought that day did nearly as well.
- A price limit does not rescue a late buy. At or below the published top the advantage in session 2 is −0.1% (30% or more) and +0.2% (20 to 30%).
  What little a late buy keeps comes from names that had already run past the limit.
- With the original exit date (A) the advantage in session 2 is +0.9% and +0.7%, and from session 6 to 8 on the mean net turns negative: the
  holding time left no longer pays the 1.25% cost.
- About a third of the names are listed again at the next close. That is a new signal with a new deadline.
- **The rule itself:** entered on time it passes all three lines since 1400, but in the last 12 months its advantage over the other shares was only
  +0.5% and +0.1%. Most of its recent return was the market's.

Checks: session 1 reproduces the desk's own published record exactly (2,147 trades, +4.4%; 13,516, +3.5%, counted per trade); a separate
plain-loop program gave the same session-2 figures on a sample of days (`tests/desk/test_entrywin.py` repeats that check on made-up prices).

## What the page and the bot do with it

- Every desk buy shows its deadline (12:30 of the one session it is for), the highest price, and the session it is sold in. All three come from
  `market/jcal.js` (`entry`, `exit`) and the published sessions, so the page, the sell list, the Excel file and the bot give the same dates.
- After the deadline the buy leaves the list and the page says why it was not extended. A name on the next list is marked as listed before.
- Holidays still ahead are not known, so each one moves the sale date later; the page says so.
- `market/data/engine/entry-window.json` holds the figures the page shows. To repeat the test: `scores.py`, `calib.py`, then `entrywin.py`.

## Measured again with stricter fills (2026-12-30, docs/LOCK_RISK.md, data through 1405/10/08)

A day whose closing price lies at the upper limit is now a buy queue as well (no purchase), and one at the lower limit a sell queue (no sale). The answer is the same, one
session; the figures are lower. Since 1400, session 1: +4.7% net and +2.9 against the unlisted shares for odds of 30% or more (1,733 trades), +2.5% and +1.5 for 20 to 30%
(11,440 trades); in the last 12 months +0.9 and −0.3. Session 2: +0.3 and +0.7 since 1400, neither beyond chance. The page shows these figures.
