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
