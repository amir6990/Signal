# Finance Hub — Telegram bot (information only, no trading)

Architecture: **Finance Hub signal engine** (`hub/js/core/*`, loaded unchanged in Node) → **notification engine** (`bot.js`: validity filter, dedupe, lifecycle detection) → **Telegram**.
The bot has no analysis of its own: every number comes from `Hub.unified` (the same join the app uses). It never places orders.

## Setup
1. Create a bot with @BotFather, copy the token.
2. `cp config.example.json config.json` and put the token in `config.json` **or** set env `TELEGRAM_BOT_TOKEN` (both git-ignored; never commit it).
3. `node bot.js` — send `/start` to the bot; the first chat becomes the owner (others are refused unless listed in `allowedChatIds`).
4. Tests: `node test/test-bot.js` (mock Telegram server).

## Where the data comes from / PC dependency
`dataSource.type = "dir"` reads `hub/data/*.json` next to the bot; `"url"` downloads them from the published Finance Hub site before each cycle.
Signals are only as fresh as those files: they are produced by the Hub's research/publish pipeline, **not by the bot**. If the PC (or whatever publishes the data) is off, the bot keeps running but will report «داده کهنه» and stops issuing new opportunities. For 24/7 operation run `node bot.js` on a small VPS (systemd/pm2) with `dataSource.type = "url"`; no GPU/PC needed since the bot only reads published files.

## Notifications (deduped by signal id + event, persisted in state.json)
buy opportunity · sell/exit · status change · stop hit · target hit (1..n) · signal ended/invalidated · invalidation-level break · model validity change · stale data / retest needed.
Nothing is sent while the Hub says the data is stale. Success probability is shown only when the validation measured it (AMMIM T5 target-before-stop); otherwise the backing text is shown.

## Not implemented (honest list)
Support/resistance-break and trend-change alerts beyond the invalidation level; per-target probabilities for targets 2–3; probable realization date; real portfolio (`/portfolio` lists the signals this bot issued, not your holdings).

## Signals, priorities and the delivery audit (2026-12-09)
The bot sends the hub's own signals. It does not know any holdings and needs no passphrase (the encrypted portfolio hand-over of 2026-12-08 was removed on the owner's request).
- **P1, always at once:** stop level hit, invalidation level broken. **P2, at once by day, held in quiet hours (23:00–07:00 Tehran):** new buy/sell signal, target reached, signal changed, levels moved, signal ended, stale data. **P3, digest only:** model-validity notes and the rest.
- **Daily digest** at 13:30 Tehran: open signals plus what was held back. Each event id is sent (or queued) once per chat.
- Every P1/P2/digest message has a "✓ دریافت شد" button; the press is the acknowledgement. Missed = P1 unacknowledged for 3 h, P2 for 12 h.
- The job publishes `hub/data/alert-status.json` (counts, priorities, times only) which the app's alerts tab reads. Settings: `signals: { quietFrom, quietTo, digestHour, digestMin }` in config.

## Signals and forecasts only (2026-12-09)
No holdings anywhere in the bot: `/buy`, `/sell`, `/positions`, position-change alerts and the encrypted portfolio hand-over are removed, and old holdings in an existing state file are dropped on load. `/portfolio` is now `/issued` (signals the bot has issued). `/forecast` and the daily digest list the latest range forecasts (`hub/data/fc-latest.json`: volatility-scaled ranges, not a direction call).

## Fast replies in the cloud (listener)

`.github/workflows/telegram-bot.yml` runs `node bot.js --live=335`: one GitHub Actions job stays up about 5.5 hours, long-polls Telegram (taps on "✓ دریافت شد" and commands are answered within seconds) and runs the data/signal cycle every 30 minutes (`live.cycleMinutes` in config). Each leg queues the next one at its start (concurrency group `telegram-bot`), so the gap between legs is the few seconds of the state-cache save. An hourly cron and `pacer.yml` only restart a broken chain. State is in the Actions cache; `hub/data/alert-status.json` is committed every ~10 minutes. Acceptance A09.3 for the bot measures listener uptime over the last 3 days (≥ 50 %). Limits: while no leg is up (GitHub outage, a failed leg) taps wait until the pacer restarts it (≤ 30 min); long-running Actions jobs are within GitHub's usage terms only for light work like this, so a free Cloudflare Worker webhook is the alternative if GitHub objects.
