import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lightformerLayout,
  createKeyLight,
  createFloor,
  createContactShadow,
  createRimLight,
  invalidateShadows,
} from '../src/engine/render/studio.js';

test('the studio has an overhead bank, windows on both sides, strips and a floor bounce', () => {
  const layout = lightformerLayout();
  assert.deepEqual(
    layout.map(light => light.name),
    [
      'top-softbox',
      'window-left-a',
      'window-left-b',
      'window-right-a',
      'window-right-b',
      'strip-front',
      'strip-rear',
      'floor-bounce',
      'warm-kicker',
    ],
  );
  for (const light of layout) {
    assert.ok(light.intensity > 0, light.name);
    assert.ok(light.width > 0 && light.height > 0, light.name);
    assert.equal(light.position.length, 3, light.name);
  }
});

test('warm kicker is the dimmest light', () => {
  const layout = lightformerLayout();
  const kicker = layout.find(light => light.name === 'warm-kicker');
  for (const light of layout) if (light !== kicker) assert.ok(kicker.intensity < light.intensity, light.name);
});

test('key light shadow follows tier', () => {
  assert.equal(createKeyLight(0).castShadow, false);
  const key = createKeyLight(2048);
  assert.equal(key.castShadow, true);
  assert.equal(key.shadow.mapSize.x, 2048);
});

test('key light shadow map is static and renders again only when invalidated', () => {
  const key = createKeyLight(1024);
  assert.equal(key.shadow.autoUpdate, false);
  assert.equal(key.shadow.needsUpdate, true, 'first frame renders the shadow map');
  key.shadow.needsUpdate = false;
  invalidateShadows(key);
  assert.equal(key.shadow.needsUpdate, true);
  const unlit = createKeyLight(0);
  invalidateShadows(unlit);
  assert.notEqual(unlit.shadow.needsUpdate, true, 'lights without shadows are left alone');
});

test('key light shadow frustum covers the requested extent', () => {
  const key = createKeyLight(1024, 0.42);
  assert.deepEqual(
    [key.shadow.camera.left, key.shadow.camera.right, key.shadow.camera.bottom, key.shadow.camera.top],
    [-0.42, 0.42, -0.42, 0.42],
  );
});

test('floor only receives shadows', () => {
  const floor = createFloor(0.6);
  assert.equal(floor.receiveShadow, true);
  assert.equal(floor.castShadow, false);
  assert.equal(floor.material.isShadowNodeMaterial, true);
  assert.ok(floor.material.opacity <= 0.45);
});

test('shadow catchers stay out of the depth buffer so GTAO ignores them', () => {
  assert.equal(createFloor(0.6).material.depthWrite, false);
  assert.equal(createContactShadow(0.4, 0.4).material.depthWrite, false);
});

test('studio environment intensity is tuned above the neutral default', async () => {
  const { STUDIO_ENVIRONMENT_INTENSITY } = await import('../src/engine/render/studio.js');
  assert.equal(STUDIO_ENVIRONMENT_INTENSITY, 1.15);
});

test('rim light comes from behind the model, casts no shadow and aims at the target', () => {
  const target = { x: 0.1, y: 0.05, z: 0 };
  const rim = createRimLight(target);
  assert.equal(rim.castShadow, false);
  assert.deepEqual(rim.target.position.toArray(), [0.1, 0.05, 0]);
  assert.ok(rim.position.z < target.z, 'behind the bike (camera looks from +z)');
  assert.ok(rim.position.y > target.y, 'above the bike');
});

test('rim light is strong enough to outline dark parts (owner review 2026-11-27, variant D)', () => {
  assert.equal(createRimLight({ x: 0, y: 0, z: 0 }).intensity, 2.88);
});
