// Rasterizes public/*.svg into the PNG app icons using the installed Chromium
// (via Playwright) so no image-processing dependency is needed.
// Run: node scripts/gen-icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

const targets = [
  { svg: 'icon.svg', out: 'icon-192.png', size: 192, bg: false },
  { svg: 'icon.svg', out: 'icon-512.png', size: 512, bg: false },
  { svg: 'icon.svg', out: 'apple-touch-icon.png', size: 180, bg: true },
  { svg: 'icon-maskable.svg', out: 'icon-512-maskable.png', size: 512, bg: true },
  { svg: 'icon.svg', out: 'favicon-32.png', size: 32, bg: false },
];

const browser = await chromium.launch();
try {
  for (const t of targets) {
    const svg = readFileSync(join(pub, t.svg), 'utf8').replace(
      'width="512" height="512"',
      `width="${t.size}" height="${t.size}"`,
    );
    const page = await browser.newPage({ viewport: { width: t.size, height: t.size } });
    await page.setContent(
      `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;padding:0}svg{display:block}</style>${svg}`,
      { waitUntil: 'load' },
    );
    const buf = await page.screenshot({
      omitBackground: !t.bg,
      clip: { x: 0, y: 0, width: t.size, height: t.size },
    });
    writeFileSync(join(pub, t.out), buf);
    await page.close();
    console.log('wrote', t.out, `(${t.size}px)`);
  }
} finally {
  await browser.close();
}
