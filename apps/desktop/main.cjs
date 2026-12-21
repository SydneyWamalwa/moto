// Moto desktop: starts the streaming server in-process, then opens the app window.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('node:path');

const PORT = Number(process.env.PORT || 11470);
let win;

async function startServer() {
  // Packaged builds ship the web UI as an extra resource.
  process.env.WEB_DIR = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../web/dist');
  process.env.CACHE_DIR = process.env.CACHE_DIR || path.join(app.getPath('userData'), 'cache');
  process.env.PORT = String(PORT);
  process.env.HOST = '0.0.0.0'; // lets phones on the same Wi-Fi use this computer as their Moto server
  const { start } = await import('@moto/server/dist/index.js');
  await start(PORT);
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 380,
    minHeight: 600,
    backgroundColor: '#07070a',
    title: 'Moto',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { void shell.openExternal(url); return { action: 'deny' }; });
  await win.loadURL(`http://127.0.0.1:${PORT}/`);
}

app.whenReady().then(async () => {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  try { await startServer(); } catch (e) { console.error('Moto server failed to start', e); }
  await createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
