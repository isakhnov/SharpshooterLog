/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set by CI: the release version, or the last release plus -dev.N between releases. */
  readonly VITE_APP_VERSION?: string;
}
