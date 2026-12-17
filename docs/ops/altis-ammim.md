# AMMIM in Altis (stage C of the Finance Hub model port)

Altis now fits, selects and scores the Finance Hub's AMMIM models itself, on its own data. It no longer copies them from
`hub/data/ammim.json`; `scripts/market/forecast.mjs` reads `market/data/engine/ammim.json` first and the Hub's file only
while Altis has not published its own.

## What runs where

| Step | Code | When |
|---|---|---|
| Price history store (gold, coins, FX, crypto, oil, metals, US 10y, TSE indices, funds) | `scripts/market/engine/hist/` | first run seeds from `hub/data`; then every run adds the latest public bars |
| Share panel (stock family) | `scripts/market/engine/ammim/shares.py` | every run, from the Altis daily panel |
| Walk-forward per family and horizon (5, 20, 60 sessions) | `scripts/market/engine/ammim/am.cjs` | refit: first run, then every 28 days |
| Multiple-testing decision, final models, version | `scripts/market/engine/ammim/pub.cjs` | after a refit |
| Today's forecasts | `scripts/market/engine/ammim/score.cjs` | every run without a refit |
| Workflow | `.github/workflows/market-ammim.yml` | after each successful `market-engine` run, a daily schedule, or by hand |

The model code (`cycles.js`, `modellab.js`, `ammim.js`, `ammimlab.js`) is the Finance Hub's, unchanged. The pre-registered
candidates, splits, cost model and Benjamini–Hochberg decision over all 180 tests are the Hub's; nothing about them is
tuned here. The fixed-income family keeps its frozen pre-registered result (`frozen/am-fixed.json`) so the test count stays 180.

## Data sources (public, no sign-in)

- TGJU summary history: mesghal, 18k and 24k gold, coins, ounce, silver, USD, EUR, AED, USDT, Brent.
- CoinGecko daily: BTC, ETH.
- CNBC bars: WTI, natural gas, copper (converted to USD per tonne), aluminium.
- US Treasury daily par yield curve: 10-year.
- TSETMC: total and equal-weight index history; each fund's last 30 sessions.

The store is append-only: a source only adds days after the store's last stored day and never rewrites earlier ones. This
keeps the seeded history exactly as the Hub studied it. It matters because CNBC labels some 2025-2026 days of WTI, natural gas
and aluminium one trading day later than the Hub's own series; splicing those in would mix two date conventions. Before it
appends, a source's close for the store's last day must agree with the stored close within 1%, or nothing is appended and the
run reports the series as failed. To rebuild the store from the repository's raw prices, run the workflow with `reseed`.

If no source answers, the store is left as it was and the run reports it; forecasts are not made from a stale family
(an asset more than 10 days behind its family's newest bar gets no forecast).

## Fidelity checks (tests/market/test_ammim_family.mjs)

- The 9 non-stock families built from the Altis store are identical to the Hub's (`famlib.js`).
- The Hub's stored models scored on the Altis families give the Hub's own forecasts for gold, FX, crypto, equity funds,
  commodity funds, commodities, world and index (max difference below 0.001).
- Stock family on a common cut (2026-12-08): 631 Altis shares vs 626 in the Hub; direction agreed on 623 of 623 (5-session)
  and 619 of 623 (20-session); 20-session score rank correlation 1.000. The small differences come from volume: the Altis
  panel has traded value but not share count, so volume is value divided by close.

## Window and extra data

The stock family starts on 2021-08-31, as in the Hub. Altis has share history back to 2001; using it, or any other extra
data, counts as a change to the model and goes in only after its own walk-forward, out-of-sample, after-cost test shows
an improvement. The Hub switch (`mk.fc.hub`) is removed once those tests are done.
