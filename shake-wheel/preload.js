const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('api', {
  pathFor: f => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  onShow: cb => ipcRenderer.on('show', (_, d) => cb(d)), onHide: cb => ipcRenderer.on('hide', () => cb()),
  drop: (folderId, items) => ipcRenderer.invoke('drop', { folderId, items }), hide: () => ipcRenderer.invoke('hide'),
  get: () => ipcRenderer.invoke('get'), set: s => ipcRenderer.invoke('set', s), pick: () => ipcRenderer.invoke('pick'), login: on => ipcRenderer.invoke('login', on)
});
