'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (p) => ipcRenderer.invoke('settings:set', p),
  openTool: (k) => ipcRenderer.invoke('open-tool', k),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, a) => fn(a)),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, t) => cb(t)),
});
