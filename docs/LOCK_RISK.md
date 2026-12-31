# Buys that get stuck: sell queues, halts, and the fills the back-test took for granted

Amir, 2026-12-30: four shares bought from our lists went into a sell queue or were closed right after the purchase (سبزوا, فسبزوار, فرود, پکرمان);
"if there is a problem in the checks and the calculations, correct it for all".

This part was written and committed before the results of the tests below were seen. What had been seen by then is listed at the end.

## What went wrong in the four cases

- **فسبزوار**: bought in time (1405/09/23), closed from 09/24 for a capital-increase assembly on 09/25 that had been announced on 09/14.
- **پکرمان**: closed from 10/08 for an assembly on 10/09, announced on 09/29.
- **فرود**: closed on 10/09. *Corrected the same day:* it had risen 52.6% within its window on 10/08, over the exchange's 50% line, but that is not why it was closed.
  Its letter (09:03, article 16 bis / 12 bis) closes it for at most two working days because important information the company had published was unclear; the company had
  announced on the evening of 10/08 that part of its production stops. No list could have known that. The 50% rule would still have kept it off the lists.
- **سبزوا**: a sell queue; no rule could be named that announced it. It was bought from the weekly list, whose rows showed neither a highest price nor
  the desk's own sell-queue warnings.

No list read the assembly notices, computed the 50% rule, or showed the desk's own sell-queue warning beside a buy.

## Part A: corrections (not subject to a test; they are applied whatever they do to the figures)

1. **Fills at the upper limit.** A purchase at the close was refused only when the whole day was one price at the upper limit. A day whose closing
   (volume-weighted) price itself lies at the upper limit is a buy queue as well: it now counts as not filled.
2. **Sales at the lower limit.** A sale was refused only when the whole day was one price at the lower limit. A day whose closing price lies at the lower
   limit now counts as a sell queue too, and the sale waits.
   "At the limit": within 0.3 points of the day's limit, and within 0.1% of the day's high (low).
3. Every published figure of the short rule, the late-entry table, the short buys' smart-money filter and the weekly list is computed again with 1 and 2.
4. The share of trades that met a full sell queue or a closed symbol, and the sessions the sale was late, are published beside the returns.
5. The weekly list gets a highest price: 10% above the price of the list's day, the limit already tested in MEDIUM_TERM.md, if the repeat with 1 and 2 still
   accepts seven buying sessions with it; otherwise the page says that a limit has no support.

The queue odds themselves (what counts as a full queue for the model) do not change.

## Part B: three warnings known at the signal, for every share

- **R50**: two closes in a row at the upper limit would take the close more than 50% above the close 15 sessions earlier (window started again after a halt),
  or two at the lower limit more than 30% below it. The exchange's rule: https://learning.emofid.com/rules-of-halting-or-reopening
- **MEET** (whether the rise before an assembly can be bought was tested apart, `ASSEMBLY_RUNUP.md`: no): an invitation to a shareholders' assembly is on Codal, is at most 45 days old, and no decisions of an assembly were published since. The symbol is
  closed one working day before. Codal's letters from 1400 on, so this one is tested from 1400 only.
- **SQ**: the desk's own sell-queue warning as it stands (5-session odds of 12% or more, or next-session odds of 6% or more).

Lists: S0 the short rule (buy-queue odds of 20% or more), S1 the part of it that is published (upper half by smart-money index), M the weekly list, bought in
its sessions 1 to 7. The warning is read at the close before the purchase. Fills as in part A.

A trade is **locked** when, after the day of purchase and up to its planned sale, there is a full sell queue or a market session without a trade in it.

Lines, for each warning and list:
- (a) the locked share of the warned names is higher than that of the other names of the same list and day, since 1400 and in the last 12 months, with a chance of 5% or
  less since 1400 (blocks of 60 sessions, corrected for all warnings and lists by the maximum);
- (b) leaving the warned names out does not cost return: the list's daily mean net return falls by no more than 0.10 points since 1400 and no more than 0.10 points in
  the last 12 months.

(a) and (b): warned names leave the buy list and are named below it with the reason. Only (a): they stay and the row carries the warning. Neither: no weight and no
warning, except that an announced assembly and the 50% rule are facts and are always shown. The warnings that pass are then taken out together and must meet (b) again
and leave at least half of the names on a typical day. Robustness, reported and not used to choose: one and three limit days in R50, 30 days in MEET.

(b) is a line against harm, not a claim of a better return: the aim of the change is fewer locked purchases.

## Part C: one verdict per symbol, written before any result of part B or C was seen (2026-12-30, 11:35 Tehran)

Amir, 11:15: "tell me exactly: buy or not; will it be a buy queue or a sell queue. When you say 17% I do not know what to do with it."

**The verdict** is one of two words, buy or do not buy, with the time it is for and one reason.
- *Buy*: the symbol is on a list that is still open (short, or one month), no rule of part B took it off, and it is neither closed nor in a full queue now.
- *Do not buy*: everything else. The reason is the first that holds: closed now; assembly announced; near the 50% rule; sell queue likely; no signal.
- A symbol on both lists gets one verdict, for one month, because that list has a buying period; it is not listed twice.
- A name under a warning that passed only (a) stays "buy" with the warning in words, and is not on the list of exits at the same time. A name that is "do not buy"
  may be on the list of exits.

**The queue in words** comes from the model's odds for the next 5 sessions, `u` (buy queue) and `v` (sell queue):
- `u` or `v` at 50% or more: that queue is likely.
- otherwise "most likely neither"; with one side at 10% or more and at least twice the other: "if there is a queue, a buy (sell) queue is the likelier one".
- otherwise: neither side is named.

What happened is judged on every liquid share and session, on the first day within the 5 sessions whose close lies at a limit (part A), buy side or sell side.
A group's words are used only if, since 1400 and in the last 12 months alike, (likely) that queue came first in more than half of the cases, (leaning) that side came
first at least twice as often as the other and no queue at all was the commonest outcome. A group that fails is worded as the next weaker one.
Percentages stay behind a tap, with their meaning.

**The score of the verdicts**, with the fills of part A, on the page: of 100 buys, how many ended with a profit after costs, how many met a sell queue or a closed symbol on the way,
and the same two for the other liquid shares.

**The short list.** If its published part (S1) has no advantage over the other liquid shares since 1400 or in the last 12 months after part A, the page says so in its first line and
Amir decides what becomes of the list. Nothing is tuned to save it.

## Seen before this was written

The six purchases; the chance of a halt after the 50% line is crossed (61 to 70% the next session, against about 1% on an ordinary day); for S0 with the old fills, 38%
of trades locked within 10 sessions since 1400 against 20% of the other liquid shares, and the effect of a looser form of A1 and A2 on S0 (net since 1400 3.3 → 2.7).
Nothing about R50, MEET or SQ splitting returns or locks.

## Result (data through 1405/10/08, run on 2026-12-30)

### Part A: the figures as they should have been

Mean net return per list day after 1.25% cost, advantage over the other liquid shares, old fills → stricter fills:

| List | Net since 1400 | Advantage since 1400 | Net, 12 months | Advantage, 12 months |
|---|---|---|---|---|
| Short rule, all (S0) | 3.34% → 2.87% | +2.15 → +1.87 | 3.96% → 3.15% | −0.13 → −0.42 |
| Short list as published (S1) | 4.34% → 3.96% | +2.63 → +2.48 | 4.28% → 3.60% | +0.13 → −0.07 |
| One-month list (M), buying sessions 1 to 7 | 2.70% → 2.61% | +1.60 → +1.61 | 9.31% → 8.94% | +1.48 → +1.45 |

**The short list has had no advantage over the other shares in the last 12 months.** Its first line on the page says so, and Amir decides what becomes of it. The one-month list keeps its
advantage and still passes its own test for all seven buying sessions (`docs/MEDIUM_TERM.md`), with the 10% limit too, so it now shows a highest price. Its cases of 40, 60 and
120 sessions were not run again.

### Part B: the warnings

Share of purchases locked (warned against the other names of the same list), and what leaving the warned names out does to the list's net return:

| List | Warning | Purchases since 1400 | Locked, warned / others | Chance | Return, since 1400 / 12 months | (a) | (b) |
|---|---|---|---|---|---|---|---|
| S0 | R50 | 190 (1.4%) | 56% / 29%; 12 months 51% / 33% | 3.3% | +0.00 / +0.01 | yes | yes |
| S1 | R50 | 57 (1.0%) | 56% / 25%; 12 months 59% / 28% | 14.0% | +0.01 / +0.01 | no | yes |
| M | R50 | 958 (0.8%) | 34% / 25%; 12 months 69% / 35% | 2.2% | −0.01 / +0.07 | yes | yes |
| S0 | MEET | 441 (3.3%) | 96% / 27%; 12 months 98% / 31% | under 0.1% | −0.01 / −0.16 | yes | no |
| S1 | MEET | 162 (2.9%) | 98% / 23%; 12 months 100% / 27% | under 0.1% | −0.04 / −0.15 | yes | no |
| M | MEET | 5,256 (4.4%) | 96% / 22%; 12 months 94% / 34% | under 0.1% | −0.02 / −0.06 | yes | yes |
| S0 | SQ | 1,383 (10.5%) | 39% / 29%; 12 months 38% / 32% | 12.4% | +0.05 / +0.15 | no | yes |
| S1 | SQ | 552 (9.8%) | 35% / 24%; 12 months 34% / 28% | 82.5% | +0.08 / +0.27 | no | yes |
| M | SQ | 3,713 (3.1%) | 39% / 25%; 12 months 36% / 35% | 1.8% | −0.05 / −0.57 | yes | no |

**An announced assembly is the strongest of the three:** about 96 of 100 such purchases ended in a closed symbol before the planned sale. On the one-month list it passes both lines and leaves the list. On the
short list it passes (a) and fails (b), by 0.05 points too much in the last 12 months: shares before an assembly rose more than the others.

*Departure from the plan, after the result was seen:* by the rule it should have stayed on the short list with a warning. It is taken off there too. A purchase that is closed nineteen times out of
twenty is what Amir complained of, and one symbol cannot be "buy" on one list and "do not buy" on the other. The price is about 0.15 points a list day of the short list's return in the last 12 months.

The letters were read twice: the first read stopped at the limit of requests, before the decisions of 1400 and early 1401, so invitations of those years looked open for 45 days. The table is from the
complete set (39,765 letters). Neither a rule nor a line was changed in between, and each line had the same answer both times.

R50 for S1 alone fails (a), because only 57 purchases carry it; it leaves the short list all the same, since the published half is part of S0, where it passes. The one- and three-day forms of R50 point the
same way in every list.

**What this does not solve:** the 50% rule touches about one purchase in a hundred and assemblies three to four. Most locked purchases are ordinary sell queues, which no test here could announce.

### Part C: words and score

| Word given | Cases since 1400 | Buy queue came first | Sell queue came first | Neither | The same, 12 months |
|---|---|---|---|---|---|
| buy queue likely | 160 | 74% | 7% | 19% | 11 cases, all buy |
| buy queue the likelier one | 65,746 | 44% | 16% | 40% | 55% / 23% / 22% |
| sell queue the likelier one | 3,341 | 22% | 35% | 43% | 50% / 27% / 24% |
| neither side | 353,453 | 13% | 9% | 78% | 44% / 30% / 26% |

- "Buy queue the likelier one" came true at least twice as often as the other side in both periods. **"Sell queue likely" fails and is never said:** in the last 12 months a buy queue came first more often
  even there. The model cannot foresee a sell queue. A sell queue is therefore reported only when it is there at the last close, and such a name is "do not buy".
- *Departure from the plan, after the result was seen:* the clause "no queue at all was the commonest outcome" failed for the buy side. The word is used, and the half sentence "most likely neither"
  was dropped, since it was the part that was wrong. "Buy queue likely" had 11 cases in 12 months, too few, so it is worded as the weaker one.
- A name in a sell queue at the last close is "do not buy", as part C orders. Measured afterwards: for the one-month list such purchases brought 0.67% against 2.30% for the rest. A sell queue opened in the
  next session in 77% of the cases since 1400.

Score of the verdicts as now given (warned names and names in a sell queue left out):

| List | Period | Purchases | With a profit after cost, others | Met a sell queue or a closed symbol, others | Net | Advantage |
|---|---|---|---|---|---|---|
| Short list | since 1400 | 5,328 | 63%, 51% | 24%, 20% | +4.01% | +2.46 |
| Short list | 12 months | 2,721 | 63%, 58% | 30%, 28% | +3.54% | −0.20 |
| One-month list | since 1400 | 108,813 | 52%, 46% | 22%, 30% | +2.58% | +1.58 |
| One-month list | 12 months | 8,428 | 64%, 60% | 32%, 43% | +8.92% | +1.42 |

### What became of the short list (Amir, 2026-12-30)

"Take the short list off." From the list of 1405/10/09 on the short rule gives no buy: `market/verdict.js` (`OFF`) holds the day, `forecast.mjs` puts its names in `info` instead of `orders`, and
the page, the Excel file and the bot show them as information. Buys of earlier lists keep their sale dates. The desk still builds and logs the list, so its record goes on being measured; nothing turns it
on again by itself.

To repeat: `scores.py`, `calib.py`, `locktest.py`, `wordtest.py`, then `locktest.py record`; every day `lockday.py`.

## The highest price is part of the verdict (2026-12-30, after the first look at the live page)

The one-month list was tested with a highest price, 10% above the close of the list's day. The page showed that price beside each name, but counted a name above it among the buys, and compared it with the
prices of the page's own market read, which was three sessions old that day. On the closes of 1405/10/09, 23 of the 46 names shown as «بخر» were above their highest price. Since then `lockday.py` writes the close of the
names on the open weekly lists (`px`), and `market/verdict.js` gives «نخر» to a name above it, on the page, in the Excel file and in the bot. Prices read by the device itself decide when they are at least as new as the
list, so a name that comes back below its highest price within the buying period is «بخر» again.

## Why a closed symbol is closed (2026-12-30, evening)

The table for holders said "closed for a general assembly" of فرود. The page took any open invitation as the reason. فرود had been invited to an assembly on the evening of its last
trade, for a day at least ten days away, and was closed the next morning for something else. The rule was wrong for every closed symbol with an invitation, and a symbol without one
was called unexplained although its letter was on Codal.

`scripts/codal/meetings.mjs closed` now reads the reason from the letters of this very closure (from the day of the last trade on): suspension; registration of the capital
increase; decisions of an assembly held while closed; unclear important information (16 bis / 12 bis); conference after a move of more than 50% up or 30% down;
important information of group A or B. An assembly ahead is the reason only when the next session can be ten days or more after the invitation (Commercial Code, article 98).
Checked on the closures since 1400 that began with an invitation open: with 10 to 44 days 96% (of 6,109) had their assembly while closed, with 2 to 9 days 37% (of 670).
A letter that came in the middle of a closure is shown without a deadline; a closure without a letter is called unexplained. An answer is kept for as long as the same
closure lasts, because the list of letters goes back ten days only. The file `meet.json` holds one code and one day per closed symbol, no letter.

On 1405/10/09, 54 of 58 closed symbols have a reason. The ten symbols whose halt a news site quoted from the supervisor's messages that morning and that stayed closed all
day (زشک, وبصادر, ددام, قشرین, فرود, فافزا, پرسپولیس, نیرو, شلرد, شکبیر) agree with it.

After the registration of a capital increase: of 49 closures since 1400, 37 opened by the third session after the letter and 47 by the fifth.

Two old codes that carry the name of a share still trading (کاریز, شکبیر) made that share look closed for weeks. One row per name now, the one that traded last.
