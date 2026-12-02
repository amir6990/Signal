# hub-live — Finance Hub live market-data collector (Directive 43)

Independent local process (Node ≥ 24, no npm deps). It polls sources, normalises, validates, reconciles, stores in SQLite and serves a **read-only local API** on `127.0.0.1:8791`.
The Hub app, the Telegram bot and the monitor page read ONLY from it. It needs no browser, no refresh and no cloud AI; the internet is still needed to receive data.

Pipeline: connectors → normalisation → validation (quarantine) → reconciliation (conflict flagged, never silent) → central store (SQLite) → engines.

## Run
```
cd hub-live
copy config.example.json config.json
node probe.js            # FIRST: tests every source from YOUR network and writes probe-report.md (reachability, parse, measured delay)
node main.js             # collector + API + monitor  → http://127.0.0.1:8791/
powershell -ExecutionPolicy Bypass -File install-autostart.ps1   # start with Windows, auto-restart
```
Behind v2rayN: `set NODE_USE_ENV_PROXY=1` and `HTTPS_PROXY=http://127.0.0.1:<http-port>` (see start-hub-live.bat).
The Hub app auto-detects `http://127.0.0.1:8791` (tool «مرکز پایش داده زنده»); the bot uses `liveBase` in its config or `HUB_LIVE_URL`.

## Honest status (what is proven, what is not)
Cloud sandbox cannot reach any market-data host, so **no connector was verified against a real endpoint in this build**. 32 mock-based tests prove the logic
(validation, failover, reconciliation, aging, persistence, recovery, backfill, API). The `verified` field of each connector says what had run on your PC in earlier directives. Run `probe.js` to turn "docs" into measured facts.

| Class | Primary | Alternate | Real-time? | Notes |
|---|---|---|---|---|
| Iranian stocks/funds | TSETMC | none independent | live while open (poll 15 s) | unofficial public JSON; no published terms; no second independent source |
| Gold, coins, FX (free market) | TGJU (5 mirrors, one operator) | Yahoo for ounce only | near-live, delay unmeasured | mirrors share one operator → not independent |
| USDT/IRR | TGJU | Nobitex, Wallex, Bitpin (independent) | live | cross-checked; conflict flagged >0.6% |
| Crypto (BTC, ETH) | KuCoin | Bitget, MEXC, Nobitex, Wallex, CoinGecko(delayed) | live (5 s) | KuCoin/Bitget/MEXC spot shapes from docs, not run live |
| World (ounce, oil, rates) | TGJU | Yahoo (unreliable from Iran) | delayed | |
| Options (o:*) | — | — | not implemented | |

Real-time is never claimed from the source's name: each record carries event time, receive time and delay; status Live/Delayed/Stale/Offline/Closed/Estimated is computed from them (`policy` in engine.js). Stale or offline assets are blocked from new signals.
Costs: all sources are free; no paid subscription is configured. Licence column in `probe-report.md` / monitor page: public endpoints without published API terms are treated as unofficial — verify before relying on them commercially.
