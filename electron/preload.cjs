// Sichere Brücke zwischen Electron und der Web-App.
// Die Web-App erkennt darüber, dass sie als Desktop-App (Windows-EXE) läuft.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,
});
