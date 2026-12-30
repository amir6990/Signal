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

## Result (2026-12-30, data to 1405/10/08)

Letters: 15,079 around capital increases and annual assemblies (`scripts/codal/capital.mjs`) and 39,765 on assemblies. The last 12 months hold 190 sessions, because the market was closed from
2026-02-25 to 2026-05-19, so that period has fewer events than a usual year.

**No case passes. No weight, no signal.** Net return after costs, and advantage over similar shares, of the best-known exits (all 25 cases and the 12 of the last days are in `runup-record.json`):

| Bought after | Sold | Since 1400: trades, net, advantage | 12 months: trades, net, advantage | Closed before the sale (similar shares) | Corrected p |
|---|---|---|---|---|---|
| invitation to the annual assembly | 3 sessions later | 1,577, −1.51%, +0.14 | 48, −1.75%, +0.38 | 15% (5%) | 0.84 |
| invitation, capital increase | 3 sessions later | 721, −1.35%, −0.09 | 69, −0.27%, +0.14 | 13% (5%) | 1.00 |
| invitation, capital increase | 5 sessions later | 721, −0.32%, +0.80 | 69, +1.65%, +1.23 | 57% (9%) | 0.063 |
| the board's proposal | 10 sessions later | 790, −0.83%, −0.49 | 82, +1.25%, −0.52 | 17% (16%) | 1.00 |
| the auditor's opinion | 10 sessions later | 792, +0.02%, +0.31 | 81, +3.17%, +0.45 | 19% (17%) | 0.87 |
| the request for the permit | 20 sessions later | 696, +3.18%, +2.09 | 48, +13.29%, +1.11 | 86% (30%) | 0.002 |

**The last days before the closing** (the claim itself): bought three sessions before the last open one and sold at its close, 34 of 100 trades before annual assemblies and 33 of 100 before capital-increase
assemblies made a profit after costs; net −1.80% and −1.92%, advantage −0.15 and −0.40 points. Two of the 12 cases
(ten sessions, annual and other extraordinary assemblies) are above zero in every period, on 170 and 50 trades with two each in the last 12 months, at a chance of 68% and 94%. So reading the assembly's
date from the notices is not worth starting.

**Before the notice**: from 20 sessions before to the day it is known, a share rose 0.1 points more than similar ones before the notice of an annual assembly, 0.3 before that of a capital-increase assembly
and 0.3 before the board's proposal. On average nothing was missed there.

**What does rise is the reopening, not the days before.** The one case with a small chance, the request for the permit held 20 sessions, fails line 5: 86 of 100 were closed for the assembly, half of those
for six sessions or more. Its advantage until the closing is −0.9 points and the rest, +2.5, comes at and after the reopening. Half of the trades (50 of 100) made a profit and the median net return is
zero. The figure is a total return: it counts the new shares or rights at once, though they can be sold only after the registration, a median of 63 days after the permit documents (a quarter took
130 days or more). So it could not have been cashed at that sale, and it is the opposite of what this work is for, money that cannot be got out.

**The one-month list**: its names with a capital-increase letter in the last 60 days did 0.3 points better than its others since 1400 (chance 17%) and 0.7 points worse in the last 12 months. No weight.

The rule of LOCK_RISK.md stays: a name with an open assembly is not bought. The page says on such a name that the rise before the assembly was tested and did not hold.
