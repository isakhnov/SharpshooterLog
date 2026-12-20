/// <reference types="@capgo/capacitor-share-target" />
import type { CapacitorConfig } from '@capacitor/cli';

// The app id is permanent once the app is on Google Play.
const config: CapacitorConfig = {
  appId: 'app.sharpshooterlog',
  appName: 'SharpshooterLog',
  webDir: 'dist',
  android: { backgroundColor: '#171513' },
  plugins: {
    // Shared files are copied into the store at once, so the plugin may tidy its cache copies.
    CapacitorShareTarget: { cleanupSharedFiles: true },
    // Google sign-in only, for Drive sync; the other providers' SDKs stay out of the app.
    SocialLogin: { providers: { google: true, facebook: false, apple: false, twitter: false }, logLevel: 1 },
  },
};

export default config;
