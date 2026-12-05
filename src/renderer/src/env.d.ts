/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "web" in the browser build, "desktop" inside Electron. Set by the Vite configs. */
  readonly VITE_TARGET?: 'web' | 'desktop'
}
