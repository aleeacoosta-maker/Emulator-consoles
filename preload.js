const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('nexo', {
  state: () => call('state'),
  rescan: () => call('rescan'),
  addFolder: () => call('add-folder'),
  removeFolder: f => call('remove-folder', f),
  addGame: () => call('add-game'),
  addGameFolder: () => call('add-game-folder'),
  pickEmulator: id => call('pick-emulator', id),
  setEmulator: (id, patch) => call('set-emulator', id, patch),
  setCore: (sys, core) => call('set-core', sys, core),
  setEmuChoice: (sys, choice) => call('set-emu-choice', sys, choice),
  autodetect: () => call('autodetect'),
  setupState: () => call('setup-state'),
  runSetup: opts => call('setup-run', opts),
  launch: id => call('launch', id),
  toggleFavorite: id => call('toggle-favorite', id),
  rename: (id, t) => call('rename', id, t),
  setCover: id => call('set-cover', id),
  removeGame: id => call('remove-game', id),
  showInFolder: id => call('show-in-folder', id),
  openSite: id => call('open-site', id),
  on: cb => ipcRenderer.on('nexo-event', (_e, msg) => cb(msg.channel, msg.payload)),
});
