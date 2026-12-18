/* Altis: the bridges for the token form (relay-token.html) and the progress window (relay-progress.html), local files. Only those pages get them. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'file:' && /\/relay-token\.html$/.test(location.pathname)) {
  contextBridge.exposeInMainWorld('altisRelay', { save: (t) => ipcRenderer.invoke('relay:token', String(t == null ? '' : t).slice(0, 400)) });
}
if (location.protocol === 'file:' && /\/relay-progress\.html$/.test(location.pathname)) {
  contextBridge.exposeInMainWorld('altisProgress', { get: () => ipcRenderer.invoke('relay:progress') });
}
