# Altis — Windows app (named «Market Watch» / «دیده‌بان بازار» until 2026-12-16)

Windows application of the market platform (`market/`, https://amir6990.github.io/Signal/market/), separate from Finance Hub.

- **Download:** https://github.com/amir6990/Signal/releases/download/market-desktop-latest/Altis-Setup.exe
- The window opens the live platform, so a change to `market/` reaches the app with no new installer. The platform's service worker
  keeps the last pages and data, so after one good start the app also opens without internet; with nothing cached it shows
  `offline.html` and tries again every 30 s.
- Symbol pages read TSETMC straight from the market; the app adds a CORS header to TSETMC answers for its own window only (`rules.js`).
- Links that leave the platform (Codal letters, TSETMC pages) open in the default browser.
- **Codal, read by the app itself** (`codal.js` + `codalread.js`; works without a GitHub token, faster with one). What a page says is read by Finance Hub's code
  (`vendor/codal.js`, `vendor/codalwatch.js`, byte-identical copies of `hub/js/core/`, checked by `tests/codal.test.js`). Which
  request goes next is `codalread.js`. Since 2026-12-27 the LIST of letters does not come from Codal: `.github/workflows/codal-list.yml`
  (`scripts/codal/list.mjs`) reads it from BrsApi once an hour, with the link of every letter, into the draft release `codal-private`
  (private: BrsApi's rules forbid passing its service on), and the app fetches it with the token saved for the relay
  (`relay.js` `privateFile`). While that list is under 6 hours old Codal gets no feed page and no search, only one page per income
  statement not read yet: the desk's shares first, then by market value, the newest period of each, never opened twice. BrsApi has no
  figures of statements, so those pages still come from Codal. Letters known only from the list are marked `b` and are left out of the
  published `hub/data/codal.json` (`pubRec`). Without a token, or with an old list, the earlier way goes on: the market's newest
  letters (every 10 min, every 30 while statements wait) and one search per share never read.
  Codal answers HTTP 429, or a captcha page, to an address that asks too often, so requests are spread evenly over an hourly
  allowance (30 at first, +10 after a clean busy hour up to 120, ×0.7 after a block, never under 10, and for a day after a block at
  most 85% of the rate that met it) kept across restarts in `userData/codal-store-pace.json`. After a refusal nothing is sent for 30
  min, doubling to 2 h; a captcha is never answered. On 2026-12-27, 637 pages were left: about 10 hours of the app being open if Codal
  never refuses, 16 to 28 if it allows 60 to 30 an hour, 45 at 20 an hour (simulated with `tests/codalread.test.js`'s Codal).
  Once per version of the check, four TSETMC addresses are read for one share to learn whether TSETMC holds the statements' figures;
  sizes and a short sample are in `codal-status.json` (`tse`).
  The history backfill gets nothing while a share still waits for its regular reading, and a try that never reached Codal does not
  count against the allowance (both since 2026-12-26). When Codal does not connect, one request to TSETMC tells a VPN or a cut line
  from a fault on Codal's side, and the next try is 3 minutes later. `status.journal` holds the last 15 answers (time, what, HTTP
  code or error, count); the fundamental page shows them.
  With the token, the result is merged with the published `hub/data/codal.json` (second computer, Iran server, Finance Hub) before
  each publish, so no reader removes another's symbols. `codal-status.json` reports `coverage` (shares, read, with EPS, waiting, and the
  names without a readable statement with the reason) and `pace` (allowance, requests this hour, blocks in 24 h).
  Letters + trailing EPS are stored in `userData/codal-store.json`. The window gets
  it through `preload.js` (`window.mktApp`, only on the live platform's pages); `market/fundamental.js` merges it with Finance Hub's
  published `hub/data/codal.json` (newer record per symbol wins), shows the app's own status and last read, and reads a symbol on the
  spot when its page is opened. `market/forecast.js` («پیش‌بینی») reads the same store to show trailing EPS, P/E and the newest
  letter beside each order, as context only. Menu: «خواندن کدال همین حالا». Codal answers only from an Iranian IP (VPN off).
- **Codal history backfill** (`history.js`, menu «بازخوانی صورت‌های مالی کدال»): reads, once, every listed company's income
  statements published since 1399/01/01, for testing fundamental signals with only what was known on each past day. Companies from
  `market/data/all.json` (largest market value first, funds left out); for each, its statement letters from search.codal.ir (first
  the query narrowed to statements, `Category=1&LetterType=6` as codalpy uses, kept only if ≥80% of results are statement titles,
  else the full list filtered by title); the FIRST letter published per (company, period end, consolidated/separate); its income
  statement page (SheetId=1) kept as rows with labels and numbers by period end, plus Finance Hub's trailing EPS. Newest first.
  Shares codal.js's request line and gets at most half of its hourly allowance, and only once every share is read, so it is slow on purpose. Three failures in a row pause it 15 min; a company whose list fails
  3 times is set aside and named. State in `userData/codal-history/state.json`, one line per statement in `statements.ndjson`;
  it carries on after the app is closed and reopened. The PC is kept from sleeping while it runs; the taskbar shows progress.
  «ذخیرهٔ فایل برای ارسال» writes one `.ndjson.gz` (a first line describing the run, then the statements). Nothing is sent anywhere.
- Own appId (`ir.amir.marketwatch`), install folder and settings, so it installs beside Finance Hub.
- Updates of the app shell: `.github/workflows/market-desktop-release.yml` builds on every change to `market-desktop/` and publishes
  to the fixed tag `market-desktop-latest`; installed copies check 15 s after start and every 6 h. Version 1.0.<run number>.
- Keys: F5 reload, Ctrl+Shift+R reload without cache, Alt+Home home, Alt+←/→ back/forward, Ctrl+= / Ctrl+- zoom, F11 full screen.
  Alt shows the menu.
- Tests: `npm test` (rules, the Codal reader against a fake Codal, the fundamental page with and without the app, the history backfill against a fake Codal).

## Sending market data to the cloud engine (relay.js, since 2026-12-17)

Since 2026-12-16 19:44 UTC TSETMC and TGJU do not answer GitHub's runners, so the cloud engine (`market-engine.yml`) could not
add new sessions. They do answer a computer in Iran. With a GitHub token saved from the menu
(«فرستادن دادهٔ بازار به Altis» → «ثبت توکن GitHub…»), the app:

- every 30 minutes asks TSETMC for its latest session; once that session has closed (after 13:00 Tehran) and has not been read
  completely yet, reads the last 60 daily rows of every name the engine follows (`codes.json` in the release `market-state`,
  plus the platform's `all.json`), the total index history, and the TGJU series of the engine's reference file;
- keeps the result in `relay/` in the app's folder, and sends it as `relay-<session>-<time>.json.gz` to the release
  `altis-relay` whenever GitHub can be reached (a file that could not be sent waits and goes next time);
- asks `market-engine.yml` to run (only if the token also has the Actions permission; otherwise the next scheduled run uses it).

Since 2026-12-26 the app first sends a quick read (`quick()`: the phone's own code, copies in `vendor/`, about 11 requests): from 13:01,
every 3 minutes until it is sent, also right after the computer wakes. The engine needs only this file when it continues its last session, so
the list no longer waits for the 40-minute read of every name. The page shows the stage (`mktApp.relay()`); `listwatch.js` shows a Windows
notification when a list is late (18:00, 07:30) or three quick reads failed. «با روشن شدن ویندوز، Altis خودش باز شود» in the menu is off
until it is chosen. After changing one of the `market/*.js` files copied to `vendor/`, copy it again (`tests/quick.test.js` checks).

The cloud uses that file only when its own read fails (`scripts/market/engine/desk/relay-in.mjs`, `ref.mjs` with `MK_RELAY`),
and every check of the desk job (coverage, session date, unchanged history) applies to it as to a direct read.

The token: a fine-grained token limited to `amir6990/Signal` with **Contents: Read and write** (and optionally
**Actions: Read and write**). It is kept encrypted by Windows (Electron `safeStorage`); without that encryption it is not kept.
It is sent only to `api.github.com` and `uploads.github.com`. «پاک کردن توکن» removes it, and then nothing is sent.
Reading TSETMC needs the VPN off, as for Codal. Tests: `tests/relay.test.js`.

## Fund watch «پیگیری اهرم و موج» (fundwatch.js, since 2026-12-25)

The same code as the Iran server (`iran-server/fundwatch.js` only points here). While Altis is open, every 30 minutes
(08:30–23:30 Tehran) it asks TSETMC for its market-wide shareholder changes and re-reads the shareholder lists of the companies
where «اهرم», «موج» or the PRX account are listed; a full read of every Altis name runs at once when there is no snapshot yet,
after 17:00 on a trading day, and whenever the last full read is older than 20 hours. A higher % with more shares is a buy, a
lower % with fewer shares a sale; a capital increase is no trade. Each new change shows as a Windows notification (a click opens
the page). With the GitHub token saved, the result is published to `hub/data/fundwatch.json` for the page, the iPhone app and
the bot; once the Iran server keeps that file fresh (its file is newer than 3 hours), Altis only reads and notifies. Menu:
Altis → «پیگیری اهرم و موج» (show the page, check now, status). Reading TSETMC needs the VPN off. Tests:
`iran-server/fundwatch.test.js`.

Since 2026-12-28 the same watcher also runs with no device: `.github/workflows/fund-watch.yml` reads the shareholder lists from
BrsApi (`scripts/market/fundwatch-brs.mjs`) at 10:00, 12:00, 14:00 and 18:00 Tehran on trading days, and Altis steps aside from
publishing while that file is less than 26 hours old. Holdings are kept by the company's TSETMC code (insCode), which the app, the
phone and BrsApi all know. Followed: «اهرم», «موج», the PRX account, «نمک» (the گستره فیروزه food sector fund) and Sobhan
Investment Company («وسبحان»).
