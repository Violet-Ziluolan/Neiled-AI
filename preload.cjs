'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  hidePanel: () => ipcRenderer.send('hide-panel'),
  togglePanel: () => ipcRenderer.send('toggle-panel'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  quitApp: () => ipcRenderer.send('quit-app'),
  onFullscreenChanged: (cb) => ipcRenderer.on('fullscreen-changed', (_e, val) => cb(val)),
})
