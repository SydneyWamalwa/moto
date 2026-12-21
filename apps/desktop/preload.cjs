// Exposes a tiny, safe surface to the web app.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('moto', { platform: process.platform, desktop: true });
