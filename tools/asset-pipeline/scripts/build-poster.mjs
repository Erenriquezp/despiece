// Render the shell's opening view through the production build and register both WebP posters.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { upsertManifest } from './manifest.mjs';

const root = fileURLToPath(new URL('../../../apps/web/', import.meta.url));
const origin = 'rendered from the experience shell (tools/asset-pipeline/scripts/build-poster.mjs)';
const maxBytes = 120_000;
const viewports = {
  landscape: { width: 1600, height: 900 },
  portrait: { width: 900, height: 1600 },
};

async function capture(browser, url, viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        globalThis.document.documentElement.dataset.gl === 'off' ||
        performance.getEntriesByName('hero-interactive', 'mark').length > 0,
      null,
      { timeout: 180_000 },
    );
    const encoded = await page.evaluate(limit => {
      // GPU canvases can be cleared before the next task. Render and copy synchronously.
      const canvas = globalThis.__shell?.renderOnce();
      if (!canvas) throw new Error('The experience shell did not start its 3D stage');
      const copy = globalThis.document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext('2d');
      context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      if (!data.some((value, index) => value !== data[index % 4])) {
        throw new Error('The stage returned a blank frame');
      }

      const prefix = 'data:image/webp;base64,';
      for (let quality = 82; quality >= 0; quality -= 2) {
        const url = copy.toDataURL('image/webp', quality / 100);
        if (!url.startsWith(prefix)) throw new Error('The browser could not encode a WebP poster');
        const base64 = url.slice(prefix.length);
        if (atob(base64).length <= limit) return base64;
      }
      throw new Error(`The poster could not fit within ${limit} bytes`);
    }, maxBytes);
    return Buffer.from(encoded, 'base64');
  } finally {
    await page.close();
  }
}

await build({ root });
const server = await preview({ root, preview: { host: '127.0.0.1', port: 0 } });
try {
  const url = new URL('/?poster', server.resolvedUrls.local[0]).href;
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const posters = new Map();
  try {
    for (const [orientation, viewport] of Object.entries(viewports)) {
      posters.set(`assets/runtime/hero-poster-${orientation}.webp`, await capture(browser, url, viewport));
    }
  } finally {
    await browser.close();
  }

  const manifestPath = path.join(root, 'assets/runtime/manifest.json');
  for (const [file, bytes] of posters) {
    await writeFile(path.join(root, file), bytes);
    const entry = await upsertManifest({ manifestPath, file, origin });
    console.log(`Written ${file} (${entry.bytes} bytes)`);
  }
} finally {
  await server.close();
}
