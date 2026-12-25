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
