import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.valecrest.everbreeze',
  appName: 'EverBreeze',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#1c2421',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK'
    }
  }
};

export default config;
