import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { copyText } from '../src/features/showroom/copy-text.js';
import { canSharePhoto, sharePhoto } from '../src/features/showroom/photo.js';
import { PHOTO_VIEWS, createViews } from '../src/features/showroom/views.js';

test('sharing is offered only where files can be shared', () => {
  assert.equal(canSharePhoto({}), false);
  assert.equal(canSharePhoto({ canShare: () => false }), false);
  assert.equal(canSharePhoto({ canShare: ({ files }) => files[0].type === 'image/png' }), true);
});

test('closing the share sheet is not an error, a failure is', async () => {
  const blob = new Blob(['x'], { type: 'image/png' });
  const share = error => ({ share: async () => error && Promise.reject(error) });
  assert.equal(await sharePhoto(blob, share(null)), true);
  assert.equal(await sharePhoto(blob, share(new DOMException('closed', 'AbortError'))), false);
  await assert.rejects(sharePhoto(blob, share(new DOMException('no', 'NotAllowedError'))));
});

test('every photo view frames its subject on desktop and phone, and the turntable view keeps to its axis', async () => {
  const catalog = parseHeroCatalog(
    JSON.parse(await readFile(new URL('../assets/runtime/hero-parts.json', import.meta.url), 'utf8')),
  );
  const center = { x: 0.06, y: -0.016, z: 0.04 };
  const views = createViews(catalog, { center, radius: 0.225 });
  for (const aspect of [16 / 9, 390 / 844]) {
    const camera = { fov: 38, aspect };
    for (const { id } of PHOTO_VIEWS) {
      const { position, distance } = views.photo(camera, id);
      assert.ok(position.every(Number.isFinite));
      assert.ok(position[1] > center.y, `${id} stays above the platform`);
      assert.ok(distance > 0.1 && distance < 3, `${id} at ${distance}`);
    }
    const home = views.home(camera);
    assert.deepEqual([home.target[0], home.target[2]], [center.x, center.z]);
  }
});

test('a shared view keeps its direction and steps back on a narrower screen', async () => {
  const catalog = parseHeroCatalog(
    JSON.parse(await readFile(new URL('../assets/runtime/hero-parts.json', import.meta.url), 'utf8')),
  );
  const views = createViews(catalog, { center: { x: 0, y: 0, z: 0 }, radius: 0.225 });
  const view = { position: [0.3, 0.2, 0.4], target: [0, 0.1, 0], aspect: 1.6 };
  const near = (a, b) => a.forEach((v, axis) => assert.ok(Math.abs(v - b[axis]) < 1e-9, `${a} ≠ ${b}`));
  near(views.shared({ aspect: 1.6 }, view).position, view.position);
  near(views.shared({ aspect: 2.4 }, view).position, view.position);
  near(views.shared({ aspect: 0.8 }, view).position, [0.6, 0.3, 0.8]);
  near(views.shared({ aspect: 0.8 }, view).target, view.target);
});

test('a link is copied while it is still being made, or as text where that is not possible', async () => {
  class Item {
    constructor(parts) {
      this.parts = parts;
    }
  }
  const taken = [];
  const modern = { write: async ([item]) => taken.push(await (await item.parts['text/plain']).text()) };
  assert.equal(await copyText(Promise.resolve('a'), { clipboard: modern, Item }), true);
  const older = { writeText: async text => taken.push(text) };
  assert.equal(await copyText(Promise.resolve('b'), { clipboard: older, Item: undefined }), true);
  assert.deepEqual(taken, ['a', 'b']);
  assert.equal(await copyText(Promise.resolve('c'), { clipboard: undefined, Item }), false);
  assert.equal(await copyText(Promise.reject(new Error('no link')), { clipboard: modern, Item }), false);
});
