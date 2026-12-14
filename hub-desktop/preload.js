/* exposes the small desktop bridge the hub uses (js/core/desktop.js); nothing else from Node or Electron reaches the pages */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
let pkgv = null; try { pkgv = process.argv.filter(a => a.startsWith('--hub-version='))[0]; pkgv = pkgv ? pkgv.split('=')[1] : null; } catch (e) { pkgv = null; }
contextBridge.exposeInMainWorld('hubDesktop', {
  version: pkgv || 'desktop',
  startBg: () => ipcRenderer.send('bg:start'),
  bgIdle: () => ipcRenderer.send('bg:idle'),
  info: () => ipcRenderer.invoke('info'),
  bgGet: () => ipcRenderer.invoke('bgset:get'),
  bgSet: (o) => { const v = {}; if (o && typeof o.tray === 'boolean') v.tray = o.tray; if (o && typeof o.login === 'boolean') v.login = o.login; return ipcRenderer.invoke('bgset:set', v); },
  onBgGone: (cb) => { ipcRenderer.on('bg:gone', () => { try { cb(); } catch (e) { /* ignore */ } }); }
});
