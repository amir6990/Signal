# Finance Hub desktop — build

**Normal path (no manual build):** `.github/workflows/desktop-release.yml` builds the Windows installer on a Windows runner after every
hub change on the default branch (after build-stamp has committed the cache stamp), and after any change to `hub-desktop/` or `hub-live/`.
It publishes `FinanceHub-Setup.exe` and `latest.yml` to the fixed release tag `desktop-latest`:
https://github.com/amir6990/Signal/releases/download/desktop-latest/FinanceHub-Setup.exe
Installed copies check that release 15 s after start and every 6 h (electron-updater, generic provider), download in the background,
and install when the app closes (or at once from the prompt). Menu: Finance Hub → «بررسی نسخهٔ تازه». No network: the installed version keeps running.
Version = 1.1.<workflow run number>. Set `HUB_NO_UPDATE=1` to switch updates off.

## Manual build (old path)
1. `node mobile/build-mobile.js` (builds `mobile/public`, including `app.html`).
2. In this folder: `npm i -D electron@37.10.3 electron-builder@26.18.1 resedit@3.1.1`
3. `node prepare.js` (copies `mobile/public` without `data/`, writes `allow.js` from `mobile/server.js`; set HUB_PUBLIC / HUB_SERVER if paths differ).
4. `npx electron-builder --win dir --x64` → `dist/win-unpacked` (afterpack.js sets icon and version in the exe, no Wine needed).
5. `makensis -DVER=1.0.0 installer.nsi` → `dist/FinanceHub-Setup-1.0.0.exe` (per-user install, no admin).
