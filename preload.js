const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  getSources: () => ipcRenderer.invoke('get-sources'),
  convertToMp4: (buffer) => ipcRenderer.invoke('convert-to-mp4', buffer)
})
