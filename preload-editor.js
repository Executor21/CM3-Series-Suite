'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('app:info'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  setTheme: (t) => ipcRenderer.invoke('theme', t),
  setState: (st) => ipcRenderer.invoke('state', st),
  openSave: (dir) => ipcRenderer.invoke('open-save', dir),
  saveDialog: (opts) => ipcRenderer.invoke('save-dialog', opts),
  writeFile: (opts) => ipcRenderer.invoke('write-file', opts),
  saveSavDialog: (opts) => ipcRenderer.invoke('save-sav-dialog', opts),
  hasGame: (dir) => ipcRenderer.invoke('dir:hasGame', dir),
  chooseDir: (initial) => ipcRenderer.invoke('choose-dir', initial),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action)),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, t) => cb(t)),
  locale: () => navigator.language,
});
