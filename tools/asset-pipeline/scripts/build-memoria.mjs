// Render the pictures of the Memoria page and the one shown when the web is shared, through the production build.
// Runs on the machine's GPU: the look is the High tier's.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { upsertManifest } from './manifest.mjs';

const root = fileURLToPath(new URL('../../../apps/web/', import.meta.url));
const origin = 'rendered from the experience shell (tools/asset-pipeline/scripts/build-memoria.mjs)';
const maxBytes = 90_000;
/** Share of the story's scroll at each picture. */
const STORY = { armada: 0, separandose: 0.12, separada: 0.3, sistemas: 0.55 };
/** Buttons of photo mode. */
const PHOTOS = { transmision: 'Transmisión', perfil: 'Perfil', 'tres-cuartos': 'Tres cuartos' };
const ONLY_THE_BIKE = `.story, .story *, .rail, .navbar, .skip-intro, .part-chip, .labels, .leaders,
  .showroom > * { visibility: hidden !important }`;

/** A PNG as WebP under maxBytes. The canvas drops every kind of metadata. */
function toWebp(page, png) {
  return page.evaluate(
    async ({ base64, limit }) => {
      const image = await globalThis.createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      if (!data.some((value, index) => value !== data[index % 4])) throw new Error('Blank frame');
      for (let quality = 84; quality >= 40; quality -= 4) {
        const encoded = canvas.toDataURL('image/webp', quality / 100).split(',')[1];
        if (atob(encoded).length <= limit) return encoded;
      }
      throw new Error(`The picture does not fit within ${limit} bytes`);
    },
    { base64: png.toString('base64'), limit: maxBytes },
  );
}

const settled = page =>
  page
    .waitForFunction(
      () => globalThis.__showroom && !globalThis.__showroom.flying && globalThis.document.querySelector('.stage.ready'),
    )
    .then(() => page.waitForTimeout(1000)); // antialiasing and depth of field settle over a few frames

async function shareImage(browser, exploded) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const font = (await readFile(path.join(root, 'assets/fonts/schibsted-grotesk.woff2'))).toString('base64');
  await page.setContent(`<!doctype html><style>
    @font-face { font-family: SG; font-weight: 400 900; src: url(data:font/woff2;base64,${font}) }
    body { margin: 0; overflow: hidden; font-family: SG; color: #1d2126 }
    img { position: absolute; width: 100%; height: 100%; object-fit: cover; transform: scale(1.75) translate(15%, 3%) }
    p { position: absolute; margin: 0; font-weight: 800 }
    .say { left: 64px; top: 56px; width: 560px; font-size: 84px; line-height: 1.04; letter-spacing: -0.03em }
    .brand { left: 66px; bottom: 48px; font-size: 34px; letter-spacing: -0.02em } span { color: #c41e2a }
    </style><img src="data:image/png;base64,${exploded.toString('base64')}">
    <p class="say">Una moto de 399 piezas. Desármala.</p><p class="brand">Des<span>piece</span></p>`);
  await page.evaluate(() => globalThis.document.fonts.ready);
  return page.screenshot({ type: 'jpeg', quality: 86 });
}

await build({ root });
const server = await preview({ root, preview: { host: '127.0.0.1', port: 0 } });
try {
  const base = server.resolvedUrls.local[0];
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  });
  const pictures = new Map();
  let share;
  try {
    const options = { viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' };
    const page = await browser.newPage({ ...options, deviceScaleFactor: 1.2 });
    await page.goto(base);
    await page.waitForSelector('.stage.ready');
    await page.addStyleTag({ content: ONLY_THE_BIKE });
    const scrollTo = (target, at) =>
      target
        .evaluate(
          share =>
            globalThis.scrollTo(0, (globalThis.document.documentElement.scrollHeight - globalThis.innerHeight) * share),
          at,
        )
        .then(() => target.waitForTimeout(1500));
    for (const [name, at] of Object.entries(STORY)) {
      await scrollTo(page, at);
      pictures.set(name, await toWebp(page, await page.screenshot()));
    }
    await page.goto(new URL('/showroom', base).href);
    await settled(page);
    await page.getByRole('button', { name: 'Modo foto' }).click();
    const hidden = await page.addStyleTag({ content: ONLY_THE_BIKE });
    for (const [name, button] of Object.entries(PHOTOS)) {
      await hidden.evaluate(style => (style.disabled = true));
      await page.getByRole('button', { name: button }).click();
      await settled(page);
      await hidden.evaluate(style => (style.disabled = false));
      await page.waitForTimeout(200);
      pictures.set(name, await toWebp(page, await page.screenshot()));
    }
    const large = await browser.newPage({ ...options, deviceScaleFactor: 2 });
    await large.goto(base);
    await large.waitForSelector('.stage.ready');
    await large.addStyleTag({ content: ONLY_THE_BIKE });
    await scrollTo(large, STORY.separada);
    share = await shareImage(browser, await large.screenshot());
  } finally {
    await browser.close();
  }

  const manifestPath = path.join(root, 'assets/runtime/manifest.json');
  for (const [name, base64] of pictures) {
    const file = `assets/runtime/memoria-${name}.webp`;
    await writeFile(path.join(root, file), Buffer.from(base64, 'base64'));
    const entry = await upsertManifest({ manifestPath, file, origin });
    console.log(`Written ${file} (${entry.bytes} bytes)`);
  }
  // In public/: whoever shows the preview needs an address that never changes.
  await writeFile(path.join(root, 'public/compartir.jpg'), share);
  console.log(`Written public/compartir.jpg (${share.length} bytes)`);
} finally {
  await server.close();
}
