# Market Watch (دیده‌بان بازار) — Windows app

Windows application of the market platform (`market/`, https://amir6990.github.io/Signal/market/), separate from Finance Hub.

- **Download:** https://github.com/amir6990/Signal/releases/download/market-desktop-latest/MarketWatch-Setup.exe
- The window opens the live platform, so a change to `market/` reaches the app with no new installer. The platform's service worker
  keeps the last pages and data, so after one good start the app also opens without internet; with nothing cached it shows
  `offline.html` and tries again every 30 s.
- Symbol pages read TSETMC straight from the market; the app adds a CORS header to TSETMC answers for its own window only (`rules.js`).
- Links that leave the platform (Codal letters, TSETMC pages) open in the default browser.
- **Codal, read by the app itself** (`codal.js`, no GitHub token): the same reader as Finance Hub (`vendor/codal.js`,
  `vendor/codalwatch.js`, byte-identical copies of `hub/js/core/`, checked by `tests/codal.test.js`) runs in the main process:
  every 10 min from 07:00 to 24:00 Tehran, hourly at night, 15 min after a failure; the market-wide list, the desk's symbols, at most
  12 symbols a cycle 2.5 s apart; letters + trailing EPS from the statements. Stored in `userData/codal-store.json`. The window gets
  it through `preload.js` (`window.mktApp`, only on the live platform's pages); `market/fundamental.js` merges it with Finance Hub's
  published `hub/data/codal.json` (newer record per symbol wins), shows the app's own status and last read, and reads a symbol on the
  spot when its page is opened. `market/forecast.js` («پیش‌بینی») reads the same store to show trailing EPS, P/E and the newest
  letter beside each order, as context only. Menu: «خواندن کدال همین حالا». Codal answers only from an Iranian IP (VPN off). Nothing is published.
- Own appId (`ir.amir.marketwatch`), install folder and settings, so it installs beside Finance Hub.
- Updates of the app shell: `.github/workflows/market-desktop-release.yml` builds on every change to `market-desktop/` and publishes
  to the fixed tag `market-desktop-latest`; installed copies check 15 s after start and every 6 h. Version 1.0.<run number>.
- Keys: F5 reload, Ctrl+Shift+R reload without cache, Alt+Home home, Alt+←/→ back/forward, Ctrl+= / Ctrl+- zoom, F11 full screen.
  Alt shows the menu.
- Tests: `npm test` (rules, the Codal reader against a fake Codal, the fundamental page with and without the app).
