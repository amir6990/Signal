# Finance Hub desktop — build

1. `node mobile/build-mobile.js` (builds `mobile/public`, including `app.html`).
2. In this folder: `npm i -D electron@37.10.3 electron-builder@26.18.1 resedit@3.1.1`
3. `node prepare.js` (copies `mobile/public` without `data/`, writes `allow.js` from `mobile/server.js`; set HUB_PUBLIC / HUB_SERVER if paths differ).
4. `npx electron-builder --win dir --x64` → `dist/win-unpacked` (afterpack.js sets icon and version in the exe, no Wine needed).
5. `makensis -DVER=1.0.0 installer.nsi` → `dist/FinanceHub-Setup-1.0.0.exe` (per-user install, no admin).
