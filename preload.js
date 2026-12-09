'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('caisseNative', {
  info: () => ipcRenderer.invoke('info'),
  printers: () => ipcRenderer.invoke('printers'),
  printImage: (dataUrl, o) => ipcRenderer.invoke('printImage', dataUrl, o || {}),
  http: (method, url, token, body) => ipcRenderer.invoke('http', method, url, token, body),
  openData: () => ipcRenderer.invoke('openData'),
  setup: () => ipcRenderer.invoke('setup'),
  discover: () => ipcRenderer.invoke('discover'),
  checkHost: h => ipcRenderer.invoke('checkHost', h),
  saveSetup: c => ipcRenderer.invoke('saveSetup', c),
  myIps: () => ipcRenderer.invoke('myIps'),
  checkUpdate: o => ipcRenderer.invoke('checkUpdate', o || {}),
  applyUpdate: o => ipcRenderer.invoke('applyUpdate', o || {}),
  ready: () => ipcRenderer.invoke('ready'),
  openUrl: u => ipcRenderer.invoke('openUrl', u)
});
