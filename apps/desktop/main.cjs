// Ember desktop: runs the streaming server on this computer, then opens Ember.
//
// Why: movies and episodes download on whichever machine runs the streaming server. On the shared
// cloud server that's a tiny instance far away; here it's the viewer's own computer and internet,
// so torrents start fast and don't buffer.
//
// The window shows the hosted Ember (same addons, catalogs and accounts as the website, always up to
// date) and plays every torrent through the server on this computer. If the hosted site can't be
// reached, it falls back to the copy of the app bundled here.
const { app, BrowserWindow, shell, Menu, ipcMain, session, dialog } = require('electron');
const path = require('node:path');
const net = require('node:net');

// MOTO_WEB_URL= (empty) uses only the copy bundled with the app
const WEB_URL = (process.env.MOTO_WEB_URL ?? 'https://moto-orwq.onrender.com').replace(/\/+$/, '');
// 11470 is left free for Stremio, which many people also run. Must match LOCAL_PORTS in apps/web/src/lib/server.ts.
const PORTS = process.env.PORT ? [Number(process.env.PORT)] : [11475, 11476, 11477, 11478, 11479];
let port = PORTS[0];
let win;

const unpacked = (p) => p && p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

function portFree(p) {
  return new Promise((resolve) => {
    const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)));
    s.listen(p, '0.0.0.0');
  });
}

async function startServer() {
  for (const p of PORTS) if (await portFree(p)) { port = p; break; }
  // Packaged builds ship the web UI as an extra resource.
  process.env.WEB_DIR = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../web/dist');
  process.env.CACHE_DIR = process.env.CACHE_DIR || path.join(app.getPath('userData'), 'cache');
  process.env.PORT = String(port);
  process.env.HOST = '0.0.0.0'; // lets phones and TVs on the same Wi-Fi use this computer as their Ember server
  process.env.SOCIAL = process.env.SOCIAL || 'off'; // accounts live on the hosted server
  try {
    const cfg = require('./package.json').emberConfig || {};
    if (cfg.traktClientId && !process.env.TRAKT_CLIENT_ID) process.env.TRAKT_CLIENT_ID = cfg.traktClientId;
  } catch { /* catalogs fall back to Cinemeta */ }
  // Bundled ffmpeg/ffprobe: MKV, HEVC and other files browsers can't play are converted on the fly
  try { process.env.FFMPEG_PATH = process.env.FFMPEG_PATH || unpacked(require('ffmpeg-static')); } catch { /* use ffmpeg on PATH */ }
  try { process.env.FFPROBE_PATH = process.env.FFPROBE_PATH || unpacked(require('@ffprobe-installer/ffprobe').path); } catch { /* use ffprobe on PATH */ }
  const { start } = await import('@moto/server/dist/index.js');
  await start(port);
}

const localUrl = () => `http://127.0.0.1:${port}`;

async function reachable(url, ms) {
  try {
    const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(ms) });
    return r.ok;
  } catch {
    return false;
  }
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 380,
    minHeight: 600,
    backgroundColor: '#07070a',
    title: 'Ember',
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { void shell.openExternal(url); return { action: 'deny' }; });
  // The free cloud server sleeps when idle and can take up to a minute to wake
  const online = WEB_URL && (await reachable(WEB_URL, 60_000));
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => {
    if (isMain && code !== -3 /* aborted */ && WEB_URL && url.startsWith(WEB_URL)) win.loadURL(`${localUrl()}/`).catch(() => {});
  });
  await win.loadURL(online ? `${WEB_URL}/` : `${localUrl()}/`).catch(() => {});
}

// The page asks the preload where this computer's streaming server is
ipcMain.on('moto:stream-url', (e) => { e.returnValue = localUrl(); });
ipcMain.on('moto:version', (e) => { e.returnValue = app.getVersion(); });

/**
 * Updates from GitHub Releases: a new version downloads in the background, then Ember asks to
 * restart. "Later" installs it the next time Ember closes. Checks at launch and every 6 hours.
 */
function setupUpdates() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  let asked = false;
  autoUpdater.on('update-downloaded', async (info) => {
    if (asked) return;
    asked = true;
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Update ready',
      message: `Ember ${info.version} is ready to install`,
      detail: 'Restart Ember to finish updating. If you choose Later, the update installs the next time you close Ember.',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) setImmediate(() => autoUpdater.quitAndInstall());
  });
  autoUpdater.on('error', (e) => console.error('[update]', e?.message ?? e));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 6 * 60 * 60_000);
}

// Our own identity on Windows: the taskbar groups, labels and pins Ember as Ember (not "Electron")
if (process.platform === 'win32') app.setAppUserModelId('app.moto.desktop');
app.setName('Ember');
// Keep the data folder from before the rename (Moto → Ember), so people stay signed in and keep
// their settings and cache; a fresh install has no old folder and uses Ember's own.
{
  const fs = require('node:fs');
  const old = path.join(app.getPath('appData'), 'Moto');
  if (fs.existsSync(old)) app.setPath('userData', old);
}

app.whenReady().then(async () => {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  // Only Ember's own pages get permissions (notifications, and reaching the server on this computer)
  const ours = (u) => { try { const o = new URL(u).origin; return o === localUrl() || (WEB_URL && o === new URL(WEB_URL).origin); } catch { return false; } };
  session.defaultSession.setPermissionRequestHandler((wc, _perm, cb, details) => cb(ours(details.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((_wc, _perm, origin) => ours(origin));
  try { await startServer(); } catch (e) { console.error('Ember server failed to start', e); }
  await createWindow();
  setupUpdates();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
