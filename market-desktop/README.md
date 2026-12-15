# Market Watch (دیده‌بان بازار) — Windows app

Windows application of the market platform (`market/`, https://amir6990.github.io/Signal/market/), separate from Finance Hub.

- **Download:** https://github.com/amir6990/Signal/releases/download/market-desktop-latest/MarketWatch-Setup.exe
- The window opens the live platform, so a change to `market/` reaches the app with no new installer. The platform's service worker
  keeps the last pages and data, so after one good start the app also opens without internet; with nothing cached it shows
  `offline.html` and tries again every 30 s.
- Symbol pages read TSETMC straight from the market; the app adds a CORS header to TSETMC answers for its own window only (`rules.js`).
- Links that leave the platform (Codal letters, TSETMC pages) open in the default browser. Codal data itself still comes from
  Finance Hub on the same PC (`hub/data/codal.json`), which the platform reads.
- Own appId (`ir.amir.marketwatch`), install folder and settings, so it installs beside Finance Hub.
- Updates of the app shell: `.github/workflows/market-desktop-release.yml` builds on every change to `market-desktop/` and publishes
  to the fixed tag `market-desktop-latest`; installed copies check 15 s after start and every 6 h. Version 1.0.<run number>.
- Keys: F5 reload, Ctrl+Shift+R reload without cache, Alt+Home home, Alt+←/→ back/forward, Ctrl+= / Ctrl+- zoom, F11 full screen.
  Alt shows the menu.
- Tests: `node tests/rules.test.js`.
