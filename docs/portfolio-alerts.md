# Portfolio management and proactive alerts (2026-12-08)

Costs, fees and taxes are not considered anywhere (owner's decision).

## Files
| File | Role |
|---|---|
| `hub/js/core/portfolio.js` | Append-only trades ledger `hub.portfolio.v1`, derived positions (average cost), realized / unrealized P/L, weights, cash, versioned plans, `risk()` (pure), non-destructive migration of the old `e.positions`, derived view written back for the trading engine, AES-GCM hand-over file |
| `hub/js/core/posreview.js` | `decide()` / `step()` (pure): BUY_ADD, HOLD, REDUCE, SELL, MONITOR with evidence grade A/B/C and a reason; hysteresis; store `hub.posreview.v1` (state, log, entry snapshot) |
| `hub/js/core/palerts.js` | Alert taxonomy P1/P2/P3, `route()` (dedupe, cooldown, daily P2 cap, quiet hours), `digest()`, `replay()` (pure), in-app delivery, shell attention items; store `hub.palerts.v1` |
| `hub/js/models/portfolio-ui.js` | The three tabs of «My Investments» (positions and guidance, ledger, alerts and Telegram) and the Portfolio area provider |
| `hub-telegram/pfbridge.js` | Bot side: accepts the encrypted file, judges the holdings with the same code, sends P1/P2 and the daily digest |

## Rules that matter
* A position is derived from trades; nothing is edited in place. A mistake is a correcting trade.
* `hub.portfolio.v1` has one writer (`portfolio.js`). `hub.tradingEngine.v1 → e.positions` is a derived copy, repaired on every sync; the old array is kept in `P.legacy`.
* Migration and write-back wait until the browser store is fully read (`store.loaded()`); an unloaded store must never look like an empty portfolio.
* Grade A = the user's own rule (stop, target, invalidation level, weight cap, stale data). Grade B = tier-1 validated model. Grade C = unvalidated: at most MONITOR.
* A model verdict changes the recommendation only after two different data states; an own-rule trigger is immediate. A price move alone never alerts.
* P1 always immediate. P2 up to `p2cap` (5) per day outside quiet hours (23–07 Tehran), the rest in the digest (13:30 Tehran). P3 only in the digest. Cooldown 24 h per alert id.

## Hooks for tests
`Hub.portfolio.risk(positions, history, {cash})` and `Hub.palerts.replay(positions, snapshots, opt)` are pure and run in Node.

## Tests
`node tests/portfolio/test_portfolio_logic.js` · `node tests/e2e/test_portfolio.js` · `node tests/e2e/test_entry_persistence.js` · `node hub-telegram/test/test-portfolio.js`## Telegram: signals, not the portfolio (2026-12-09)
The bot no longer receives holdings, an encrypted file or `PORTFOLIO_PASSPHRASE` (removed on the owner's request: "in the Telegram bot I don't want the portfolio, I want signals"). Portfolio stops, targets and guidance alert inside the app only.
The bot sends the hub's trade signals: new, changed and ended signals and levels, target and stop hits, invalidation breaks, a daily digest at 13:30 Tehran, quiet hours 23:00–07:00 and dedupe. See `hub-telegram/README.md`.
Delivery audit: every message carries a "✓ دریافت شد" button; the published `hub/data/alert-status.json` (counts, priorities, times; no chat ids or symbols) feeds the alerts tab, which says exactly what is missing (token, `/start`, bot not run for 12 h, missed alerts).
