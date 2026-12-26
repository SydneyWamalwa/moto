import type { CapacitorConfig } from '@capacitor/cli';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf8')) as { version: string };

const config: CapacitorConfig = {
  appId: 'app.moto.mobile',
  appName: 'Ember',
  webDir: '../web/dist',
  backgroundColor: '#07070a',
  server: {
    // The app shows the hosted Ember (same accounts, addons and catalogs as the website, always up to
    // date). The bundled copy in webDir is used only if this is removed.
    url: process.env.MOTO_WEB_URL ?? 'https://moto-orwq.onrender.com',
    // Allows playing http:// live TV and talking to an Ember server on your local network.
    androidScheme: 'http',
    cleartext: true,
  },
  // The site reads this to tell the app's version and offer updates
  appendUserAgent: `MotoAndroid/${pkg.version}`,
  android: { allowMixedContent: true },
  plugins: {
    StatusBar: { style: 'DARK', backgroundColor: '#07070a', overlaysWebView: false },
  },
};

export default config;
