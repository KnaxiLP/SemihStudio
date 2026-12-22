// Electron-Hauptprozess: öffnet ein Fenster und lädt die gebaute Web-App aus dist/.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');

// ------------------------------------------------------------------ Automatische Updates
// Die installierte Windows-Version lädt neue Versionen still von GitHub (Releases) und installiert sie
// beim Schließen der App – oder sofort über "Jetzt neu starten" in der App.
// Die portable EXE kann sich nicht selbst ersetzen; dort zeigt die App nur einen Hinweis an.
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const updateState = { mode: 'none', state: 'idle', version: null };
let autoUpdater = null;

function updateMode() {
  if (!app.isPackaged) return 'dev';
  if (process.platform !== 'win32') return 'none';
  if (process.env.PORTABLE_EXECUTABLE_DIR) return 'portable';
  return 'installer';
}

function sendUpdateState(patch) {
  Object.assign(updateState, patch);
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('update:state', updateState);
}

function setupAutoUpdate() {
  updateState.mode = updateMode();
  if (updateState.mode !== 'installer') return;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (err) {
    console.warn('Auto-Update nicht verfügbar:', err.message);
    updateState.mode = 'none';
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (info) => sendUpdateState({ state: 'downloading', version: info.version }));
  autoUpdater.on('update-downloaded', (info) => sendUpdateState({ state: 'ready', version: info.version }));
  // Kein Internet, GitHub nicht erreichbar usw.: still ignorieren, beim nächsten Mal klappt es
  autoUpdater.on('error', (err) => console.warn('Update-Prüfung fehlgeschlagen:', err?.message));

  const check = () => {
    if (updateState.state === 'ready') return;
    autoUpdater.checkForUpdates().catch(() => {});
  };
  check();
  setInterval(check, UPDATE_CHECK_EVERY_MS).unref();
}

ipcMain.handle('update:get-state', () => updateState);
ipcMain.handle('update:install', () => {
  // still installieren und danach SemihStudio wieder starten
  if (autoUpdater && updateState.state === 'ready') autoUpdater.quitAndInstall(true, true);
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 500,
    title: 'SemihStudio',
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Externe Links (http/https) im Standard-Browser öffnen statt in der App,
  // mailto:/tel: (Kunden-Kontakt bei Aufträgen) im E-Mail- bzw. Telefon-Programm.
  const external = /^(https?:\/\/|mailto:|tel:)/i;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (external.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (external.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
}

// Nur eine Instanz der App gleichzeitig.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    setupAutoUpdate();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
