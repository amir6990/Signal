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

## My portfolio in Telegram (2026-12-08)
The app can hand the bot the holdings so it can alert on stops, targets and deterioration while the app is closed.
1. In the app: *My Investments → Alerts & Telegram → make the encrypted portfolio file* (choose a passphrase of 8+ characters). The file holds positions, plans, cash and alert settings (no trade history), encrypted with AES-256-GCM (PBKDF2, 200 000 rounds).
2. Add the same passphrase as the repository secret `PORTFOLIO_PASSPHRASE` (Settings → Secrets and variables → Actions). The repository is public: nothing readable is ever committed or cached, only the ciphertext.
3. Send the file to the bot in the owner chat. The bot checks that it decrypts, keeps only the encrypted copy in its state, and deletes your message if Telegram allows. Send a new file after every important change of the portfolio. `/mypf` shows the current guidance.
What the bot sends (same code as the app: `Hub.posreview`, `Hub.palerts`): P1 immediately (stop hit, thesis level broken, validated-model sell, stale data on a holding), P2 by day up to the daily cap, a daily digest after 13:30 Tehran. Grade C (unvalidated) evidence can only produce MONITOR. No alert for a price move alone.
Timeliness: the workflow also runs right after every `cloud-engine` run. GitHub's own scheduler still skips most 10-minute runs, so a stop alert can be hours late; an external scheduler calling the workflow every 10–15 minutes, or a small VPS running `node bot.js`, removes that limit.
Tests: `node test/test-portfolio.js` (mock Telegram). `test-bot.js` has 3 failures that exist without these changes.
