import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.moto.mobile',
  appName: 'Moto',
  webDir: '../web/dist',
  backgroundColor: '#07070a',
  server: {
    // The app shows the hosted Moto (same accounts, addons and catalogs as the website, always up to
    // date). The bundled copy in webDir is used only if this is removed.
    url: process.env.MOTO_WEB_URL ?? 'https://moto-orwq.onrender.com',
    // Allows playing http:// live TV and talking to a Moto server on your local network.
    androidScheme: 'http',
    cleartext: true,
  },
  android: { allowMixedContent: true },
  plugins: {
    StatusBar: { style: 'DARK', backgroundColor: '#07070a', overlaysWebView: false },
  },
};

export default config;
