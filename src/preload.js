const { contextBridge, ipcRenderer } = require('electron');
const on = (channel) => (fn) => ipcRenderer.on(channel, (_e, data) => fn(data));
contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('load'),
  save: (config) => ipcRenderer.invoke('save', config),
  key: (page, slot, phase) => ipcRenderer.send('key', { page, slot, phase }),
  fader: (page, value) => ipcRenderer.send('fader', { page, value }),
  ecam: (on) => ipcRenderer.send('ecam', on),
  fenix: (action) => ipcRenderer.send('fenix', action),
  page: (id) => ipcRenderer.send('page', id),
  edit: (page, slot) => ipcRenderer.send('edit', { page, slot }),
  test: (action) => ipcRenderer.invoke('test', action),
  apps: () => ipcRenderer.invoke('apps'),
  appIcon: (name) => ipcRenderer.invoke('app-icon', name),
  pickFile: () => ipcRenderer.invoke('pick-file'),
  setToken: (url, token) => ipcRenderer.invoke('ha-token', { url, token }),
  setStartup: (on_) => ipcRenderer.invoke('startup', on_),
  update: (what) => ipcRenderer.invoke('update', what),
  updatePage: () => ipcRenderer.invoke('update-page'),
  showDeck: () => ipcRenderer.send('show-deck'),
  onConfig: on('config'), onChanged: on('changed'), onStatus: on('status'), onPage: on('page'), onSelect: on('select'), onNotice: on('notice'), onPowerUp: on('power-up'),
});
