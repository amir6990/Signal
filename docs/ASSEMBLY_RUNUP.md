# Do shares rise before an assembly or a capital increase, and can it be bought?

Amir, 2026-12-30: "when a company plans an assembly, or an assembly for a capital increase, its shares usually turn positive some days before. Check these too and take them into account in the
calculations and the signals."

This plan was written and committed before any result was seen. What had been seen by then is listed at the end.

## Two different questions

1. **Is it so?** The path of the price from 20 sessions before a letter to 20 sessions after it, against similar shares of the same days. Description only; no line to pass.
2. **Can it be bought?** Only what comes after the letter is public can. A rise before the notice cannot, and is reported apart.

## The letters

Codal's letters from 1400 on (BrsApi): symbol, kind and time of publication. A letter out before 13:00 of a session is known at that session's close, a later one at the next. Corrections do not start
a new event, and neither does a second letter of the same kind for the same symbol within 60 days. Funds are left out.

| Event | Letter |
|---|---|
| Y | invitation to the annual ordinary assembly |
| O | invitation to an ordinary assembly held out of turn |
| C | invitation to an extraordinary assembly, when the board's proposal of a capital increase was published within the 365 days before and no registration since |
| E | any other invitation to an extraordinary assembly |
| P | the board's proposal of a capital increase |
| A | the auditor's opinion on it |
| M | the request for the permit (documents of the capital increase) |

The date of the assembly and the source of the increase (retained profit, revaluation, cash) stand in the body of a letter, which this source does not give. So no rule here uses the assembly's date, and
the source is not tested.

## The trades

Bought at the close of the next session after the letter is known, by the fills of `docs/LOCK_RISK.md` part A (no purchase in a buy queue, closing price at the upper limit included; no sale in a sell
queue or a closed symbol: the sale waits). Names must be in the desk's liquid list at the letter. A name closed or near the 50% rule at that close is not bought. Cost 1.25% a round trip.

- **Invitations (Y, O, C, E)**: sold at the close of the 2nd, 3rd, 4th or 5th session after the purchase. The law asks for at least ten days between the notice and the assembly, so an exit this early
  is mostly before the symbol is closed. If the symbol is closed first, the trade ends after the reopening, with whatever that brought.
- **Capital-increase letters (P, A, M)**: held 5, 10 or 20 sessions.

That is 4 × 4 + 3 × 3 = 25 cases, one family.

**Similar shares**: the liquid shares without any open event (none of the seven letters in the last 45 days), bought and sold on the same days with the same fills, in the same third by return of the
last 15 sessions and the same half by daily value. The advantage is the trade's net return less their mean.

## Lines, all of them

1. At least 100 trades since 1400 and at least 30 in the last 12 months.
2. Mean net return above zero since 1400 and in the last 12 months.
3. Advantage over similar shares above zero in 1400 to 1402, from 1403 on, and in the last 12 months.
4. The advantage since 1400 has a chance of 5% or less, corrected for the 25 cases (maximum over blocks of 20 sessions; a day's trades count once).
5. The locked share (LOCK_RISK.md) is not higher than that of the similar shares by more than 10 points: a trade that mostly ends in a closed symbol is not what this is for.

If several cases pass, the one with the largest smallest-of-three advantages of line 3 is taken, for each group (invitations; capital-increase letters).

**A case that passes** becomes a buy of its own kind with a buying day, a latest day of sale and its reason in plain words. A symbol keeps one verdict: a one-month buy that is taken off for an open
assembly may be "buy until day X" by this rule, never both.

**A case that fails** gets no weight. The page says what was found.

## The last days before the closing (added 09:26Z, before any result)

Amir's words are about the days before the assembly itself, not the days after the notice. The date of the assembly is printed in the notice, so whoever reads it can buy a fixed number of sessions before
it. Our source does not give that date, but the closing of the symbol shows it afterwards. So this part takes the closings that belong to an assembly: an open invitation, and the assembly's decisions
published from the day of the closing to 10 days after it began. Closings where the 50% rule was near on the last open session are left out, because a rise causes those.

Bought at the close 3, 5 or 10 sessions before the last open session, if the invitation was known by the evening before; sold at the close of the last open session; same fills, costs and similar shares. A
sale that a sell queue stops waits for the reopening. 4 kinds of invitation x 3 lengths = 12 cases, their own family, lines 1 to 4 as above.

It cannot become a signal by itself, because it knows the closing day from later data. **If a case passes**, the assembly's date has to be read from the notices and the test repeated with it. If none
passes, that work is not worth starting.

## Two more figures, reported and not used to choose

- **Those who stayed**: from the purchase through the closing to the first and the fifth session after the reopening, in total return (dividend and capital increase included), against similar shares.
- **The one-month list**: whether its names with a P, A or M letter in the last 60 days did better than its other names, since 1400 and in the last 12 months.

## Seen before this was written

From the test of LOCK_RISK.md: names of the buy lists with an open assembly were closed before the planned sale in 96 of 100 cases; on the short list their mean net return was 3.2% against 2.9% for all since
1400, and 6.2% against 3.2% in the last 12 months; on the one-month list 3.0% against 2.6%, and 10.5% against 8.9%. So a small plus for names with an open assembly is expected; how much of it can be
bought and sold before the closing is not known.
