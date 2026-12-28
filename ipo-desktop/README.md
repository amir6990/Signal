# IPO Desk for Windows (ipo-desktop)

Its own Windows application, separate from Altis: own appId (`ir.amir.ipodesk`), install folder, settings and release (tag `ipo-desktop-latest`).

- The window opens the live IPO Desk page (`ipo-desk/` on GitHub Pages), so page changes need no new installer.
- TSETMC, Codal, ipo.tse.ir and listing.ifb.ir send no CORS header, so a browser page cannot read them. The app adds the header to their
  answers for its own window only (`rules.js`) and tells the page it runs in the app (`window.ipoDesktop`, `preload.js`). The page then reads
  all four sources itself, on opening and with its update button. Altis does not need to be installed or open.
- Updates itself with electron-updater from `releases/download/ipo-desktop-latest/latest.yml`.
- Build: `.github/workflows/ipo-desktop-release.yml` (PRs build and smoke-test; the default branch publishes). Tests: `tests/rules.test.js`.
