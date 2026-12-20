/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set by CI: the release version, or the last release plus -dev.N between releases. */
  readonly VITE_APP_VERSION?: string;
}

interface ImportMetaEnv {
  /** Overrides the Google OAuth web client id in src/config.ts. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
