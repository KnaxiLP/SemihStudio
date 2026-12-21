// Sichere Brücke zwischen Electron und der Web-App.
// Die Web-App erkennt darüber, dass sie als Desktop-App (Windows-EXE) läuft.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,
  // Automatische Updates (siehe electron/main.cjs)
  updates: {
    getState: () => ipcRenderer.invoke('update:get-state'),
    onState: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('update:state', listener);
      return () => ipcRenderer.removeListener('update:state', listener);
    },
    install: () => ipcRenderer.invoke('update:install'),
  },
});
