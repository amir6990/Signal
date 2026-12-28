/* IPO Desk for Windows: tells the IPO Desk page it runs in its own Windows app, where it may read TSETMC, Codal and the IPO sites itself. */
'use strict';
const { contextBridge } = require('electron');
if (location.protocol === 'https:' && location.hostname === 'amir6990.github.io' && location.pathname.indexOf('/Signal/ipo-desk/') === 0) {
  let v = '';
  try { v = String(process.argv.find((a) => a.indexOf('--ipo-version=') === 0) || '').slice(14); } catch (e) { /* sandboxed */ }
  contextBridge.exposeInMainWorld('ipoDesktop', { app: 'ipo-desk', v });
}
