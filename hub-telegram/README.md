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
