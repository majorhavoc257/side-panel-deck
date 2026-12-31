const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('cast', {
  want: (id) => ipcRenderer.invoke('cast-want', id),
  out: (key, news) => ipcRenderer.send('cast-out', key, news),
  onNews: (fn) => ipcRenderer.on('cast-in', (_e, m) => fn(m)),
});
