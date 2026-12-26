# Altis with the PC off: the phone (market/live.js, phonecore.js, sw.js, since 2026-12-25)

- Every opening of Altis, on a phone or in this app, reads TSETMC directly (about 11 requests) and shows that session over the published
  files; the line under the menu says the session, the hour of the read, or that the update failed. No token and no tap.
- With the token saved in the phone's Altis («فرستادن داده»), the same read goes to `relay/relayw-<session>-<time>.json.gz` on the branch
  `altis-relay-data` once the session has closed, and `market-engine.yml` runs. The engine takes it only when it continues its last
  session (closes agree for 90% of the names); after a missed session the page does the full read by itself.
- With the reminder on, `phone-nudge.yml` sends an empty Web Push after each session until the data has arrived; the service worker reads
  and sends without the page being opened. A notification always says what happened. The push key is derived from `TELEGRAM_BOT_TOKEN`,
  so no new secret is needed; the devices' push addresses are in `phone/subs.json` on that branch, useless without the key.
- The phone's shareholder lists feed the fund watch through `fund-watch.yml` (`scripts/market/fundwatch-in.mjs`): the companies already
  published only; a holder appearing in another company is found by this app's full read.
- Not covered without the PC: the full Codal reading. Tests: `tests/market/test_phone_read.mjs`, `tests/e2e/test_market_live.js`.

## From the close to the list (since 2026-12-26)

- `market-chain.yml` (`scripts/market/chain.mjs`) follows every session: it starts the engine when a file is there and no run took it, retries
  twice, starts the option orders right after the desk, checks the published list (`market/chain.js`, `check`) and the files the page serves,
  and writes `market/data/chain.json`. The page, the Windows app and the bot say the stage from it; a list that is not built is never shown as 0.
- Late list: the bot and the Windows app warn once at 18:00 and once from 07:30 before the next session.
- A trading weekday on which TSETMC still names the earlier session after 13:30 is reported as closed (`phone/closed.json`), so a holiday
  announced late stops being awaited; a file of that day overrides the report.
- `market-replay.yml` rebuilds the last real session every night from a quick file and compares the list with the published one
  (`market/data/chain-replay.json`); the bot reports a failure.
- What this cannot do: TSETMC answers only a device in Iran. If neither the Windows app nor a phone is online there (VPN off) between a
  session's close and the next open, there is no list, and the page and the bot say so.
