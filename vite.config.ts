import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

/**
 * Strict Content-Security-Policy. GitHub Pages cannot set response headers, so
 * it is injected as a <meta http-equiv> tag at build time only (the dev server
 * needs inline scripts + a websocket for HMR, which this policy forbids).
 * No 'unsafe-inline' or 'unsafe-eval'. connect-src 'none' => the page makes no
 * network requests at runtime.
 */
const CSP = [
  "default-src 'self'",
  "connect-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp-meta',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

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
const BASE_PATH = '/Unwrapper3000/';

/**
 * Public repository URL, used only for the footer's "How to verify" link.
 * Change this to your repo. It is a plain link (no data is sent).
 */
const REPO_URL = 'https://github.com/xsvgnt/Unwrapper3000';

export default defineConfig({
  base: BASE_PATH,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __REPO_URL__: JSON.stringify(REPO_URL),
  },
  plugins: [
    cspPlugin(),
    VitePWA({
      registerType: 'prompt',
      // We register the SW ourselves via `virtual:pwa-register` (src/ui/pwa.ts),
      // so no inline registration script is injected (keeps the CSP strict).
      injectRegister: null,
      includeAssets: ['icon.svg', 'icon-maskable.svg', 'favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        id: BASE_PATH,
        name: 'PL/SQL Unwrapper',
        short_name: 'Unwrapper',
        description: 'Unwrap Oracle PL/SQL in your browser. Your code never leaves this device.',
        theme_color: '#1c5fd6',
        background_color: '#15171a',
        display: 'standalone',
        start_url: BASE_PATH,
        scope: BASE_PATH,
        lang: 'en',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Precache every build asset so the app works fully offline.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        navigateFallback: `${BASE_PATH}index.html`,
        cleanupOutdatedCaches: true,
      },
      // No service worker in dev (the dev server relaxes CSP and has no build assets).
      devOptions: { enabled: false },
    }),
  ],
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
