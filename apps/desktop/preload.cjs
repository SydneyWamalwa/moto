// Exposes a tiny, safe surface to the web app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('moto', {
  platform: process.platform,
  desktop: true,
  /** The streaming server on this computer: the web app plays every torrent through it. */
  streamUrl: ipcRenderer.sendSync('moto:stream-url'),
});
