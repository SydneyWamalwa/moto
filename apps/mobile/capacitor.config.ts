import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.moto.mobile',
  appName: 'Moto',
  webDir: '../web/dist',
  backgroundColor: '#07070a',
  server: {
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
