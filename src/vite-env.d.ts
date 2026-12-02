/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Injected at build time from package.json (see vite.config.ts). */
declare const __APP_VERSION__: string;

/** Public repository URL, injected at build time (see vite.config.ts). */
declare const __REPO_URL__: string;
