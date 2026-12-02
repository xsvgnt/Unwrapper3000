import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/**
 * Base public path for deployment.
 *
 * For GitHub Pages at https://<user>.github.io/<repo>/ this MUST be '/<repo>/'
 * (leading and trailing slash). For a user/org root site, use '/'.
 *
 * Placeholder is '/plsql-unwrap/'. Change this one constant to re-point the build.
 */
const BASE_PATH = '/plsql-unwrap/';

export default defineConfig({
  base: BASE_PATH,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    target: 'es2022',
    // Avoid Vite's inline module-preload polyfill <script> so the strict CSP
    // (script-src 'self', no 'unsafe-inline') can be met. See milestone 6.
    modulePreload: { polyfill: false },
    // Keep every asset as a separate same-origin file (no data: URIs for
    // scripts/fonts) to satisfy the CSP. Images may still use data: via img-src.
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  worker: {
    format: 'es',
  },
});
