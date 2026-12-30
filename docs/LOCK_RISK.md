# Buys that get stuck: sell queues, halts, and the fills the back-test took for granted

Amir, 2026-12-30: four shares bought from our lists went into a sell queue or were closed right after the purchase (سبزوا, فسبزوار, فرود, پکرمان);
"if there is a problem in the checks and the calculations, correct it for all".

This part was written and committed before the results of the tests below were seen. What had been seen by then is listed at the end.

## What went wrong in the four cases

- **فسبزوار**: bought in time (1405/09/23), closed from 09/24 for a capital-increase assembly on 09/25 that had been announced on 09/14.
- **پکرمان**: closed from 10/08 for an assembly on 10/09, announced on 09/29.
- **فرود**: closed on 10/09 under the exchange's rule for a rise of more than 50% within 15 sessions; it had risen 45% on the evening before.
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
- **MEET**: an invitation to a shareholders' assembly is on Codal, is at most 45 days old, and no decisions of an assembly were published since. The symbol is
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

## Seen before this was written

The six purchases; the chance of a halt after the 50% line is crossed (61 to 70% the next session, against about 1% on an ordinary day); for S0 with the old fills, 38%
of trades locked within 10 sessions since 1400 against 20% of the other liquid shares, and the effect of a looser form of A1 and A2 on S0 (net since 1400 3.3 → 2.7).
Nothing about R50, MEET or SQ splitting returns or locks.
