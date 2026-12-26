/* Market Watch: the bridge between the window and the app's own Codal reader (codal.js). Only the live platform and IPO Desk get it. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'https:' && location.hostname === 'amir6990.github.io' && (location.pathname.indexOf('/Signal/market/') === 0 || location.pathname.indexOf('/Signal/ipo-desk/') === 0)) {
  contextBridge.exposeInMainWorld('mktApp', {
    app: 'market-watch',
    codal: () => ipcRenderer.invoke('codal:get'),
    codalSym: (s) => ipcRenderer.invoke('codal:sym', String(s == null ? '' : s).slice(0, 40)),
    codalNow: () => ipcRenderer.invoke('codal:now'),
    relay: () => ipcRenderer.invoke('relay:brief'),
    onCodal: (fn) => { if (typeof fn === 'function') ipcRenderer.on('codal:updated', () => { try { fn(); } catch (e) { /* page error */ } }); }
  });
}
