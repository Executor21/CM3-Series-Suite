'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const inv = (c, ...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('api', {
  info: () => inv('app:info'),
  getSettings: () => inv('settings:get'),
  setSettings: (p) => inv('settings:set', p),
  choose: () => inv('exe:choose'),
  status: (exe) => inv('exe:status', exe),
  apply: (exe, want) => inv('exe:apply', exe, want),
  restore: (exe) => inv('exe:restore', exe),
  convertTct: (target) => inv('tct:convert', target),
  folderStatus: (exe, scan) => inv('folder:status', exe, scan),
  folderFix: (exe, what) => inv('folder:fix', exe, what),
  patchChoose: (exe, mode) => inv('patch:choose', exe, mode),
  patchDo: (exe, id, mode) => inv('patch:do', exe, id, mode),
  patchScan: (exe, save) => inv('patch:scan', exe, save),
  openFolder: (exe) => inv('exe:openFolder', exe),
  onTheme: (fn) => ipcRenderer.on('theme', (_e, t) => fn(t)),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, a) => fn(a)),
  onAsk: (fn) => ipcRenderer.on('ask', (_e, q) => fn(q)),
  answer: (id, r) => ipcRenderer.send('ask:answer:' + id, r),
});
