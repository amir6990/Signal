/* Altis: the bridge for the token form (relay-token.html, a local file). It is the only page that gets it. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'file:' && /\/relay-token\.html$/.test(location.pathname)) {
  contextBridge.exposeInMainWorld('altisRelay', { save: (t) => ipcRenderer.invoke('relay:token', String(t == null ? '' : t).slice(0, 400)) });
}
